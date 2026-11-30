"""Restore a verified Cloud snapshot into a disposable, internal Docker cluster."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
import re
import secrets
import subprocess
import sys
import time
from pathlib import Path
from uuid import UUID

import export_snapshot as exporter

sys.path.insert(0, str(exporter.ROOT / "deploy/supabase-self-hosted/rehearsal"))
from restore_smoke import Cluster, DB, docker, must


REVIEW_DIR = exporter.ROOT / "deploy/supabase-self-hosted"
ARTIFACTS = ("schema.pgdump.enc", "data.pgdump.enc", "key.dpapi")
AUTH_RESET = {
    "confirmation_token": "''", "confirmation_sent_at": "NULL",
    "recovery_token": "''", "recovery_sent_at": "NULL",
    "reauthentication_token": "''", "reauthentication_sent_at": "NULL",
    "email_change": "''", "email_change_token_new": "''",
    "email_change_token_current": "''", "email_change_confirm_status": "0",
    "email_change_sent_at": "NULL",
    "phone_change": "''", "phone_change_token": "''", "phone_change_sent_at": "NULL",
}
AUTH_OVERLAY = """
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER on_auth_user_login AFTER UPDATE OF last_sign_in_at ON auth.users
    FOR EACH ROW WHEN (
        OLD.last_sign_in_at IS DISTINCT FROM NEW.last_sign_in_at
        AND NEW.last_sign_in_at IS NOT NULL
    ) EXECUTE FUNCTION public.track_user_login();
ALTER PUBLICATION supabase_realtime ADD TABLE public.user_profiles;
"""
RESET_BOOTSTRAP_ACL = r"""
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public '
              'REVOKE ALL PRIVILEGES ON %s FROM %s;',
    pg_get_userbyid(d.defaclrole),
    CASE d.defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES'
        WHEN 'f' THEN 'FUNCTIONS' WHEN 'T' THEN 'TYPES' END,
    CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END
) FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE d.defaclnamespace='public'::regnamespace AND d.defaclobjtype IN ('r','S','f','T')
  AND pg_get_userbyid(d.defaclrole) IN ('postgres','supabase_admin')
\gexec
REVOKE ALL ON SCHEMA public FROM PUBLIC;
"""
RELATION_ACL = """
WITH relations AS (
 SELECT n.nspname||'.'||c.relname AS name,c.relkind,c.relacl,c.relowner
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','smart_assistant') AND c.relkind IN ('r','p','v','S')
), keyed AS (
 SELECT name, md5(pg_get_userbyid(relowner)::text || '|' || coalesce((SELECT string_agg(v,'|' ORDER BY v) FROM (
   SELECT (CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x.grantee)::text END)||':'||x.privilege_type||':'||x.is_grantable||':'||pg_get_userbyid(x.grantor) v
   FROM aclexplode(coalesce(relacl,acldefault((CASE WHEN relkind='S' THEN 's' ELSE 'r' END)::"char",relowner))) x
 ) acl),'')) AS acl_hash
 FROM relations
)
SELECT current_setting('transaction_read_only') AS read_only, statement_timestamp() AS observed_at, jsonb_object_agg(name,acl_hash ORDER BY name) AS acl_hashes FROM keyed;
"""

# Evaluate every application FK and the managed FKs on the imported Auth tables.
FOREIGN_KEYS = r"""
WITH keys AS (
    SELECT k.oid,k.conname,k.conrelid,k.confrelid,k.confmatchtype,
        string_agg(format('child.%I = parent.%I',a.attname,b.attname),' AND ' ORDER BY f.ord) AS equality,
        string_agg(format('child.%I IS NOT NULL',a.attname),' AND ' ORDER BY f.ord) AS present,
        string_agg(format('child.%I IS NULL',a.attname),' AND ' ORDER BY f.ord) AS absent
    FROM pg_constraint k
    JOIN pg_class t ON t.oid=k.conrelid
    JOIN pg_namespace s ON s.oid=t.relnamespace
    CROSS JOIN LATERAL unnest(k.conkey,k.confkey) WITH ORDINALITY f(src,dst,ord)
    JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=f.src
    JOIN pg_attribute b ON b.attrelid=k.confrelid AND b.attnum=f.dst
    WHERE k.contype='f' AND (
        s.nspname IN ('public','smart_assistant')
        OR k.conrelid IN ('auth.users'::regclass,'auth.identities'::regclass)
    )
    GROUP BY k.oid,k.conname,k.conrelid,k.confrelid,k.confmatchtype
)
SELECT format(
    'SELECT %L, count(*) FROM %s child WHERE (%s) AND NOT EXISTS '
    '(SELECT 1 FROM %s parent WHERE %s);',
    conrelid::regclass::text||':'||conname,conrelid::regclass,
    CASE WHEN confmatchtype='f' THEN 'NOT ('||absent||')' ELSE present END,
    confrelid::regclass,equality
) FROM keys ORDER BY conrelid::regclass::text,conname
\gexec
"""


def extract(archive, flag):
    result = subprocess.run(
        [*exporter.DOCKER, "run", "--rm", "-i", "--pull", "never", "--log-driver", "none",
         "--network", "none", "--entrypoint", "pg_restore", exporter.IMAGE, flag, "--file=-"],
        input=archive, capture_output=True, timeout=90,
    )
    must(result.returncode == 0, "Offline pg_restore extraction failed")
    return result.stdout


def read_snapshot(path, review):
    meta = json.loads((path / "manifest.json").read_text("utf-8"))
    must(meta["source_kind"] == "supabase_cloud_rehearsal" and meta["image"] == exporter.IMAGE,
         "Snapshot source or PostgreSQL client differs")
    must(path.name == review["snapshot"], "Snapshot does not match the reviewed bundle")
    sealed = {name: (path / name).read_bytes() for name in ARTIFACTS}
    must(set(meta["sha256"]) == set(sealed)
         and all(exporter.sha256(b) == meta["sha256"][n] for n, b in sealed.items()),
         "Encrypted snapshot checksum mismatch")
    key = exporter.unprotect_key(sealed["key.dpapi"])
    schema = extract(exporter.decrypt(key, "schema.pgdump", sealed["schema.pgdump.enc"]), "--schema-only")
    data = extract(exporter.decrypt(key, "data.pgdump", sealed["data.pgdump.enc"]), "--data-only")
    scope = exporter.load_scope()
    for name in ("data_tables", "held_tables"):
        must(set(meta[name]) == set(scope[name]), f"Archive {name} scope differs")
    must(set(meta["sequence_states"]) == set(scope["sequences"]), "Archive sequence scope differs")
    return schema.decode("utf-8"), data, scope


def copy_evidence(data, scope):
    rows = {}
    digests = {}
    table = None
    project = None
    for line in BytesIO(data):
        raw = line.rstrip(b"\r\n")
        if table is not None:
            if raw == b"\\.":
                table = None
                continue
            rows[table] += 1
            if project is not None:
                fields = raw.split(b"\t")
                raw = b"\t".join(fields[i] for i in project)
            digests[table].append(sha256(raw).digest())
        elif raw.startswith(b"COPY "):
            found = re.fullmatch(rb"COPY ([a-z_]+\.[a-z_0-9]+) \((.+)\) FROM stdin;", raw)
            must(found is not None, "Unexpected archive COPY header")
            table = found[1].decode("ascii")
            must(table not in rows, "Duplicate archive COPY table")
            rows[table], digests[table] = 0, []
            columns = found[2].decode("ascii").split(", ")
            project = (
                [i for i, name in enumerate(columns) if name not in AUTH_RESET]
                if table == "auth.users" else None
            )
    must(table is None and set(rows) == set(scope["data_tables"]), "COPY inventory differs")
    sequences = {
        name.decode(): (int(value), called == b"true")
        for name, value, called in re.findall(
            rb"(?m)^SELECT pg_catalog\.setval\('([a-z_]+\.[a-z_0-9]+)', (-?[0-9]+), (true|false)\);", data
        )
    }
    must(set(sequences) == set(scope["sequences"]), "COPY sequence states differ")
    return rows, {name: sha256(b"".join(sorted(parts))).hexdigest()
                  for name, parts in digests.items()}, sequences


def role_prefix(target, known_roles):
    current = set(target.sql("SELECT rolname FROM pg_roles;", user="supabase_admin").splitlines())
    approved = {x["name"] for x in known_roles["checked_cloud_only"]} | {"supabase_realtime_admin"}
    must(all(re.fullmatch(r"[a-z_][a-z_0-9]*", name) for name in approved),
         "An expected role has an invalid name")
    missing = sorted(approved - current)
    roster = "".join(f'CREATE ROLE "{role}" NOLOGIN;\n' for role in missing)
    # Reproduce SET ROLE relationships for application service groups; keep connection roles NOLOGIN.
    for binding in known_roles["cloud_only_memberships"]:
        role, member = binding["role"], binding["member"]
        if role.startswith("smart_assistant_") and member.startswith("smart_assistant_"):
            must({role, member} <= approved, "Unknown Smart Assistant membership")
            roster += (f'GRANT "{role}" TO "{member}" WITH INHERIT '
                       f'{"TRUE" if binding["inherit"] else "FALSE"}, SET '
                       f'{"TRUE" if binding["set"] else "FALSE"};\n')
    return roster, missing


def verify_hook_bodies(target, review):
    result = target.sql("""
        SELECT p.proname,md5(p.prosrc),pg_get_userbyid(p.proowner),p.prosecdef::text
        FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('handle_new_user','track_user_login')
          AND pg_get_function_identity_arguments(p.oid)='';
    """, user="supabase_admin")
    actual = {tuple(line.split("|")) for line in result.splitlines()}
    expected = {
        (h["function"].split(".")[-1], h["body_md5"], h["owner"], str(h["security_definer"]).lower())
        for h in review["auth_hooks"]
    }
    must(len(expected) == 2 and actual == expected, "Auth hook functions differ from the review")


def restore(target, schema, data, scope, source_roles, review):
    must(not re.search(
        r"(?mi)^\s*CREATE (?:EVENT TRIGGER|SERVER|USER MAPPING|SUBSCRIPTION|FOREIGN TABLE)\b", schema
    ), "Schema contains an operation outside the rehearsal scope")
    schema = re.sub(r"(?m)^CREATE SCHEMA public;$", "CREATE SCHEMA IF NOT EXISTS public;", schema)
    prefix, placeholders = role_prefix(target, source_roles)
    target.compose("stop", "auth")
    target.sql(prefix + RESET_BOOTSTRAP_ACL +
               "\nCREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;\n" + schema,
               user="supabase_admin")
    verify_hook_bodies(target, review)
    acl = json.loads(target.sql(RELATION_ACL.replace(
        "SELECT current_setting('transaction_read_only') AS read_only, statement_timestamp() AS observed_at, ",
        "SELECT "
    ).replace(" AS acl_hashes FROM keyed", " FROM keyed"), user="supabase_admin"))
    expected_acl = review["relation_acl_hashes"]
    differing_acl = sorted(name for name in (acl.keys() | expected_acl.keys())
                           if acl.get(name) != expected_acl.get(name))
    must(not differing_acl, "Relation ACL differences require review: " + ", ".join(differing_acl[:12]))
    reset_sql = "UPDATE auth.users SET " + ", ".join(f"{k}={v}" for k, v in AUTH_RESET.items()) + ";"
    target.sql(b"SET LOCAL session_replication_role = replica;\n" + data +
               b"\nSET LOCAL session_replication_role = origin;\n" + reset_sql.encode() +
               AUTH_OVERLAY.encode(), user="supabase_admin")
    return placeholders, len(acl)


def reconcile(target, data, scope):
    original = copy_evidence(data, scope)
    round_trip = target.compose(
        *DB, "pg_dump", "-U", "supabase_admin", "-d", "postgres", "--data-only", "--strict-names",
        *(f"--table={name}" for name in scope["data_tables"] + scope["sequences"]), timeout=90,
    )
    restored = copy_evidence(round_trip, scope)
    if original != restored:
        mismatches = sorted(
            name for names, targets in zip(original, restored, strict=True)
            for name in (names.keys() | targets.keys()) if names.get(name) != targets.get(name)
        )
        raise RuntimeError("Row counts, digests, or sequence states differ: " + ", ".join(mismatches[:12]))
    checks = [line.rsplit("|", 1) for line in target.sql(FOREIGN_KEYS, user="supabase_admin").splitlines()]
    must(len(checks) >= 111 and all(int(n) == 0 for _, n in checks), "Orphan foreign keys remain")
    empty = scope["held_tables"] + [
        "auth.sessions", "auth.refresh_tokens", "auth.one_time_tokens", "auth.flow_state",
    ]
    must(target.sql("SELECT " + " + ".join(f"(SELECT count(*) FROM {table})" for table in empty) + ";",
                    user="supabase_admin") == "0", "Excluded data appeared")
    pending = " OR ".join(f"{name} IS DISTINCT FROM {value}" for name, value in AUTH_RESET.items())
    must(target.sql(f"SELECT count(*) FROM auth.users WHERE {pending};", user="supabase_admin") == "0",
         "Auth token sanitation did not complete")
    profiles = target.sql("""
        SELECT count(*) FILTER (WHERE u.id IS NOT NULL AND p.id IS NULL),
               count(*) FILTER (WHERE u.id IS NULL AND p.id IS NOT NULL),
               count(*) FILTER (WHERE u.id IS NOT NULL AND p.id IS NOT NULL)
        FROM auth.users u FULL JOIN public.user_profiles p ON p.id=u.id;
    """, user="supabase_admin")
    must(profiles == "1|0|38", "Auth/profile reconciliation differs from the snapshot baseline")
    rls = target.sql("""
        SET LOCAL ROLE authenticated;
        SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000000';
        SELECT (SELECT count(*) FROM public.user_profiles),
               (SELECT count(*) FROM public.user_login_history);
    """, user="supabase_admin")
    must(rls == "0|0", "RLS exposed protected records to an unknown identity")
    return {"rows": original[0], "matching_table_digests": len(original[1]),
            "matching_sequence_states": len(original[2]), "foreign_keys_audited": len(checks),
            "orphan_foreign_keys": 0, "profiles_matched": 38, "auth_without_profile": 1}


def synthetic_auth(target):
    target.compose("start", "auth")
    for _ in range(20):
        try:
            status, _ = target.auth("health")
            if status == 200:
                break
        except RuntimeError:
            pass
        time.sleep(0.5)
    else:
        raise RuntimeError("Disposable Auth did not restart")
    payload = {
        "email": f"qc-restore-probe-{secrets.token_hex(8)}@example.com",
        "password": "Aa1!" + secrets.token_hex(18),
        "data": {"full_name": "Synthetic Form QC restore probe"},
    }
    status, body = target.auth("signup", payload=payload)
    must(status == 200 and body.get("user"), f"Synthetic signup failed (HTTP {status})")
    identity = UUID(body["user"]["id"])
    status, body = target.auth("token?grant_type=password", payload=payload)
    must(status == 200 and UUID(body["user"]["id"]) == identity, f"Synthetic login failed (HTTP {status})")
    counts = target.sql(f"""
        SELECT (SELECT count(*) FROM public.user_profiles WHERE id='{identity}'),
               (SELECT count(*) FROM public.user_login_history WHERE user_id='{identity}');
    """, user="supabase_admin")
    profile, logins = map(int, counts.split("|"))
    must(profile == 1 and logins > 0, "The restored Auth hooks did not produce the expected records")
    return {"signup": True, "password_login": True, "profile_created": True, "login_logged": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("runtime", type=Path, help="Private upstream directory used by rehearsal Docker")
    args = parser.parse_args()
    snap = args.snapshot.resolve(strict=True)
    upstream = args.runtime.resolve(strict=True)
    exporter.prepare_snapshot_root(snap.parent)
    label = docker("inspect", "--format", '{{index .Config.Labels "com.docker.compose.project.working_dir"}}',
                   "form-qc-rehearsal-db").decode().strip()
    must(Path(label).resolve() == upstream, "Runtime does not match the existing isolated rehearsal")
    review = json.loads((REVIEW_DIR / "restore-review.preflight.json").read_text("utf8"))
    role_manifest = json.loads((REVIEW_DIR / "source-manifest.preflight.json").read_text("utf8"))
    schema, data, scope = read_snapshot(snap, review)
    suffix = secrets.token_hex(4)
    folder = exporter.prepare_snapshot_root(snap.parent / f"restore-trial-{suffix}")
    print("Report directory:", folder, flush=True)
    with Cluster(f"form-qc-data-test-{suffix}", upstream, folder) as target:
        placeholders, acl_count = restore(target, schema, data, scope, role_manifest["roles"], review)
        details = reconcile(target, data, scope)
        auth = synthetic_auth(target)
    evidence = {
        "status": "pass", "snapshot": snap.name, "relation_acl_matches": acl_count,
        "acl_reference_utc": review["source_acl_observed_utc"], "nologin_roles": placeholders,
        "data_reconciliation": details, "synthetic_auth": auth, "disposable_removed": True,
    }
    (folder / "reconciliation.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf8")
    print(f"PASS {len(details['rows'])} tables, {sum(details['rows'].values())} rows, "
          f"{details['foreign_keys_audited']} FK audits, {acl_count} ACLs and synthetic Auth.")
    print("Evidence:", folder / "reconciliation.json")


if __name__ == "__main__":
    main()
