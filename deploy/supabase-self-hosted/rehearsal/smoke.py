"""Exercise Auth, PostgREST RLS, and Edge through the localhost rehearsal gateway."""

import argparse
import json
from pathlib import Path
import secrets
import subprocess
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from uuid import UUID


HOST = "http://127.0.0.1:15721"
PROJECT = "form-qc-rehearsal"
TABLE = "public.qc_rehearsal_probe"
EDGE = "/functions/v1/qc-rehearsal-probe"
REST = "/rest/v1/qc_rehearsal_probe?select=value"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirect())


def docker(*args, stdin=None):
    result = subprocess.run(
        ["docker", *args], input=stdin, capture_output=True, text=True, timeout=20
    )
    if result.returncode:
        raise RuntimeError(f"Docker {args[0]} did not complete successfully")
    return result.stdout.strip()


def sql(statement):
    return docker(
        "exec", "-i", f"{PROJECT}-db", "psql", "-X", "-A", "-t", "-v",
        "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", stdin=statement,
    )


def request(path, key, *, bearer=None, payload=None):
    headers = {"apikey": key}
    if bearer is not None:
        headers["Authorization"] = "Bearer " + bearer
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    try:
        with OPENER.open(Request(HOST + path, data, headers), timeout=10) as response:
            body = response.read()
            return response.status, json.loads(body) if body else None
    except HTTPError as error:
        status = error.code
        error.close()
        return status, None


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def smoke(runtime):
    runtime_label = docker("inspect", "--format",
                           '{{index .Config.Labels "com.docker.compose.project.working_dir"}}',
                           f"{PROJECT}-functions")
    require(Path(runtime_label).resolve() == runtime,
            "The fixture path does not match the running Compose project")
    expected_mount = (runtime / "volumes" / "functions").resolve(strict=True)
    require(expected_mount.is_relative_to(runtime), "The function directory is outside the runtime")
    owner = docker("inspect", "--format",
                   '{{index .Config.Labels "com.docker.compose.project"}}',
                   f"{PROJECT}-db")
    require(owner == PROJECT, "The database is outside the rehearsal project")
    require(docker("port", f"{PROJECT}-gateway", "8000/tcp") == "127.0.0.1:15721",
            "The gateway is not bound to the expected localhost port")
    require(docker("network", "inspect", "--format", "{{.Internal}}",
                   f"{PROJECT}_default") == "true", "The rehearsal network is not internal")
    require(docker("exec", f"{PROJECT}-functions", "printenv", "VERIFY_JWT") == "true",
            "JWT verification is not enabled")
    require(sql("SELECT count(*) FROM auth.users;") == "0",
            "The smoke test requires a rehearsal database with no Auth accounts")
    require(sql(f"SELECT to_regclass('{TABLE}') IS NULL;") == "t",
            "The fixture table already exists")

    key = next(
        line.partition("=")[2].strip()
        for line in (runtime / ".env").read_text().splitlines()
        if line.startswith("ANON_KEY=")
    )
    require(bool(key), "The local anon key is empty")
    fixture_dir = expected_mount / "qc-rehearsal-probe"
    fixture_file = fixture_dir / "index.ts"
    fixture_dir.mkdir()

    table_created = False
    ids = []
    sessions = []
    try:
        fixture_file.write_bytes(
            Path(__file__).with_name("edge").joinpath("index.ts").read_bytes()
        )
        for value in (101, 202):
            payload = {
                "email": f"qc-rehearsal-{secrets.token_hex(10)}@example.com",
                "password": "Aa1!" + secrets.token_hex(18),
            }
            status, body = request("/auth/v1/signup", key, payload=payload)
            require(status == 200 and body and body.get("user"), f"Signup returned {status}")
            ids.append(UUID(body["user"]["id"]))
            status, body = request("/auth/v1/token?grant_type=password", key, payload=payload)
            require(status == 200 and body and body.get("access_token"), f"Login returned {status}")
            sessions.append((body["access_token"], value))

        sql(f"""
            BEGIN;
            CREATE TABLE {TABLE} (owner_id uuid PRIMARY KEY, value integer NOT NULL);
            ALTER TABLE {TABLE} ENABLE ROW LEVEL SECURITY;
            REVOKE ALL ON {TABLE} FROM PUBLIC, anon;
            GRANT SELECT ON {TABLE} TO authenticated;
            CREATE POLICY own_row ON {TABLE} FOR SELECT TO authenticated
                USING (owner_id = (SELECT auth.uid()));
            INSERT INTO {TABLE} (owner_id, value) VALUES ('{ids[0]}', 101), ('{ids[1]}', 202);
            NOTIFY pgrst, 'reload schema';
            COMMIT;
        """)
        table_created = True
        for attempt in range(12):
            status, _ = request(REST, key, bearer=sessions[0][0])
            if status != 404:
                break
            time.sleep(0.5)

        checks = {}
        for bearer, value in sessions:
            for name, route in (("REST", REST), ("Edge", EDGE)):
                status, body = request(route, key, bearer=bearer)
                require(status == 200 and body == [{"value": value}],
                        f"{name} expected one scoped row for fixture {value}, HTTP {status}")
                checks[f"{name} fixture {value}"] = status
        status, _ = request(REST, key, bearer=key)
        require(status in (401, 403), f"Anonymous REST received {status}")
        checks["anonymous REST"] = status
        status, _ = request(EDGE, key, bearer="invalid-token")
        require(status == 401, f"Invalid Edge bearer received {status}")
        checks["invalid Edge bearer"] = status
        status, _ = request("/storage/v1/status", key, bearer=key)
        require(status == 200, f"Storage health received {status}")
        checks["Storage health"] = status
        print(json.dumps(checks, indent=2))
    finally:
        if table_created:
            sql(f"DROP TABLE {TABLE}; NOTIFY pgrst, 'reload schema';")
        if ids:
            id_list = ", ".join(f"'{user_id}'" for user_id in ids)
            sql(f"DELETE FROM auth.users WHERE id IN ({id_list});")
        fixture_file.unlink(missing_ok=True)
        fixture_dir.rmdir()

    require(sql("SELECT count(*) FROM auth.users;") == "0", "Fixture accounts remain")
    require(sql(f"SELECT to_regclass('{TABLE}') IS NULL;") == "t", "Fixture table remains")
    print("Fixture accounts, table, and function source removed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, help="Private Supabase rehearsal upstream directory")
    smoke(parser.parse_args().runtime.resolve(strict=True))
