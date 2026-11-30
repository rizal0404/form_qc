"""Check and export a Form QC rehearsal snapshot from the configured Supabase project."""

import argparse
import csv
from datetime import datetime, timezone
import hashlib
from io import StringIO
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
from urllib.parse import parse_qsl, unquote, urlsplit

from cryptography import x509
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import win32crypt


ROOT = Path(__file__).resolve().parents[2]
PROJECT_REF = "hbdpqdqtmgvcefrlrgki"
IMAGE = "supabase/postgres@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00"
DOCKER = ("docker", "--context", "desktop-linux")
AUTH_TABLES = {"auth.users", "auth.identities"}
HELD_TABLES = {"public.app_settings", "public.restore_snapshots"}
MAGIC = b"FORMQC-PGDUMP\x01"
CONTAINER_CA = "/run/form-qc/postgres-ca.crt"


def cloud_conn(uri):
    """Allow only endpoints for the inventoried project and require certificate verification."""
    target = urlsplit(uri)
    host = target.hostname or ""
    user = unquote(target.username or "")
    password = unquote(target.password or "")
    direct = host == f"db.{PROJECT_REF}.supabase.co"
    pooler = bool(re.fullmatch(r"[a-z0-9.-]+\.pooler\.supabase\.com", host))
    if target.scheme not in ("postgres", "postgresql") or target.fragment or not (direct or pooler):
        raise ValueError("The DSN must target the approved Supabase database or session pooler")
    if pooler and not user.endswith(f".{PROJECT_REF}"):
        raise ValueError("The pooler user must include the approved project reference")
    if target.port not in (None, 5432) or target.path != "/postgres":
        raise ValueError("Use database postgres on port 5432")
    pairs = parse_qsl(target.query, keep_blank_values=True, strict_parsing=True)
    params = dict(pairs)
    if len(params) != len(pairs) or params.keys() - {"sslmode", "channel_binding"}:
        raise ValueError("The DSN contains unsupported connection options")
    if params.get("sslmode") not in (None, "require", "verify-ca", "verify-full"):
        raise ValueError("The Supabase connection must use TLS")
    if params.get("channel_binding") not in (None, "require", "prefer"):
        raise ValueError("The channel binding setting is unsupported")
    connection = {
        "host": host, "port": "5432", "dbname": "postgres", "user": user,
        "password": password, "sslmode": "verify-full", "sslrootcert": CONTAINER_CA,
        "connect_timeout": "10",
    }
    if "channel_binding" in params:
        connection["channel_binding"] = params["channel_binding"]
    service_file(connection)
    return connection


def service_file(connection):
    # libpq service-file values are literal single lines. Keep them out of argv and Docker env.
    for name, value in connection.items():
        if not value or value != value.strip() or any(c in value for c in "\x00\r\n"):
            raise ValueError(f"Invalid or missing connection field: {name}")
    return ("[formqc]\n" + "".join(f"{k}={v}\n" for k, v in connection.items())).encode()


def ca_mount(ca_file):
    path = Path(ca_file).expanduser().resolve(strict=True)
    if not path.is_file():
        raise ValueError("The CA path must point to a certificate file")
    try:
        certificates = x509.load_pem_x509_certificates(path.read_bytes())
        if not all(c.extensions.get_extension_for_class(x509.BasicConstraints).value.ca
                   for c in certificates):
            raise ValueError("The file includes a certificate without CA capability")
    except (ValueError, x509.ExtensionNotFound):
        raise ValueError("Expected a PEM file containing CA certificates") from None
    option = StringIO()
    csv.writer(option, lineterminator="").writerow(
        ("type=bind", f"source={path}", f"target={CONTAINER_CA}", "readonly")
    )
    return option.getvalue()


def load_scope():
    path = ROOT / "deploy" / "supabase-self-hosted" / "source-manifest.preflight.json"
    observed = json.loads(path.read_text(encoding="utf-8"))
    if observed["source"]["project_ref"] != PROJECT_REF:
        raise ValueError("The preflight manifest belongs to a different project")
    app = observed["application"]
    tables = [f"{s}.{t}" for s in ("public", "smart_assistant") for t in app["table_names"][s]]
    sequences = [f"public.{item['name']}" for item in app["sequences"]]
    if set(observed["auth"]["copy_candidate_tables"]) != AUTH_TABLES or not HELD_TABLES <= set(tables):
        raise ValueError("The reviewed Auth or configuration scope changed")
    values = tables + sequences
    if len(set(values)) != len(values) or not all(re.fullmatch(r"\w+\.[a-z_][a-z0-9_]*", v) for v in values):
        raise ValueError("The preflight contains invalid or duplicate object names")
    return {
        "app_tables": sorted(tables),
        "data_tables": sorted((set(tables) - HELD_TABLES) | AUTH_TABLES),
        "held_tables": sorted(HELD_TABLES),
        "sequences": sorted(sequences),
    }


def error_category(stderr):
    stderr = stderr.lower()
    for pattern, label in (
        (b"no such image", "pinned PostgreSQL image is unavailable"),
        (b"password authentication failed", "database authentication failed"),
        (b"row-level security", "row-level security blocks a complete export"),
        (b"permission denied for sequence", "the role lacks a required sequence privilege"),
        (b"permission denied", "the role lacks a required privilege"),
        (b"certificate", "TLS certificate verification failed"),
        (b"lock timeout", "source lock timeout"),
        (b"no matching tables", "source object differs from the preflight"),
        (b"could not translate host", "source DNS lookup failed"),
        (b"could not connect", "source could not be reached"),
    ):
        if pattern in stderr:
            return label
    return "PostgreSQL export command failed"


class DumpClient:
    def __init__(self, connection, *, ca_file, network="bridge"):
        if connection.get("sslmode") != "verify-full" or connection.get("sslrootcert") != CONTAINER_CA:
            raise ValueError("pg_dump requires verify-full with the mounted CA")
        self.service = service_file(connection)
        self.ca_mount = ca_mount(ca_file)
        self.network = network

    def dump(self, *args, check=False):
        name = "form-qc-read-dump-" + secrets.token_hex(6)
        command = [
            *DOCKER, "run", "--rm", "-i", "--name", name, "--pull", "never",
            "--log-driver", "none", "--network", self.network,
            "--mount", self.ca_mount,
            "--env", "PGSERVICEFILE=/dev/shm/form-qc-service.conf", "--env", "PGSERVICE=formqc",
            "--env", "PGOPTIONS=-c default_transaction_read_only=on",
            "--entrypoint", "sh", IMAGE, "-ec",
            'umask 077; cat >/dev/shm/form-qc-service.conf; exec pg_dump "$@"',
            "pg_dump", "--no-password", "--lock-wait-timeout=5s", *args,
        ]
        try:
            result = subprocess.run(
                command, input=self.service, stderr=subprocess.PIPE,
                stdout=subprocess.DEVNULL if check else subprocess.PIPE,
                check=False, timeout=40 if check else 300,
            )
        except (subprocess.TimeoutExpired, KeyboardInterrupt):
            subprocess.run([*DOCKER, "rm", "-f", name], stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, check=False, timeout=15)
            raise RuntimeError("PostgreSQL operation interrupted or exceeded its deadline") from None
        if result.returncode:
            raise RuntimeError(error_category(result.stderr))
        return result.stdout

    def check(self, table):
        self.dump("--schema-only", "--strict-names", f"--table={table}", check=True)

    def toc(self, plaintext):
        result = subprocess.run(
            [*DOCKER, "run", "--rm", "-i", "--pull", "never", "--log-driver", "none",
             "--network", "none", "--entrypoint", "pg_restore", IMAGE, "--list"],
            input=plaintext, capture_output=True, timeout=40,
        )
        if result.returncode:
            raise RuntimeError("pg_restore could not read the archive table of contents")
        return result.stdout.decode()


def toc_objects(contents, category):
    pattern = rf"(?m)^\d+;\s+\d+\s+\d+\s+{re.escape(category)}\s+(\w+)\s+(\w+)\s+"
    return {f"{schema}.{name}" for schema, name in re.findall(pattern, contents)}


def validate_data_toc(contents, scope):
    if toc_objects(contents, "TABLE DATA") != set(scope["data_tables"]):
        raise RuntimeError("Archive table data differs from the exact allowlist")
    if toc_objects(contents, "SEQUENCE SET") != set(scope["sequences"]):
        raise RuntimeError("Archive sequence states differ from the exact allowlist")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def protect_key(key):
    return win32crypt.CryptProtectData(key, "Form QC snapshot key", None, None, None, 1)


def unprotect_key(ciphertext):
    return win32crypt.CryptUnprotectData(ciphertext, None, None, None, 1)[1]


def associated_data(name):
    return MAGIC + name.encode("ascii")


def encrypt(key, name, plaintext):
    nonce = secrets.token_bytes(12)
    return MAGIC + nonce + AESGCM(key).encrypt(nonce, plaintext, associated_data(name))


def decrypt(key, name, content):
    if not content.startswith(MAGIC):
        raise ValueError("Unrecognized encrypted snapshot")
    payload = content[len(MAGIC):]
    return AESGCM(key).decrypt(payload[:12], payload[12:], associated_data(name))


def windows_user_sid():
    identity = subprocess.run(
        ["whoami", "/user", "/fo", "csv", "/nh"],
        capture_output=True, text=True, check=True, timeout=15,
    )
    sid = next(csv.reader(identity.stdout.splitlines()))[1]
    if not re.fullmatch(r"S-\d+(?:-\d+)+", sid):
        raise RuntimeError("Unable to determine Windows user SID")
    return sid


def protect_directory(path):
    sid = windows_user_sid()
    result = subprocess.run(
        ["icacls", str(path), "/inheritance:r", "/grant:r",
         f"*{sid}:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F"],
        capture_output=True, timeout=15,
    )
    if result.returncode:
        raise RuntimeError("Could not restrict the snapshot directory ACL")


def prepare_snapshot_root(path):
    if path is None:
        path = Path(os.environ["ProgramData"]) / "FormQC-SelfHosted" / windows_user_sid()
    root = Path(path).expanduser().resolve()
    if any((parent / ".git").exists() for parent in (root, *root.parents)):
        raise ValueError("The private snapshot folder must be outside Git; choose another --out-root")
    try:
        root.mkdir(parents=True)
    except FileExistsError:
        if not root.is_dir():
            raise ValueError("The snapshot output path must be a directory") from None
    else:
        try:
            protect_directory(root)
        except Exception:
            try:
                root.rmdir()
            except OSError:
                pass
            raise
    return root


def export_rehearsal(client, scope, root, *, source_kind, check_table=None):
    root = prepare_snapshot_root(root)
    started = datetime.now(timezone.utc)
    folder = root / ("snapshot-" + started.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(4))
    folder.mkdir()
    try:
        protect_directory(folder)
        if check_table is not None:
            client.check(check_table)
        write_snapshot(client, scope, folder, source_kind=source_kind)
    except BaseException:
        try:
            folder.rmdir()
        except OSError:
            pass
        raise
    return folder


def write_snapshot(client, scope, folder, *, source_kind):
    schema = client.dump("--format=custom", "--schema-only", "--schema=public",
                         "--schema=smart_assistant", "--strict-names")
    if toc_objects(client.toc(schema), "TABLE") != set(scope["app_tables"]):
        raise RuntimeError("Application DDL table set changed from preflight")
    data = client.dump("--format=custom", "--data-only", "--strict-names",
                       *(f"--table={name}" for name in scope["data_tables"] + scope["sequences"]))
    validate_data_toc(client.toc(data), scope)
    now = datetime.now(timezone.utc)
    key = AESGCM.generate_key(bit_length=256)
    artifacts = {
        "schema.pgdump.enc": encrypt(key, "schema.pgdump", schema),
        "data.pgdump.enc": encrypt(key, "data.pgdump", data),
        "key.dpapi": protect_key(key),
    }
    for name, content in artifacts.items():
        with (folder / name).open("xb") as handle:
            handle.write(content)
    hashes = {name: sha256(content) for name, content in artifacts.items()}
    if any(sha256((folder / name).read_bytes()) != digest for name, digest in hashes.items()):
        raise RuntimeError("Written snapshot checksums did not match")
    manifest = {
        "status": "encrypted_rehearsal_export",
        "source_kind": source_kind,
        "created_utc": now.isoformat(),
        "data_snapshot": "one pg_dump transaction; DDL captured separately",
        "image": IMAGE,
        "data_tables": sorted(scope["data_tables"]),
        "held_tables": sorted(scope["held_tables"]),
        "sequence_states": sorted(scope["sequences"]),
        "sha256": hashes,
        "pending_review": ["roles and managed overlays", "Auth token sanitation before enabling Auth"],
    }
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--check", action="store_true", help="Check login and a known table's DDL")
    modes.add_argument("--rehearsal", action="store_true", help="Create an encrypted rehearsal export")
    parser.add_argument("--ca-file", type=Path, default=os.environ.get("QC_SOURCE_CA_FILE"),
                        help="Supabase PEM CA file; defaults to QC_SOURCE_CA_FILE")
    parser.add_argument("--out-root", type=Path, default=os.environ.get("QC_EXPORT_DIR"),
                        help="Snapshot directory outside Git; defaults to a private ProgramData folder")
    args = parser.parse_args()
    secret = os.environ.get("QC_SOURCE_DB_URL")
    if not secret:
        raise ValueError("QC_SOURCE_DB_URL is unavailable in this process")
    try:
        connection = cloud_conn(secret)
    except (UnicodeError, ValueError):
        raise ValueError("QC_SOURCE_DB_URL did not pass the approved-target or TLS checks") from None
    if args.ca_file is None:
        raise ValueError("Provide --ca-file or set QC_SOURCE_CA_FILE")
    if args.rehearsal:
        scope = load_scope()
        root = prepare_snapshot_root(args.out_root)
    client = DumpClient(connection, ca_file=args.ca_file)
    if args.check:
        client.check("public.analysis_records")
        print("Supabase PostgreSQL login and schema access for public.analysis_records verified.")
        return
    folder = export_rehearsal(client, scope, root, source_kind="supabase_cloud_rehearsal",
                              check_table="public.analysis_records")
    print(f"Encrypted rehearsal snapshot: {folder}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, KeyError, RuntimeError, ValueError, subprocess.SubprocessError) as error:
        print(f"Export stopped: {error}", file=sys.stderr)
        sys.exit(1)
