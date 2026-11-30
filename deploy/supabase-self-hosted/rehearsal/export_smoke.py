"""Prove the snapshot exporter against a disposable PostgreSQL/Auth fixture."""

import argparse
from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import secrets
import time
from unittest.mock import patch

from cryptography import x509
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from restore_smoke import Cluster, DB, docker, seed


ROOT = Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location(
    "export_snapshot", ROOT / "scripts" / "supabase-self-hosted" / "export_snapshot.py"
)
EXPORTER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(EXPORTER)


def rejection(fn, expected):
    try:
        fn()
    except expected:
        return
    raise AssertionError("Expected rejection")


def certificate(label, *, issuer=None):
    key = ec.generate_private_key(ec.SECP256R1())
    subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, label)])
    now = datetime.now(timezone.utc)
    builder = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer[1].subject if issuer else subject)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=1))
        .add_extension(x509.BasicConstraints(ca=issuer is None, path_length=None), critical=True)
    )
    if issuer:
        builder = builder.add_extension(x509.SubjectAlternativeName([x509.DNSName(label)]),
                                       critical=False)
    return key, builder.sign(issuer[0] if issuer else key, hashes.SHA256())


def enable_fixture_tls(src, folder):
    ca = certificate("Form QC fixture CA")
    key, server = certificate("db", issuer=ca)
    root = folder / "fixture-ca.crt"
    root.write_bytes(ca[1].public_bytes(serialization.Encoding.PEM))
    for filename, data in (
        ("form-qc-fixture.crt", server.public_bytes(serialization.Encoding.PEM)),
        ("form-qc-fixture.key", key.private_bytes(serialization.Encoding.PEM,
                                                serialization.PrivateFormat.PKCS8,
                                                serialization.NoEncryption())),
    ):
        src.compose("exec", "-T", "--user", "postgres", "db", "sh", "-ec",
                    f"umask 077; cat >/tmp/{filename}", data=data)
    src.compose(*DB, "psql", "-X", "-U", "supabase_admin", "-d", "postgres",
                "-v", "ON_ERROR_STOP=1", "-f", "-", data=b"""
        ALTER SYSTEM SET ssl_cert_file = '/tmp/form-qc-fixture.crt';
        ALTER SYSTEM SET ssl_key_file = '/tmp/form-qc-fixture.key';
        ALTER SYSTEM SET ssl = on;
        SELECT pg_reload_conf();
    """)
    for _ in range(15):
        if src.sql("SHOW ssl;") == "on":
            return root
        time.sleep(0.2)
    raise AssertionError("Disposable PostgreSQL did not enable TLS")


def must_reject_certificate(client):
    try:
        client.check("public.qc_restore_sample")
    except RuntimeError as error:
        assert "TLS certificate verification failed" in str(error)
    else:
        raise AssertionError("A mismatched certificate was accepted")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("runtime", type=Path)
    runtime = p.parse_args().runtime.resolve(strict=True)
    rejection(lambda: EXPORTER.prepare_snapshot_root(ROOT), ValueError)
    output = EXPORTER.prepare_snapshot_root(None)
    assert not any((p / ".git").exists() for p in (output, *output.parents))
    with patch.dict("os.environ", {
        "QC_SOURCE_DB_URL": "postgresql://postgres:synthetic@db.hbdpqdqtmgvcefrlrgki.supabase.co/postgres",
    }), patch("sys.argv", [
        "export_snapshot.py", "--rehearsal", "--out-root", str(ROOT), "--ca-file", "unused.crt",
    ]), patch.object(EXPORTER, "DumpClient") as client:
        rejection(EXPORTER.main, ValueError)
        client.assert_not_called()
    active = EXPORTER.load_scope()
    assert len(active["app_tables"]) == 77
    assert len(active["data_tables"]) == 77
    assert set(active["held_tables"]) == {"public.app_settings", "public.restore_snapshots"}
    for rejected_url in (
        "postgresql://postgres:synthetic@wrong.invalid/postgres",
        "postgresql://postgres.other:synthetic@local.pooler.supabase.com/postgres",
        "postgresql://postgres.hbdpqdqtmgvcefrlrgki:synthetic@local.pooler.supabase.com:6543/postgres",
        "postgresql://postgres:synthetic@db.hbdpqdqtmgvcefrlrgki.supabase.co/postgres?sslmode=disable&options=-c%20role%3Dother",
    ):
        rejection(lambda: EXPORTER.cloud_conn(rejected_url), ValueError)
    cloud = EXPORTER.cloud_conn(
        "postgresql://postgres:synthetic@db.hbdpqdqtmgvcefrlrgki.supabase.co/postgres"
    )
    assert cloud["sslmode"] == "verify-full"
    assert cloud["sslrootcert"] == "/run/form-qc/postgres-ca.crt"

    suffix = secrets.token_hex(4)
    fixture_folder = runtime.parent / f"export-smoke-{suffix}"
    fixture_folder.mkdir()
    with Cluster(f"form-qc-export-test-{suffix}", runtime, fixture_folder) as src:
        seed(src)
        root = enable_fixture_tls(src, fixture_folder)
        src.sql("""
            CREATE TABLE public.app_settings (value text);
            INSERT INTO public.app_settings VALUES ('synthetic-secret');
            CREATE TABLE public.restore_snapshots (value text);
            INSERT INTO public.restore_snapshots VALUES ('synthetic-snapshot');
        """)
        fixture_scope = {
            "app_tables": [
                "public.app_settings", "public.qc_restore_sample", "public.qc_restore_site",
                "public.restore_snapshots", "smart_assistant.qc_restore_snapshot",
            ],
            "data_tables": [
                "auth.identities", "auth.users", "public.qc_restore_sample",
                "public.qc_restore_site", "smart_assistant.qc_restore_snapshot",
            ],
            "held_tables": active["held_tables"],
            "sequences": ["public.qc_restore_sample_id_seq"],
        }
        conn = {
            "host": "db", "port": "5432", "dbname": "postgres", "user": "postgres",
            "password": src.env["POSTGRES_PASSWORD"], "sslmode": "verify-full",
            "sslrootcert": EXPORTER.CONTAINER_CA,
        }
        network = src.name + "_default"
        client = EXPORTER.DumpClient(conn, ca_file=root, network=network)
        client.check("public.qc_restore_sample")
        other = fixture_folder / "wrong-ca.crt"
        other.write_bytes(certificate("Unrelated fixture CA")[1].public_bytes(serialization.Encoding.PEM))
        must_reject_certificate(EXPORTER.DumpClient(conn, ca_file=other, network=network))
        db_ip = docker("inspect", "--format",
                       "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
                       src.name + "-db").decode().strip()
        must_reject_certificate(EXPORTER.DumpClient(
            conn | {"host": "wrong-hostname", "hostaddr": db_ip}, ca_file=root, network=network
        ))
        rejection(lambda: EXPORTER.DumpClient(conn, ca_file=fixture_folder), ValueError)
        rejection(lambda: EXPORTER.DumpClient(conn, ca_file=fixture_folder / "missing.crt"),
                  FileNotFoundError)
        denied_password = secrets.token_hex(18)
        src.sql(f"""
            CREATE ROLE qc_rehearsal_filtered LOGIN PASSWORD '{denied_password}';
            GRANT USAGE ON SCHEMA public TO qc_rehearsal_filtered;
            GRANT SELECT ON public.qc_restore_sample TO qc_rehearsal_filtered;
        """)
        filtered = EXPORTER.DumpClient(
            conn | {"user": "qc_rehearsal_filtered", "password": denied_password},
            ca_file=root, network=network,
        )
        try:
            filtered.dump("--data-only", "--table=public.qc_restore_sample")
        except RuntimeError as error:
            assert "sequence privilege" in str(error)
        else:
            raise AssertionError("An export with no sequence privilege did not fail")
        src.sql("GRANT SELECT ON SEQUENCE public.qc_restore_sample_id_seq TO qc_rehearsal_filtered;")
        try:
            filtered.dump("--data-only", "--table=public.qc_restore_sample")
        except RuntimeError as error:
            assert "row-level security" in str(error)
        else:
            raise AssertionError("An RLS-filtered data export did not fail")
        synthetic_output = EXPORTER.prepare_snapshot_root(output / "synthetic")
        bundle = EXPORTER.export_rehearsal(
            client, fixture_scope, synthetic_output, source_kind="synthetic"
        )
        manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
        assert manifest["source_kind"] == "synthetic"
        assert manifest["data_tables"] == sorted(fixture_scope["data_tables"])
        assert sorted(a.name for a in bundle.iterdir()) == [
            "data.pgdump.enc", "key.dpapi", "manifest.json", "schema.pgdump.enc"
        ]
        for name, expected_hash in manifest["sha256"].items():
            assert EXPORTER.sha256((bundle / name).read_bytes()) == expected_hash
        key = EXPORTER.unprotect_key((bundle / "key.dpapi").read_bytes())
        content = (bundle / "data.pgdump.enc").read_bytes()
        data = EXPORTER.decrypt(key, "data.pgdump", content)
        assert data.startswith(b"PGDMP")
        EXPORTER.validate_data_toc(client.toc(data), fixture_scope)
        tampered = content[:-1] + bytes([content[-1] ^ 1])
        rejection(lambda: EXPORTER.decrypt(key, "data.pgdump", tampered), InvalidTag)
        print("PASS mounted CA, verify-full, wrong CA/hostname refusal, RLS and encrypted export")
        print(f"Synthetic encrypted artifact: {bundle}")


if __name__ == "__main__":
    main()
