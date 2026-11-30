"""Rehearse a synthetic dump and restore with two disposable Supabase DB/Auth pairs."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
from uuid import UUID


CONTEXT = "desktop-linux"
DB = ("exec", "-T", "db")
FIXTURE_TABLES = (
    "public.qc_restore_site",
    "public.qc_restore_sample",
    "smart_assistant.qc_restore_snapshot",
)
DATA_TABLES = FIXTURE_TABLES + (
    "public.qc_restore_sample_id_seq", "auth.users", "auth.identities",
)
ARTIFACTS = ("roles.reviewed.sql", "schema.reviewed.sql", "data.sql", "managed-overlays.sql")


def must(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(command, *, env=None, cwd=None, data=None, failure=None, timeout=45):
    result = subprocess.run(
        command, env=env, cwd=cwd, input=data, capture_output=True, timeout=timeout
    )
    sql_error = re.search(rb"psql:<stdin>:(\d+): ERROR:\s+([0-9A-Z]{5}):", result.stderr)
    detail = (
        f"SQLSTATE {sql_error[2].decode()} at line {sql_error[1].decode()}"
        if sql_error else "see local Docker status"
    )
    if failure is not None:
        must(result.returncode != 0 and failure in result.stderr,
             f"Expected failure did not occur: {detail}")
    elif result.returncode != 0:
        # The commands only handle synthetic data. Avoid printing SQL or Auth responses.
        error = re.search(rb"(?:ERROR:|FATAL:)[^\r\n]{0,160}", result.stderr)
        summary = error.group().decode(errors="replace") if error else "see local Docker status"
        if data:
            summary = detail
        raise RuntimeError(f"{command[0]} returned {result.returncode}: {summary}")
    return result.stdout


def docker(*args):
    return run(["docker", "--context", CONTEXT, *args])


class Cluster:
    def __init__(self, name, upstream, folder):
        self.name = name
        self.folder = folder
        template = upstream / ".env.example"
        template_keys = set(re.findall(r"(?m)^([A-Z][A-Z0-9_]*)=", template.read_text()))
        self.env = {
            key: value for key, value in os.environ.items()
            if key.upper() not in template_keys and not key.upper().startswith("COMPOSE_")
        }
        self.env.update(
            POSTGRES_HOST="db",
            POSTGRES_PORT="5432",
            POSTGRES_DB="postgres",
            POSTGRES_PASSWORD=secrets.token_hex(24),
            JWT_SECRET=secrets.token_hex(32),
            API_EXTERNAL_URL=f"http://{name}-auth:9999",
            SITE_URL="http://127.0.0.1",
            ADDITIONAL_REDIRECT_URLS="",
            SMTP_HOST="127.0.0.1",
            SMTP_USER="",
            SMTP_PASS="",
            DISABLE_SIGNUP="false",
            ENABLE_EMAIL_SIGNUP="true",
            ENABLE_EMAIL_AUTOCONFIRM="true",
        )
        self.active = False
        overlay = folder / f"{name}.yml"
        overlay.write_text(
            f"""services:
  db:
    container_name: {name}-db
    volumes:
      - postgres-data:/var/lib/postgresql/data
  auth:
    container_name: {name}-auth
networks:
  default:
    internal: true
volumes:
  postgres-data:
""",
            encoding="utf-8",
        )
        self.command = [
            "docker", "--context", CONTEXT, "compose", "--project-name", name,
            "--env-file", str(template), "-f", str(upstream / "docker-compose.yml"),
            "-f", str(overlay),
        ]

    def compose(self, *args, **kwargs):
        return run(self.command + list(args), env=self.env, cwd=self.folder, **kwargs)

    def __enter__(self):
        label = f"label=com.docker.compose.project={self.name}"
        for noun in ("container", "network", "volume"):
            args = ("ls", "-aq") if noun == "container" else ("ls", "-q")
            must(not docker(noun, *args, "--filter", label), "Disposable name is already in use")
        model = json.loads(self.compose("config", "--format", "json", "db", "auth"))
        must(model["name"] == self.name and model["networks"]["default"]["internal"],
             "Invalid disposable project or network")
        must(set(model["services"]) == {"db", "auth"}, "Unexpected disposable dependencies")
        for name, service in model["services"].items():
            must(service["container_name"] == f"{self.name}-{name}" and not service.get("ports"),
                 "Invalid disposable container name or host port")
            must(set(service["networks"]) == {"default"}, "External network on disposable service")
        must(any(mount["type"] == "volume" and mount["source"] == "postgres-data"
                 and mount["target"] == "/var/lib/postgresql/data"
                 for mount in model["services"]["db"]["volumes"]), "Expected dedicated DB volume")
        self.active = True
        try:
            self.compose("up", "--pull", "never", "--wait", "--wait-timeout", "100",
                         "db", "auth", timeout=110)
            state = [json.loads(line) for line in self.compose("ps", "--format", "json").splitlines()]
            must({row["Service"] for row in state} == {"db", "auth"},
                 "Unexpected services in the disposable cluster")
            must(all(row["Health"] == "healthy" and all(
                not p["PublishedPort"] for p in (row.get("Publishers") or [])
            ) for row in state), "Disposable services must be healthy without host ports")
            must(docker("network", "inspect", "-f", "{{.Internal}}",
                        self.name + "_default").strip() == b"true", "Disposable network is external")
        except BaseException:
            self.close()
            raise
        return self

    def close(self):
        if self.active:
            self.compose("down", "--volumes", "--timeout", "5")
            self.active = False

    def __exit__(self, *_):
        self.close()

    def sql(self, query, *, user="postgres", **kwargs):
        data = query.encode() if isinstance(query, str) else query
        return self.compose(
            *DB, "psql", "-X", "-Atq", "-U", user, "-d", "postgres",
            "--set=ON_ERROR_STOP=1", "--set=VERBOSITY=verbose",
            "--single-transaction", "--file=-", data=data, **kwargs
        ).decode().strip()

    def dump(self, *args):
        return self.compose(
            *DB, "pg_dump", "-U", "postgres", "-d", "postgres", *args
        )

    def auth(self, route, *, payload=None, bearer=None):
        config = [f'url = "http://auth:9999/{route}"']
        if payload is not None:
            body = json.dumps(payload, separators=(",", ":")).replace('"', r'\"')
            config += ['header = "Content-Type: application/json"', f'data = "{body}"']
        if bearer is not None:
            must(re.fullmatch(r"[A-Za-z0-9_.-]+", bearer), "Unexpected synthetic token format")
            config += [f'header = "Authorization: Bearer {bearer}"']
        response = self.compose(
            *DB, "curl", "--silent", "--show-error", "--max-time", "10", "--config", "-",
            "--write-out", r"\n%{http_code}", data="\n".join(config).encode()
        )
        body, status = response.rsplit(b"\n", 1)
        return int(status), json.loads(body)


ROLES = "CREATE ROLE qc_restore_fixture_reader NOLOGIN;\n"
PUBLICATION = "ALTER PUBLICATION supabase_realtime ADD TABLE public.qc_restore_sample;\n"
OVERLAY = """\
UPDATE auth.users
SET recovery_token = '', recovery_sent_at = NULL
WHERE recovery_token IS DISTINCT FROM '' OR recovery_sent_at IS NOT NULL;
REVOKE ALL ON public.qc_restore_sample FROM PUBLIC, anon;
""" + PUBLICATION
SCHEMA = """\
CREATE SCHEMA smart_assistant;
CREATE TABLE public.qc_restore_site (code text PRIMARY KEY);
CREATE TABLE public.qc_restore_sample (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    site_code text NOT NULL REFERENCES public.qc_restore_site(code),
    owner_id uuid NOT NULL REFERENCES auth.users(id),
    measurement numeric(8, 2) NOT NULL,
    observed_at timestamptz NOT NULL
);
CREATE TABLE smart_assistant.qc_restore_snapshot (
    sample_id bigint PRIMARY KEY REFERENCES public.qc_restore_sample(id),
    context jsonb NOT NULL
);
ALTER TABLE public.qc_restore_sample ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qc_restore_sample FROM PUBLIC, anon;
GRANT SELECT ON public.qc_restore_sample TO authenticated, qc_restore_fixture_reader;
CREATE POLICY own_sample ON public.qc_restore_sample FOR SELECT TO authenticated
    USING (owner_id = (SELECT auth.uid()));
"""


def seed(cluster):
    payload = {
        "email": f"qc-restore-{secrets.token_hex(8)}@example.com",
        "password": "Aa1!" + secrets.token_hex(18),
    }
    status, body = cluster.auth("signup", payload=payload)
    must(status == 200 and body.get("user") and body.get("access_token"),
         f"Synthetic Auth signup failed (HTTP {status})")
    user_id = UUID(body["user"]["id"])
    cluster.sql(ROLES + SCHEMA + f"""
        UPDATE auth.users
           SET recovery_token = 'synthetic-restore-probe',
               recovery_sent_at = '2026-01-01 00:00:00+00'
         WHERE id = '{user_id}';
        INSERT INTO public.qc_restore_site VALUES ('S1'), ('S2');
        INSERT INTO public.qc_restore_sample (site_code, owner_id, measurement, observed_at)
        VALUES ('S1', '{user_id}', 12.34, '2026-01-01 00:00:00+08'),
               ('S2', '{user_id}', 56.78, '2026-01-01 08:00:00+08');
        INSERT INTO smart_assistant.qc_restore_snapshot
        VALUES (1, '{{"source":"synthetic","values":[1,2]}}');
        SELECT setval('public.qc_restore_sample_id_seq', 55, true);
    """ + PUBLICATION)
    return payload, user_id, body["access_token"]


def fingerprints(cluster):
    result = {}
    for name, sort in zip(FIXTURE_TABLES + ("auth.users", "auth.identities"),
                          ("code", "id", "sample_id", "id", "id"), strict=True):
        row = "to_jsonb(t)"
        if name == "auth.users":
            row += " - ARRAY['recovery_token','recovery_sent_at']"
        result[name] = json.loads(cluster.sql(f"""
            SELECT jsonb_build_object(
                'rows', count(*),
                'sha256', encode(sha256(convert_to(coalesce(
                    jsonb_agg({row} ORDER BY t.{sort}), '[]'::jsonb
                )::text, 'UTF8')), 'hex')
            ) FROM {name} t;
        """))
    result["sequence"] = cluster.sql("SELECT last_value, is_called FROM public.qc_restore_sample_id_seq;")
    return result


def auth_schema(cluster):
    return cluster.sql("""
        SELECT table_name, column_name, ordinal_position, udt_schema, udt_name, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'auth' AND table_name IN ('users', 'identities')
        ORDER BY table_name, ordinal_position;
    """)


def copy_tables(data):
    return set(re.findall(rb"(?m)^COPY ([a-z_]+\.[a-z_]+) \(", data))


def hash_bytes(data):
    return hashlib.sha256(data).hexdigest()


def checked_parts(folder, manifest, substitute=None):
    parts = []
    for name in ARTIFACTS:
        data = substitute if name == "data.sql" and substitute is not None else (folder / name).read_bytes()
        if hash_bytes(data) != manifest[name]:
            raise ValueError(f"Checksum mismatch for {name}")
        parts.append(data)
    return parts


def bundle(source, folder):
    raw = source.dump("--schema-only", "--schema=public", "--schema=smart_assistant")
    (folder / "schema.raw.sql").write_bytes(raw)
    # The target has the public schema from Postgres bootstrap.
    schema = re.sub(rb"(?m)^CREATE SCHEMA public;", b"CREATE SCHEMA IF NOT EXISTS public;", raw)
    data = source.dump("--data-only", "--strict-names", *(f"--table={name}" for name in DATA_TABLES))
    expected = {name.encode() for name in DATA_TABLES if not name.endswith("_seq")}
    must(copy_tables(data) == expected, "COPY inventory differs from the data allowlist")
    files = dict(zip(ARTIFACTS, (ROLES.encode(), schema, data, OVERLAY.encode()), strict=True))
    manifest = {name: hash_bytes(content) for name, content in files.items()}
    for name, content in files.items():
        (folder / name).write_bytes(content)
    (folder / "SHA256SUMS").write_text(
        "".join(f"{sha}  {name}\n" for name, sha in manifest.items()), encoding="ascii"
    )
    try:
        checked_parts(folder, manifest, substitute=data + b"\n-- changed\n")
    except ValueError:
        pass
    else:
        raise RuntimeError("Checksum did not reject a modified data stream")
    roles, schema, data, overlay = checked_parts(folder, manifest)
    return b"\n".join((
        roles, schema, b"SET LOCAL session_replication_role = replica;", data,
        b"SET LOCAL session_replication_role = origin;", overlay,
    ))


def reconcile(source, target, folder):
    client_version = source.compose(*DB, "pg_dump", "--version").decode().strip()
    must(" 17." in client_version, "Expected PostgreSQL 17 dump client")
    payload, user_id, old_token = seed(source)
    source_fingerprint = fingerprints(source)
    must([row["rows"] for row in list(source_fingerprint.values())[:5]] == [2, 2, 1, 1, 1],
         "Unexpected counts in the source fixture")
    source_sessions = int(source.sql("SELECT count(*) FROM auth.sessions;"))
    must(source_sessions > 0, "The source must include a session to demonstrate exclusion")
    pending_recovery = """
        SELECT count(*) FROM auth.users
        WHERE coalesce(recovery_token, '') <> '' OR recovery_sent_at IS NOT NULL;
    """
    must(source.sql(pending_recovery) == "1", "The source recovery fixture is missing")
    must(auth_schema(source) == auth_schema(target), "Managed Auth column signatures differ")
    stream = bundle(source, folder)
    must(source_fingerprint == fingerprints(source), "Source changed while preparing the dump")

    must(target.sql("""
        SELECT NOT has_parameter_privilege('postgres', 'session_replication_role', 'SET')
           AND has_parameter_privilege('supabase_admin', 'session_replication_role', 'SET');
    """) == "t", "The expected disposable restore role privileges differ")
    target.sql(stream + b"\nSELECT 1 / 0;", user="supabase_admin", failure=b"division by zero")
    must(target.sql("""
        SELECT to_regclass('public.qc_restore_sample') IS NULL
          AND to_regnamespace('smart_assistant') IS NULL
          AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qc_restore_fixture_reader')
          AND NOT EXISTS (SELECT 1 FROM auth.users);
    """) == "t", "The failed restore left partial state")
    target.sql(stream, user="supabase_admin")
    target_fingerprint = fingerprints(target)
    must(source_fingerprint == target_fingerprint, "Source and target data fingerprints differ")
    must(target.sql("SELECT count(*) FROM auth.sessions;") == "0", "An old session was imported")
    must(target.sql("SELECT count(*) FROM auth.refresh_tokens;") == "0", "Old refresh tokens imported")
    must(target.sql(pending_recovery) == "0", "Old password recovery state was retained")
    must(target.sql("SHOW session_replication_role;") == "origin", "Session mode did not reset")
    must(target.sql("""
        SELECT
            (SELECT count(*) FROM public.qc_restore_sample s
             LEFT JOIN public.qc_restore_site p ON p.code = s.site_code
             LEFT JOIN auth.users u ON u.id = s.owner_id
             WHERE p.code IS NULL OR u.id IS NULL)
          + (SELECT count(*) FROM smart_assistant.qc_restore_snapshot a
             LEFT JOIN public.qc_restore_sample s ON s.id = a.sample_id WHERE s.id IS NULL);
    """) == "0", "Restored data contains orphan foreign keys")
    must(target.sql("""
        SELECT has_table_privilege('qc_restore_fixture_reader', 'public.qc_restore_sample', 'SELECT')
           AND NOT has_table_privilege('anon', 'public.qc_restore_sample', 'SELECT')
           AND (SELECT relowner::regrole::text = 'postgres' FROM pg_class
                WHERE oid = 'public.qc_restore_sample'::regclass)
           AND EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
                       AND schemaname='public' AND tablename='qc_restore_sample');
    """) == "t", "Role grants or Realtime publication differ")
    for claim, expected in ((user_id, "2"), (UUID(int=0), "0")):
        must(target.sql(f"""
            SET LOCAL ROLE authenticated;
            SET LOCAL request.jwt.claim.sub = '{claim}';
            SELECT count(*) FROM public.qc_restore_sample;
        """) == expected, "RLS did not apply to the restored rows")
    must(target.sql("SELECT nextval('public.qc_restore_sample_id_seq');") == "56",
         "Restored sequence did not continue at 56")
    status, _ = target.auth("user", bearer=old_token)
    must(status in (401, 403), f"Old bearer was not rejected (HTTP {status})")
    status, body = target.auth("token?grant_type=password", payload=payload)
    must(status == 200 and UUID(body["user"]["id"]) == user_id,
         f"Restored Auth password/UUID failed (HTTP {status})")
    return {
        "status": "pass",
        "dump_client": client_version,
        "data": target_fingerprint,
        "old_auth_sessions": {"source": source_sessions, "restored": 0},
        "checks": [
            "one data dump and exact COPY allowlist", "checksum rejects tampering",
            "failed import is atomic", "counts and fingerprints match", "sequence continues",
            "zero orphan foreign keys", "ownership, role grants and RLS", "publication overlay",
            "old recovery state cleared; old bearer rejected; same-UUID password login succeeds",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, help="Private Supabase rehearsal upstream directory")
    upstream = parser.parse_args().runtime.resolve(strict=True)
    label = docker(
        "inspect", "--format", '{{index .Config.Labels "com.docker.compose.project.working_dir"}}',
        "form-qc-rehearsal-db",
    ).decode().strip()
    must(Path(label).resolve() == upstream, "The path is outside the prepared rehearsal runtime")
    suffix = secrets.token_hex(4)
    folder = upstream.parent / f"restore-smoke-{suffix}"
    folder.mkdir(mode=0o700)
    print(f"Private fixture artifacts: {folder}", flush=True)
    with Cluster(f"form-qc-dump-{suffix}-src", upstream, folder) as source, Cluster(
        f"form-qc-dump-{suffix}-dst", upstream, folder
    ) as target:
        print("Two private DB/Auth pairs are healthy.", flush=True)
        result = reconcile(source, target, folder)
    (folder / "reconciliation.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": result["status"], "checks": result["checks"]}, indent=2))


if __name__ == "__main__":
    main()
