# RBAC Implementation Plan — CemLab QC

> **Status dokumen:** Active implementation guidance / SSOT RBAC  
> **Dibuat:** 2026-08-10  
> **Terakhir diperbarui:** 2026-11-27  
> **Milestone aktif:** RBAC-1 — Containment akses data dan scope, termasuk perbaikan RPC retensi QC yang terverifikasi di produksi  
> **Task berikutnya:** Lanjutkan containment akses core data dan scope dalam RBAC-1.  
> **Provider production:** Supabase  
> **Provider sekunder:** REST/Express + PostgreSQL  
> **Migration remote:** RPC retensi QC `20261127120000` diterapkan dan grant efektif terverifikasi. Assistant foundation13/runtime9 postflight PASS. Agus cohort active/version2/all plants module grant.

Dokumen ini adalah sumber kebenaran pelaksanaan improvement manajemen user,
RBAC, granular permission, dan resource scope CemLab QC. Gunakan dokumen ini
untuk meneruskan pekerjaan lintas sesi tanpa mengulang audit seluruh repository.

---

## 1. Kontrak Pemeliharaan Dokumen

Setiap sesi yang mengubah kode, schema, RLS, konfigurasi, test, atau keputusan
fitur RBAC wajib memperbarui dokumen ini pada sesi yang sama:

1. metadata tanggal, milestone aktif, dan task berikutnya;
2. status task pada Task Board;
3. bagian **Current Handoff**;
4. **Decision Log** bila ada keputusan baru atau keputusan lama berubah;
5. **Known Issues / Risks** bila ditemukan risiko baru atau risiko ditutup;
6. **Changelog** secara append-only, termasuk file, migration status, dan hasil
   verifikasi;
7. `SYSTEM_MAP.md` bila route, service, tabel, provider contract, atau alur
   arsitektur berubah.

Status task yang diperbolehkan:

- `PLANNED`: belum dimulai;
- `IN_PROGRESS`: sedang dikerjakan pada working tree;
- `BLOCKED`: tidak dapat dilanjutkan tanpa keputusan atau akses eksternal;
- `IMPLEMENTED_LOCAL`: kode/migration lokal selesai dan test lokal lulus;
- `APPLIED_STAGING`: migration/deploy staging telah diterapkan dan diverifikasi;
- `APPLIED_PRODUCTION`: diterapkan ke production tetapi postflight/UAT belum lengkap;
- `VERIFIED`: postflight, regression test, dan acceptance criteria task selesai.

Perubahan migration lokal **tidak** memberi izin apply ke staging/production.
Apply remote membutuhkan instruksi eksplisit user, review migration, backup atau
rollback plan, test lokal, dan postflight query yang disepakati.

---

## 2. Ringkasan Baseline Audit

Audit statis 2026-08-10 menemukan bahwa RBAC saat ini lebih kuat sebagai kontrol
UI daripada sebagai authorization boundary:

- endpoint REST pembacaan data legacy umumnya hanya memakai `requireAuth`;
- sebagian policy Supabase memberi read access kepada setiap authenticated user;
- scope plant/unit/sub-unit tidak diterapkan konsisten pada query dan RLS;
- manager dibebaskan dari scope di `requireSampleAccess` dan dapat melakukan
  mutation REST yang tidak sejalan dengan default UI `view`;
- `view`, `edit`, dan `full` belum dipakai secara konsisten untuk membatasi action;
- `config_tabs` disimpan tetapi tidak digunakan oleh navigation/page;
- pembuatan user memakai sign-up browser biasa dan berisiko mengganti sesi admin;
- penghapusan user tidak menjamin token yang sudah terbit langsung kehilangan akses;
- role frontend, REST, schema lokal, dan migration lama tidak konsisten;
- perubahan user direct-Supabase belum mempunyai audit trail setara REST;
- test permission yang ada hanya mencakup rollout gate Evaluasi Semen dan PSD.

### 2.1 Sasaran akhir

Authorization harus memenuhi persamaan berikut untuk setiap request:

```text
ALLOW = active_user
        AND has_permission(resource.action)
        AND resource_is_inside_scope
        AND row/business_rule_is_satisfied
        AND no_explicit_deny
```

Frontend hanya merefleksikan keputusan tersebut untuk UX. REST middleware,
query SQL, Supabase RLS, dan RPC adalah enforcement authority.

### 2.2 Di luar scope awal

- implementasi MFA enterprise;
- integrasi external identity provider/SCIM;
- multi-tenant organization di luar hierarchy plant CemLab;
- perubahan business workflow QC yang tidak diperlukan untuk authorization;
- apply migration atau perubahan data production tanpa instruksi eksplisit.

---

## 3. Security Invariants

Semua task wajib mempertahankan invariants berikut:

1. **Default deny.** Permission atau scope yang tidak ada berarti tidak boleh.
2. **Backend authoritative.** Menyembunyikan route, tab, atau button bukan kontrol
   keamanan.
3. **Active profile required.** JWT/session valid tanpa profile aktif tidak cukup.
4. **Empty scope means no access.** Hanya admin/break-glass yang mendapat global
   scope secara implicit.
5. **Action explicit.** Read, create, update-own, update-any, validate, export,
   delete, manage, dan execute adalah permission berbeda.
6. **Explicit deny wins.** User override `deny` mengalahkan role grant `allow`.
7. **Scope applies to manager.** Manager tidak otomatis global.
8. **Least privilege.** Manager hanya memperoleh config write atau user delegation
   melalui permission eksplisit.
9. **Separation of duties.** Validator tidak boleh memvalidasi record miliknya
   sendiri kecuali business owner memutuskan lain dan dicatat di Decision Log.
10. **No direct privilege mutation.** Role, permission, scope, dan status user
    diubah melalui API/RPC tervalidasi, bukan direct table DML dari browser.
11. **Provider parity.** Request ekuivalen harus menghasilkan allow/deny dan scope
    yang sama pada Supabase dan REST.
12. **Immutable audit.** Actor tidak boleh mengubah atau menghapus audit event.
13. **Last-admin safety.** Sistem tidak boleh kehilangan seluruh admin aktif.
14. **No secrets in source/docs.** Service-role key dan connection string hanya
    berada di secret manager/environment yang sesuai.

---

## 4. Target Authorization Model

### 4.1 Lapisan keputusan

1. **Role baseline** — permission standar untuk `admin`, `manager`, `analyst`,
   `operator`, dan `guest`.
2. **Per-user override** — explicit `allow`/`deny`, optional expiry, actor, dan reason.
3. **Resource scope** — plant, unit, sub-unit, sample, dan category dengan aturan
   descendant yang eksplisit.
4. **Row/business rule** — ownership, status workflow, dan separation of duties.

Effective permission dihitung server-side. Cache frontend harus mempunyai
`permission_version` agar perubahan akses dapat menginvalidasi capability lama.

### 4.2 Baseline role matrix

| Role | Data entry | Validasi | Report/analysis | Configuration | User management | Scope default |
|---|---|---|---|---|---|---|
| `admin` | Semua action | Semua action | Semua | Semua | Semua, dengan last-admin guard | Global |
| `manager` | Read/export; mutation hanya grant eksplisit | Validate/approve | Read/export | Read; write per permission | Tidak ada; delegation opsional | Assigned scope |
| `analyst` | Daily create/update-own | Validate record user lain | Read sesuai grant | Tidak ada | Tidak ada | Assigned scope |
| `operator` | Hourly create/update-own | Submit, tidak validate | Read sesuai grant | Tidak ada | Tidak ada | Assigned scope |
| `guest` | Tidak ada | Tidak ada | Tidak ada secara default; report tertentu boleh di-grant | Tidak ada | Tidak ada | Empty |

Jika kebutuhan bisnis berbeda, perubahan matrix harus masuk Decision Log sebelum
kode atau seed permission diubah.

### 4.3 Permission naming convention

Gunakan kode lowercase berbentuk `<resource>.<action>` atau
`<domain>.<resource>.<action>`. Hindari permission yang bermakna ganda.

Katalog minimum target:

```text
users.read
users.invite
users.role.assign
users.permissions.assign
users.scope.assign
users.suspend
users.delete
users.login_history.read
users.audit.read

records.hourly.read
records.hourly.create
records.hourly.update_own
records.hourly.update_any
records.hourly.delete
records.daily.read
records.daily.create
records.daily.update_own
records.daily.update_any
records.daily.delete
records.submit
records.validate

control_samples.read
control_samples.create
control_samples.update_own
control_samples.manage

reports.tabular.read
reports.tabular.export
reports.cement_quality.read
reports.moisture.read
reports.clinker_qaf.read
reports.qisi.read
reports.qaf.read
reports.qaf.export
reports.whatsapp.send

analysis.trends.read
analysis.histogram.read
analysis.lab_comparison.read
analysis.executive_summary.read
analysis.sample_browser.read
analysis.abnormality.read
analysis.composite.read
analysis.coating_behavior.read
analysis.cement_evaluation.read
analysis.psd.read
analysis.psd.import

config.organization.read
config.organization.write
config.samples.read
config.samples.write
config.parameters.read
config.parameters.write
config.quality_targets.read
config.quality_targets.write
config.hourly_report.read
config.hourly_report.write
config.moisture.read
config.moisture.write
config.shift_crew.read
config.shift_crew.write
config.whatsapp.read
config.whatsapp.write

system.settings.read
system.settings.write
system.backup.read
system.backup.execute
system.archive.preview
system.archive.execute
```

Katalog dapat bertambah, tetapi setiap kode baru wajib mempunyai description,
risk level, role seed, route/RLS mapping, dan test.

### 4.4 Target data model

Nama final dapat disesuaikan saat review migration, tetapi semantic contract tidak
boleh berubah tanpa Decision Log:

```text
permission_definitions
  code PK, description, risk_level, is_active

role_permissions
  role, permission_code, effect

user_permission_overrides
  user_id, permission_code, effect, expires_at, reason, granted_by

user_scopes
  user_id, scope_type, scope_id, include_descendants, expires_at,
  reason, granted_by

user_profiles
  existing fields + status + permission_version

security_audit_logs
  existing fields + before_state + after_state + reason + correlation_id
```

Constraint minimum:

- role canonical hanya `admin`, `manager`, `analyst`, `operator`, `guest`;
- `effect` hanya `allow` atau `deny`;
- `status` minimal `pending`, `active`, `suspended`, `deactivated`;
- scope type hanya `plant`, `unit`, `sub_unit`, `sample`, `category`;
- foreign key scope harus dapat divalidasi sesuai `scope_type` melalui RPC/service;
- satu effective override per user × permission × active period;
- audit rows tidak dapat di-update/delete oleh authenticated client.

### 4.5 Database authorization helpers

Target helper, seluruhnya memakai fixed `search_path`, least-privilege grant, dan
test terhadap recursion/RLS bypass:

```text
is_active_user(user_id)
has_permission(user_id, permission_code)
can_access_plant(user_id, plant_id)
can_access_unit(user_id, unit_id)
can_access_sub_unit(user_id, sub_unit_id)
can_access_sample(user_id, sample_id)
can_manage_target_user(actor_id, target_id, requested_change)
```

`SECURITY DEFINER` hanya digunakan bila dibutuhkan untuk menghindari RLS recursion.
Setiap function tersebut harus `REVOKE EXECUTE FROM PUBLIC` lalu diberikan hanya
kepada role database yang diperlukan.

### 4.6 Provider-neutral contract

Endpoint/provider minimum:

```text
GET  /auth/capabilities
GET  /users
POST /users/invite-or-create
PATCH /users/:id/role
PATCH /users/:id/permissions
PATCH /users/:id/scopes
PATCH /users/:id/status
DELETE /users/:id              # hard delete, admin-only dan explicit
GET  /users/:id/login-history
GET  /security/audit-logs
```

`/auth/capabilities` mengembalikan effective permission codes, normalized scope,
role, status, dan `permission_version`. Response tidak boleh mengandung secret
atau policy internal yang dapat dipakai untuk privilege escalation.

---

## 5. Current Handoff

### 5.1 Posisi saat ini

- **Retensi manual QC, 2026-11-27.** Migration `20261127120000` sudah commit dan tercatat di Supabase produksi. Receipt mengonfirmasi `anon=false`, `authenticated=true`, `service_role=false`, dan pemeriksaan admin aktif. Perubahan Express dan visibilitas Data Cleanup tersedia di workspace lokal.

- **Terbaru:** new2 assistant migrations APPLIED_PRODUCTION/runtime postflight9/9 PASS, three restricted principal roles LOGIN (role attributes verified without reading credentials). Agus exact cohort commit dan manager active/version2/module use+configure/plants* verified; existing analysis view/dashboard none unchanged. Frontend route/menu accessible, main gateway deployed inactive, user password provisioning completed, four DSN/cursor secrets and connections pending verification. General RBAC-1–7 tetap PLANNED; historical snapshots di bawah bukan state current.

- **Handoff aktif 2026-10-03:** user meminta akses Assistant juga untuk Admin serta runtime production/frontend aktif. Dedicated gate kini Manager/Admin aktif dengan grant dan scope eksplisit; tidak memakai generic Admin bypass. Proposed cohort hanya Agus semua plant, baseline pending/version1 belum diubah. SA102/302/401 postflight production 13/13 PASS.
- New migration `20261003050000` memperbarui empat assistant helpers untuk role/module scope dan feature read levels. `20261003060000` menjaga effective legacy public schema privileges, memutus writer dari legacy SECURITY DEFINER, menyiapkan tiga restricted NOLOGIN principals dan lifecycle account history/config audit. NOT_APPLIED; transactional production rehearsal ROLLBACK PASS pada revision sebelumnya; final lifecycle trigger correction sedang diuji. General RBAC-1–7 tetap PLANNED.

- Audit source, route guards, middleware, user management UI, provider REST,
  provider Supabase, dan migration policy selesai secara statis.
- Dua test rollout permission yang ada lulus pada 2026-08-10.
- Subset authorization Smart Assistant SA-102/401 tersedia lokal: current active profile/version, exact Manager + explicit scope/domain, fresh authorizer helpers, isolated read-only QC, dan final gateway reauth. Ini belum containment endpoint legacy RBAC-1.
- SA-501 menambah dedicated PermissionService.canAccessSmartAssistant untuk route/menu/page, tanpa Admin fallback. Actor/status/grant/scope/version change meremount UI; denial gateway membersihkan chat/catalog/evidence/draft/PNG dan fences late replies. Visibility client bukan otorisasi data; canonical fresh gateway checks tetap authority.
- SA-502 configure UI/menu/route memakai exact active scoped Manager dengan use+configure karena capabilities/provider-test memerlukan use. Config GET/PUT backend existing tetap configure authorization; tidak mengubah schema/grant/general role matrix. Abort/remount/revoke membersihkan config/draft/probe; 7 config tests + synthetic browser PASS, full 270/270. Named DB/Auth/UAT pending.
- Assistant SA102/302/401 dormant single-batch APPLIED_PRODUCTION di form_qc hbdpqdqtmgvcefrlrgki, main/PG17.6 atas instruksi bypass Development. Dashboard success; postflight read-only pending sesi login ulang. Profile pending/version1 memakai constant metadata defaults tanpa UPDATE existing/updated_at hooks; batch mengassert digest legacy sebelum COMMIT. Gateway/cohort/LOGIN/provider tetap inactive. New REST signer menambahkan HS256 issuer/audience; strict assistant verifier menolak token lama/lintas mode. Route legacy verification tidak berubah.
- Production catalog/RLS/profile-trigger/settings metadata sudah diinspeksi read-only; bukan audit umum RBAC-1 atau live end-user acceptance. Legacy PUBLIC definer reachability dan FK delete-user setelah activity tetap activation gate.
- Working tree bersih pada awal pembuatan dokumen ini.

### 5.2 Task yang harus dikerjakan berikutnya

Lanjutkan **RBAC-1**. Jangan langsung membuat seluruh schema target RBAC sebelum
containment akses P0 dirancang dan diuji. RBAC-1 menggunakan profile dan
`access_rules` yang ada sebagai compatibility boundary sementara.

### 5.3 Checklist pembuka sesi berikutnya

1. baca `AGENTS.md`, `SYSTEM_MAP.md`, metadata, Current Handoff, Task Board,
   Decision Log, dan Known Issues pada dokumen ini;
2. jalankan `git status --short`;
3. tandai RBAC-1 `IN_PROGRESS` sebelum perubahan material pertama;
4. inventarisasi tabel/query yang masuk core read containment;
5. pastikan perubahan Supabase dan REST dirancang berpasangan;
6. jangan apply migration remote tanpa instruksi eksplisit.

### 5.4 Definition of done program RBAC

Program selesai ketika RBAC-1 sampai RBAC-7 berstatus `VERIFIED`, provider parity
lulus, postflight production selesai, tidak ada P0/P1 RBAC terbuka, dan
`SYSTEM_MAP.md` menggambarkan authorization flow final.

---

## 6. Task Board

| ID | Task | Dependency | Status | Exit utama |
|---|---|---|---|---|
| SA102/401 subset | Fondasi status/version dan isolated assistant roles/helpers | Smart Assistant + explicit user production instruction | `APPLIED_PRODUCTION` | Dormant single batch Dashboard success; atomic PG16 positive/negative rollback PASS, pending read-only postflight; general RBAC scope tetap planned |
| RBAC-1 | Containment akses data dan scope | Audit baseline | `IN_PROGRESS` | Grant RPC retensi QC terverifikasi di Supabase produksi. Core read/write dan scope lintas domain masih terbuka. |
| RBAC-2 | User lifecycle aman | RBAC-1 | `PLANNED` | Create/invite, suspend, delete, session revocation, last-admin guard |
| RBAC-3 | Katalog permission dan schema granular | RBAC-1, RBAC-2 | `PLANNED` | Role grants, user overrides, scopes, backfill, effective evaluator |
| RBAC-4 | Action authorization seluruh backend | RBAC-3 | `PLANNED` | Seluruh route/RPC/RLS memakai permission action + scope |
| RBAC-5 | Enforcement dan UX frontend | RBAC-3, RBAC-4 | `PLANNED` | Route/nav/button/query konsisten dengan capabilities |
| RBAC-6 | REST–Supabase parity dan legacy cleanup | RBAC-4, RBAC-5 | `PLANNED` | Kontrak dan keputusan allow/deny ekuivalen pada kedua provider |
| RBAC-7 | Security verification dan rollout | RBAC-1–RBAC-6 | `PLANNED` | Test matrix, UAT, runbook, production postflight, observability |

---

## 7. Task Detail

### RBAC-1 — Containment Akses Data dan Scope

**Tujuan:** menutup jalur P0 tanpa menunggu redesign schema penuh. Setiap akses
core data membutuhkan profile yang masih ada, role yang diizinkan, dan scope
resource berdasarkan `access_rules` saat ini.

**Ruang lingkup:**

- REST read routes untuk plants, units, sub-units, samples, parameters, records,
  aggregate/report query yang membaca `analysis_records`, validation queue, dan
  domain query yang menerima plant/sample id;
- REST write routes yang saat ini hanya memakai `requireAuth` atau membebaskan
  manager dari scope;
- Supabase SELECT/INSERT/UPDATE/DELETE policies pada hierarchy organisasi,
  sample, parameter, dan `analysis_records`;
- compatibility resolution untuk `permissions.scope.plants`, legacy `plants`,
  `allowed_plants`, unit, sub-unit, serta category;
- denial untuk token valid yang profile-nya tidak ada.

**Deliverables:**

- inventory route/table dengan classification read/write/destructive;
- middleware `requireActiveAuthorization` dan scoped resource guards;
- reusable SQL/query predicate untuk hierarchy sample → sub-unit → unit → plant;
- migration containment RLS baru yang drop/replace policy authenticated-wide;
- no-scope behavior `deny`, kecuali admin;
- regression test cross-plant, cross-unit, cross-sub-unit, category, missing
  profile, guest, manager, dan wildcard legacy;
- update dokumentasi perilaku compatibility sementara.

**Code Change Map awal:**

- `server/src/middleware/auth.ts`;
- `server/src/routes/records.ts`;
- `server/src/routes/organization.ts`;
- `server/src/routes/samples.ts`;
- `server/src/routes/users.ts` untuk validation queries;
- `server/src/routes/reports.ts`, `domains.ts`, dan service report terkait;
- `supabase/migrations/<timestamp>_harden_core_rbac_scope.sql`;
- `tests/rbac/*`;
- `SYSTEM_MAP.md` dan dokumen ini.

**Acceptance criteria:**

1. guest tidak dapat membaca core QC data;
2. operator/analyst/manager hanya mendapat rows dalam assigned scope;
3. manager tidak lagi bypass scope;
4. empty/malformed scope menghasilkan 403 atau zero rows secara konsisten;
5. client tidak dapat memperluas akses dengan mengganti query/body sample id;
6. REST dan Supabase mempunyai test case containment yang sama;
7. admin tetap dapat mengakses seluruh plant;
8. endpoint health/login/profile-self yang memang tidak memerlukan resource scope
   tetap berfungsi.

**Verifikasi wajib:** unit middleware, integration route, migration executable
test, RLS authenticated smoke dengan minimal admin/manager/operator/analyst/guest,
dan query-plan check pada hierarchy join.

**Rollback:** migration rollback hanya mengembalikan policy terakhir yang telah
direview; jangan mengembalikan policy `auth.uid() IS NOT NULL` secara global.

**Handoff ke RBAC-2:** catat semua asumsi active profile/session dan daftar endpoint
user management yang masih memakai workflow lama.

---

### RBAC-2 — User Lifecycle Aman

**Tujuan:** mengganti self-signup-as-admin-workflow dengan lifecycle server-side
yang aman dan memastikan perubahan status langsung membatasi akses.

**Ruang lingkup:** create/invite, activation, suspend, reactivate, password/reset
handoff, soft deactivation, hard delete, session revocation, login history, dan
last-admin protection.

**Deliverables:**

- `user_profiles.status` dan constraint canonical;
- admin-only create/invite service yang memakai Supabase Admin API/Edge Function
  atau server-side auth adapter; service-role credential tidak pernah dikirim ke
  browser;
- REST `/auth/register` dinonaktifkan pada production atau diubah menjadi
  invite-only policy;
- UI `UserManagement` tidak lagi memanggil `api.auth.signUp` untuk membuat user;
- transactional assignment role + initial scope + initial permissions;
- suspend/deactivate yang mencabut refresh/session melalui server-side auth API
  dan langsung ditolak oleh active-profile guard;
- soft deactivate sebagai default, hard delete sebagai explicit admin action;
- last-active-admin, self-demotion, self-suspend, dan self-delete guard;
- API mengembalikan 404 bila target tidak ada, bukan success semu;
- before/after audit event dengan reason dan correlation id.

**Code Change Map awal:**

- `server/src/routes/auth.ts`, `server/src/routes/users.ts`;
- `server/src/middleware/auth.ts`;
- `services/providers/types.ts`;
- `services/providers/rest/index.ts`;
- `services/providers/supabase/index.ts`, `services/api/users.ts`;
- `components/configuration/UserManagement.tsx`;
- optional `supabase/functions/admin-manage-users/`;
- migration status/audit; `tests/rbac/userLifecycle*`.

**Acceptance criteria:**

1. membuat user tidak mengganti sesi admin;
2. user baru default `pending`/least-privilege dan empty scope;
3. suspend/deactivate ditolak pada request berikutnya di kedua provider;
4. sistem tidak dapat kehilangan seluruh admin aktif;
5. manager tidak dapat membuat admin atau mengelola user tanpa delegation;
6. delete/deactivate target yang tidak ada menghasilkan 404;
7. seluruh mutation mempunyai audit before/after dan actor;
8. tidak ada service-role secret pada bundle frontend atau source.

**Rollback:** status/profile changes harus dapat dipulihkan tanpa menghidupkan token
lama secara otomatis. Hard delete hanya setelah backup/retention policy disetujui.

**Handoff ke RBAC-3:** sediakan canonical role/status, lifecycle API, dan active-user
guard stabil untuk menjadi fondasi schema permission.

---

### RBAC-3 — Katalog Permission dan Schema Granular

**Tujuan:** memindahkan authorization dari JSON longgar dan role checks tersebar ke
katalog action, role grants, user overrides, dan normalized scopes.

**Deliverables:**

- migration tabel pada bagian Target data model;
- seed permission catalog dan role matrix yang direview business owner;
- unique/check/FK/index untuk evaluator dan scope query;
- SQL helpers `has_permission` dan `can_access_*`;
- explicit deny precedence dan expiry semantics;
- `permission_version` increment pada setiap mutation akses;
- backfill dari `access_rules.permissions`, `plants`, `allowed_plants`,
  `allowed_categories`, serta rollout gate Evaluasi Semen/PSD;
- preflight diff: akses sebelum vs sesudah untuk setiap user;
- compatibility view/adapter; legacy JSON tidak langsung dihapus;
- TypeScript permission catalog generated/validated dari daftar canonical;
- management RPC/API yang memvalidasi actor delegation ceiling.

**File target awal:**

- `supabase/migrations/<timestamp>_create_granular_rbac.sql`;
- bootstrap mirror pada `server/src/db/init.sql`;
- `types/users.ts` atau file type RBAC baru;
- `config/permissions.ts` atau `services/authz/permissionCatalog.ts`;
- `server/src/services/authorization.ts`;
- `tests/rbac/effectivePermissions*`, `scopeResolution*`, `backfillParity*`.

**Acceptance criteria:**

1. setiap permission code unik, terdokumentasi, dan mempunyai role seed;
2. deny override mengalahkan allow role;
3. expired override/scope tidak efektif;
4. descendant scope deterministik dan empty scope tetap deny;
5. admin global tidak membutuhkan row wildcard buatan user;
6. backfill tidak memberikan akses baru tanpa approval;
7. migration reversible secara schema dan mempunyai data rollback/export plan;
8. direct authenticated DML untuk role/permission/scope dicabut.

**Handoff ke RBAC-4:** lampirkan route-to-permission mapping draft dan helper API
yang sudah mempunyai parity test lokal.

---

### RBAC-4 — Action Authorization Seluruh Backend

**Tujuan:** mengganti `requireAuth`, blanket `requireRole`, dan
`requireRoleForMethods` sebagai authorization akhir dengan permission action,
scope, ownership, serta workflow rule.

**Deliverables:**

- route-to-permission inventory untuk setiap Express endpoint, Supabase table,
  RPC, dan Edge Function;
- middleware `authorize(permission, resourceResolver)`;
- authorization context hanya dimuat dari database/capability authority terbaru;
- SQL query selalu memfilter scope, bukan filter setelah fetch;
- RLS `USING` dan `WITH CHECK` per action;
- ownership rules `update_own` vs `update_any`;
- validation separation-of-duties;
- explicit permission untuk export, WhatsApp send, backup, archive/delete, import,
  dan config write;
- hapus manager mutation implicit dan manager scope bypass;
- standard 401/403/404 response semantics tanpa membocorkan existence resource di
  luar scope;
- security audit untuk high-risk action.

**Prioritas route:**

1. records dan validation;
2. users/auth;
3. system backup/archive/delete;
4. configuration organization/sample/parameter/target;
5. reports/export/WhatsApp;
6. control sample, abnormality, QAF, moisture, NCQR;
7. Cement Evaluation dan PSD tanpa merusak rollout gate yang sudah ada.

**Acceptance criteria:**

1. tidak ada protected business route yang bergantung hanya pada valid JWT;
2. tidak ada mutation yang diizinkan hanya karena method dan coarse role;
3. seluruh destructive/high-risk action mempunyai permission tersendiri;
4. ownership dan validation SoD diuji;
5. request resource di luar scope selalu ditolak;
6. Cement Evaluation/PSD tetap provider-neutral dan default-off sesuai keputusan
   rollout saat ini;
7. route inventory menunjukkan 100% mapping atau exception terdokumentasi.

**Handoff ke RBAC-5:** capability codes dan response semantics sudah frozen untuk
frontend; perubahan berikutnya membutuhkan contract review.

---

### RBAC-5 — Enforcement dan UX Frontend

**Tujuan:** membuat route, navigation, data selector, dan mutation controls
merefleksikan effective capabilities backend tanpa menganggap frontend sebagai
security boundary.

**Deliverables:**

- provider method `getCapabilities()` dan typed response;
- auth store menyimpan capabilities, scope, status, dan permission version;
- invalidasi capabilities setelah self permission update, login, refresh,
  status event, atau version mismatch;
- `PermissionService` beralih dari implicit role defaults ke explicit action codes;
- TanStack route guards memakai capability yang relevan;
- Sidebar, report tabs, analysis tabs, dan Configuration navigation difilter;
- tombol/form mutation disable/hide sesuai action, dengan read-only state jelas;
- mapping seluruh actual config tab: structure, samples, library, parameters,
  hourly, moisture, targets, correction, organization, shift-crew, users,
  archiving, backup, dan WhatsApp;
- plant/unit/sub-unit/sample selectors hanya memuat scope yang diizinkan;
- stale selected resource dibersihkan ketika capability berubah;
- User Management menampilkan base role, effective permission, override, scope,
  expiry, dan reason secara terpisah;
- delegated manager UI tidak dapat memilih role/permission di atas delegation
  ceiling.

**Acceptance criteria:**

1. direct URL ke route tanpa permission ditolak;
2. config tab permission benar-benar mengatur visibility dan read/write state;
3. `view` user tidak dapat memicu mutation melalui UI;
4. UI tetap menangani 403 backend secara aman;
5. unit/sub-unit/sample scope berfungsi, bukan hanya plant;
6. tidak ada fallback allow untuk permission yang hilang;
7. accessibility untuk disabled control, tooltip/reason, dan focus state lulus.

**Handoff ke RBAC-6:** sediakan capability snapshot fixtures untuk setiap role dan
provider serta daftar compatibility fallback yang masih aktif.

---

### RBAC-6 — REST–Supabase Parity dan Legacy Cleanup

**Tujuan:** memastikan provider switch tidak mengubah hak akses dan menghapus
fallback legacy hanya setelah hasil ekuivalen terbukti.

**Deliverables:**

- provider contract test untuk lifecycle, capabilities, user management, dan
  seluruh high-risk domain;
- fixture user/role/override/scope identik untuk REST dan Supabase;
- decision matrix allow/deny/status code/result rows dibandingkan otomatis;
- canonical serializer untuk capability dan scope;
- audit event parity minimum;
- RLS/RPC dan Express evaluator memakai semantic contract yang sama;
- hapus atau deprecate `access_rules.plants`, `allowed_plants`, category fallback,
  coarse `config_tabs`, dan role default frontend setelah compatibility window;
- selaraskan role constraint frontend, Supabase, dan PostgreSQL bootstrap;
- arsipkan/keluarkan emergency/rollback SQL dari migration path aktif sesuai
  keputusan repository migration tooling;
- dokumentasikan provider switch dan recovery procedure.

**Acceptance criteria:**

1. seluruh parity fixtures memberikan allow/deny dan row scope yang sama;
2. tidak ada role `viewer`/`supervisor` tersisa tanpa keputusan eksplisit;
3. tidak ada permissive legacy policy aktif;
4. compatibility fallback yang dihapus mempunyai preflight usage count nol;
5. production provider dapat berganti tanpa privilege gain/loss yang tidak
   disengaja;
6. `SYSTEM_MAP.md` menggambarkan authorization flow final.

**Handoff ke RBAC-7:** lampirkan parity report, daftar migration, rollback command
yang direview, dan semua known residual risk.

---

### RBAC-7 — Security Verification dan Rollout

**Tujuan:** membuktikan model RBAC aman, operasional, performant, dan dapat
dipulihkan sebelum program dinyatakan selesai.

**Test matrix minimum:**

- 5 role × seluruh permission risk tinggi;
- role grant × user allow × user deny × expiry;
- global/admin, one plant, one unit, one sub-unit, one sample, empty scope;
- cross-plant/cross-unit/cross-sample attempts;
- malformed/missing scope dan missing profile;
- pending/suspended/deactivated/deleted user dengan token lama;
- self-demotion, self-delete, last-admin, delegation escalation;
- create/update-own/update-any/delete/validate/validate-own;
- direct REST request, direct Supabase query, RPC, dan UI route;
- concurrency pada role/scope update dan request aktif;
- audit completeness dan immutability;
- RLS/query performance untuk report date range besar.

**Deliverables:**

- automated unit, integration, RLS, provider contract, dan E2E tests;
- security regression suite yang masuk command CI standar;
- migration preflight/postflight scripts tanpa secret;
- access-diff report per user sebelum rollout;
- staging UAT checklist dan sign-off;
- production rollout runbook bertahap;
- rollback plan per migration dan provider;
- monitoring 401/403 anomaly, denied-action audit, dan permission latency;
- admin access review/recertification procedure;
- final user/admin documentation.

**Rollout gate:**

1. seluruh P0/P1 closed atau mempunyai explicit risk acceptance;
2. local tests dan staging postflight lulus;
3. migration review dan backup/rollback readiness disetujui;
4. minimal satu user setiap role lulus UAT sesuai scope;
5. no unexpected privilege gain pada access diff;
6. production apply hanya atas instruksi eksplisit user;
7. postflight policy, grant, helper, row count, audit, dan browser smoke lulus.

**Program exit:** semua task `VERIFIED`, Known Issues tidak mempunyai P0/P1 terbuka,
Current Handoff menyatakan maintenance mode, dan changelog mencatat hasil
production verification.

---

## 8. Verification Strategy Lintas Task

### 8.1 Test layers

| Layer | Tujuan |
|---|---|
| Pure unit | precedence role/allow/deny/expiry dan scope resolution |
| Middleware unit | 401/403/404, active profile, action mapping |
| REST integration | query benar-benar scoped dan mutation tervalidasi |
| Migration executable | syntax, constraint, helper, grant, rollback readiness |
| RLS authenticated smoke | direct Supabase allow/deny per role/scope |
| Provider contract | response dan decision REST–Supabase ekuivalen |
| UI contract/E2E | route, nav, read-only, mutation, stale capability |
| Performance | index usage, report range, permission lookup latency |
| UAT | workflow nyata admin/manager/analyst/operator/guest |

### 8.2 Mandatory negative tests

Happy-path saja tidak cukup. Setiap permission/action baru minimal mempunyai test:

- user tanpa permission;
- user dengan permission tetapi resource di luar scope;
- user dengan deny override;
- expired grant/scope;
- missing/deactivated profile;
- body/query/path id tampering;
- direct provider access yang melewati UI.

---

## 9. Migration dan Rollout Safety

1. Satu migration mempunyai satu tujuan keamanan utama dan rollback note.
2. Migration tidak boleh menyimpan UUID production, email, atau secret.
3. Backfill harus deterministic dan menghasilkan before/after access diff.
4. Policy baru dibuat fail-closed; jangan memakai policy sementara `USING (true)`
   untuk authenticated role.
5. `SECURITY DEFINER` wajib fixed `search_path`, explicit owner review, dan
   restricted execute grant.
6. Jangan menghapus legacy column/table pada migration yang sama dengan backfill.
7. Terapkan compatibility window dan usage telemetry sebelum cleanup.
8. Apply staging/production dilakukan terpisah dari pembuatan migration lokal.
9. Setelah remote apply, catat project/environment, waktu, migration, actor secara
   non-secret, postflight, dan rollback status pada changelog.

---

## 10. Decision Log

Decision Log bersifat append-only. Koreksi keputusan lama dengan entry baru yang
mereferensikan ID lama.

| ID | Tanggal | Keputusan | Alasan / Dampak |
|---|---|---|---|
| RBAC-D001 | 2026-08-10 | Backend/database adalah authorization authority; frontend hanya UX guard. | Mencegah bypass melalui direct API/Supabase call. |
| RBAC-D002 | 2026-08-10 | Model target memakai role baseline + per-user allow/deny + normalized resource scope. | Mendukung granular permission tanpa mengandalkan JSON bebas. |
| RBAC-D003 | 2026-08-10 | Empty/missing scope berarti deny untuk non-admin. | Menutup fail-open pada profile baru dan malformed configuration. |
| RBAC-D004 | 2026-08-10 | Manager tidak mendapat global scope atau config write secara implicit. | Menyamakan least privilege dengan deskripsi role manager read-oriented. |
| RBAC-D005 | 2026-08-10 | Permission menggunakan action codes, bukan hanya level `view/edit/full`. | Export, validate, delete, execute, dan manage membutuhkan risiko berbeda. |
| RBAC-D006 | 2026-08-10 | Explicit deny mengalahkan role allow; grant/scope dapat mempunyai expiry. | Mendukung exception dan akses sementara yang dapat diaudit. |
| RBAC-D007 | 2026-08-10 | Canonical role awal adalah admin, manager, analyst, operator, guest. | Menghilangkan drift `viewer`/`supervisor`; perubahan memerlukan keputusan baru. |
| RBAC-D008 | 2026-08-10 | User creation dilakukan server-side/invite flow, bukan browser `signUp` dari sesi admin. | Mencegah session replacement dan penggunaan service credential di client. |
| RBAC-D009 | 2026-08-10 | Soft deactivation adalah default; hard delete adalah aksi terpisah dan berisiko tinggi. | Menjaga referential integrity dan auditability. |
| RBAC-D010 | 2026-08-10 | Containment P0 dikerjakan sebelum normalized RBAC redesign. | Mengurangi exposure segera dan menjaga task dapat di-rollout bertahap. |
| RBAC-D011 | 2026-10-03 | Assistant memakai exact Manager tanpa Admin bypass, current database status/scope dan issuer/audience per auth mode; signer REST menambah claims sementara verifier legacy tetap kompatibel. | SA-401 dependency subset, bukan penerapan umum RBAC-1; token legacy perlu login ulang hanya untuk assistant. |
| RBAC-D012 | 2026-10-03 | Dedicated smart-assistant route/menu/page helper memerlukan exact Manager, active status, explicit grant, verified-version shape dan nonempty canonical scope. Akses profil/session berubah atau gateway menyangkal membuang UI dan abort; generic Admin behavior existing tetap terpisah. | SA-501 UI dependency subset; canonical gateway/current database tetap authority. RBAC-1–RBAC-7 masih PLANNED. |
| RBAC-D013 | 2026-10-03 | SA-502 config UI dedicated gate memerlukan use+configure; configure-only UI tidak dapat mengakses capabilities/test existing. Backend config GET/PUT authorization tidak diubah; route/menu tidak memakai general Admin bypass. | UI/controller tests dan browser Admin/use-only/revoke PASS; fresh gateway authorization tetap authority, RBAC-1–RBAC-7 PLANNED. |
| RBAC-D014 | 2026-10-03 | User authorizes dormant assistant subset langsung production; constant pending/version1 defaults tanpa profile UPDATE menjaga legacy fields/hooks. Assistant isolation tidak mengubah existing public ACL/routines; exact fingerprints asserted sebelum single COMMIT. | General RBAC tetap PLANNED; semua assistant roles NOLOGIN dan module inactive. Live lifecycle/legacy SECURITY DEFINER review wajib sebelum activation. Postflight pending login ulang; tidak rerun batch. |
| RBAC-D015 | 2026-10-03 | Instruksi user terbaru memperluas role Assistant menjadi Manager/Admin dengan active profile, explicit module grant dan assigned module scope; menggantikan exact Manager restriction D011–D013 tanpa generic Admin bypass. Hanya Agus diusulkan untuk cohort, tidak seluruh Admin. | Source/UI/helper tests PASS, full 400 PASS/1 SKIP; two additional migrations NOT_APPLIED. Original production postflight 13/13 PASS, runtime/credentials/frontend live acceptance belum selesai. |
| RBAC-D016 | 2026-11-27 | Retensi manual QC yang mendukung penghapusan lintas plant memerlukan profil admin yang dibaca saat request. Pada Supabase, sesi autentikasi tetap dibutuhkan untuk mencapai pemeriksaan role di RPC. | Menutup grant legacy dan menyamakan mutasi Supabase dengan guard REST. Rollback menutup akses RPC aplikasi dan mempertahankan pemeriksaan admin. |

---


## 11. Known Issues / Risks

| ID | Severity | Status | Risiko | Target penutupan |
|---|---|---|---|---|
| RBAC-R001 | P0 | Open | REST core reads hanya memerlukan JWT dan tidak scoped. | RBAC-1 |
| RBAC-R002 | P0 | Open | Supabase authenticated-wide read policy dapat membocorkan data lintas scope. | RBAC-1 |
| RBAC-R003 | P0 | Open | Token user tanpa profile aktif dapat tetap memakai route `requireAuth` saja. | RBAC-1/RBAC-2 |
| RBAC-R004 | P0 | Open | Admin UI membuat user melalui browser sign-up dan dapat mengganti sesi. | RBAC-2 |
| RBAC-R005 | P1 | Open | Manager REST mutation dan scope bypass tidak konsisten dengan UI/Supabase. | RBAC-1/RBAC-4 |
| RBAC-R006 | P1 | Open | `view/edit/full` dan `config_tabs` belum menjadi action enforcement. | RBAC-3–RBAC-5 |
| RBAC-R007 | P1 | Open | Unit/sub-unit/sample scope UI dan backend belum konsisten. | RBAC-1/RBAC-3/RBAC-5 |
| RBAC-R008 | P1 | Open | `access_rules` arbitrary JSON tidak tervalidasi dan manager dapat mengubahnya pada REST. | RBAC-2/RBAC-3 |
| RBAC-R009 | P1 | Open | Tidak ada last-admin/self mutation guard pada API. | RBAC-2 |
| RBAC-R010 | P1 | Open | Role constraint drift antara frontend, REST, local schema, dan migration lama. | RBAC-3/RBAC-6 |
| RBAC-R011 | P1 | Open | Direct Supabase user mutation tidak menghasilkan audit setara REST. | RBAC-2/RBAC-4 |
| RBAC-R012 | P2 | Open | Migration folder berisi secure/permissive/emergency/rollback SQL yang ambigu. | RBAC-6 |
| RBAC-R013 | P2 | Open | Test RBAC umum, privilege escalation, scope, dan provider parity belum ada. | RBAC-1–RBAC-7 |
| RBAC-R014 | P2 | Open | Policy efektif production belum diinspeksi live pada audit awal. | Preflight RBAC-1 / RBAC-7 |
| RBAC-R015 | P0 | Mitigasi terverifikasi di Supabase produksi | Migration historis memberi EXECUTE pada fungsi retensi definer kepada `authenticated` tanpa pemeriksaan role internal. | Migration `20261127120000` commit, pemeriksaan admin aktif, grant efektif sesuai target. |

---

## 12. Changelog

Changelog bersifat append-only; entry terbaru ditempatkan paling bawah.

### 2026-08-10 — RBAC-0 Audit dan Implementation Plan

- **Status:** `VERIFIED` untuk audit/perencanaan; RBAC-1–RBAC-7 masih `PLANNED`.
- **Perubahan:** membuat `rbac_implementation_plan.md` sebagai SSOT program RBAC.
- **Keputusan:** menetapkan security invariants, canonical role, target permission
  model, tujuh task bertahap, rollout gate, dan documentation contract.
- **File:** `rbac_implementation_plan.md`.
- **Migration:** tidak ada.
- **Remote apply:** tidak ada.
- **Verifikasi:** audit source sebelumnya selesai; test rollout permission
  Cement Evaluation dan PSD lulus 2/2; dokumen direview terhadap urutan
  implementasi yang disepakati.
- **Next task:** RBAC-1 — Containment akses data dan scope.


### 2026-10-03 — Smart Assistant authorization dependency subset

- RBAC-1–RBAC-7 tetap PLANNED; general endpoint containment belum diimplementasikan oleh sesi SA-401.
- Assistant current status/version/scope berasal dari local SA-102 foundation; SA-401 memakai strict per-mode identity, fresh own-profile/hierarchy helpers dan exact Manager/module/domain/owner/final resource checks.
- Shared change: server/src/middleware/auth.ts menambah HS256 issuer cemlab-qc-rest dan audience cemlab-qc-api saat issue token baru. Verifier legacy tetap kompatibel; assistant menolak token tanpa claims/lintas mode. Tidak mengubah general role matrix atau memberi Admin bypass.
- Files: server/src/services/smartAssistant/identity.ts, shared/smartAssistant/identity.ts, gatewayServices.ts, supabase/functions/_shared/smartAssistant/identity.ts; SA-401 migration lokal dan SSOT Smart Assistant/System Map.
- Migration remote NOT_APPLIED; 44 gateway DB checks + status/scope/provider parity tests dan exact rollback PASS pada disposable. Tidak ada remote auth/user inspection atau credential provisioning. Roadmap umum tetap RBAC-1 berikutnya.

### 2026-10-03 — SA-501 dedicated Manager UI gate

- Files: services/permissions.ts, services/domain/smartAssistant.ts, router.tsx, config/navigationConfig.ts, pages/SmartAssistantPage.tsx dan memory-only UI controller/components; shared gateway catalog final access fingerprint. Explicit use + active exact Manager/nonempty scope/version/session actor diperlukan, tanpa generic Admin defaults.
- Access key change aborts/remounts; gateway denial membersihkan chat/catalog/history/draft/evidence/PNG dan fences ignored-abort replies. Discovery reader menggunakan RLS/grants existing, total count ditolak bila akses berubah di luar current page. Client visibility tetap bukan authority.
- Validation: dedicated negative role/status/version/grant/scope/session/menu tests dan Chrome synthetic Admin/revoke fixture PASS; full 263/263, 53 gateway + 43 store PostgreSQL disposable checks/rollback. Authenticated named Development route/UAT belum dilakukan; gateway inactive.
- No migration/grant baru atau apply/provisioning remote. RBAC-1–RBAC-7 tetap PLANNED; roadmap umum berikutnya RBAC-1.

### 2026-10-03 — SA-502 configuration UI dependency

- Files: services/domain/smartAssistant.ts, router.tsx, config/navigationConfig.ts, pages/SmartAssistantConfigPage.tsx, components/smartAssistant/SmartAssistantConfigWorkspace.tsx, services/smartAssistant/configController.ts dan tests/smartAssistant/uiConfig*. Dedicated configure gate mewajibkan active exact scoped Manager + use/configure/session/version, tanpa Admin fallback.
- Client visibility bukan authority; config/probe tetap existing fresh gateway checks. Backend configure GET/PUT, schema dan grants tidak berubah. Denial/actor change membersihkan config/draft/probe; late responses di-fence.
- Validation: 7 config tests/full 270/270, scoped UI/core/client/test typechecks, frontend build dan Chrome synthetic role/revoke/mobile/keyboard PASS. Named Auth/DB/UAT NOT_RUN; gateway inactive. No migration/apply/deploy/push/credential provisioning. General RBAC task board tetap PLANNED; next RBAC-1.

### 2026-10-03 — Dormant assistant production dependency

- User explicit bypass Development; SA102/302/401 pada form_qc hbdpqdqtmgvcefrlrgki main PG17.6 APPLIED_PRODUCTION/Dashboard single-COMMIT success. Read-only postflight pending login ulang setelah session/OAuth expiry; batch tidak diulang.
- SA102 constant pending/version1 defaults tanpa existing-profile UPDATE, exact source types guards; new trigger/isolated NOLOGIN roles/helpers untuk assistant saja. Legacy public ACL/RLS/routines/policies/profile-trigger+original field digest asserted sebelum COMMIT. Existing app_settings helper tidak membuat alias; owner SET grant sementara dicabut. No user/cohort/login activation, no QC mutations.
- Files ketiga assistant migrations, SQL sentinel/nonsuper assertions/settings variants, productionMigration.ts/testProductionMigration.ps1/sa602_postflight.sql, productionMigration.test.ts dan SSOT Smart Assistant/SYSTEM_MAP/release docs. Atomic PG16.13 positive+negative rollback/cleanup PASS; full394 total393PASS/1SKIP, strict types,63gateway+43store/checksum/rollback PASS. PUBLIC definer reachability dan assistant FK delete-user lifecycle wajib sebelum activation.
- General RBAC-1–RBAC-7 tetap PLANNED; assistant subset APPLIED_PRODUCTION belum runtime/UAT VERIFIED. Gateway/roles dormant; next assistant read-only postflight, general roadmap RBAC-1.

### 2026-10-03 — Explicit Admin Assistant scope and runtime prerequisites

- User scope supersedes historical Manager-only assistant gate: Manager/Admin active with explicit module grants, assigned module scope and current source permissions. Role alone gives no access. General RBAC-1–7 remains PLANNED.
- New helper/runtime-isolation migrations NOT_APPLIED. Original production postflight 13/13 PASS; final runtime production ROLLBACK and disposable positive/negative/lifecycle tests PASS. Public effective schema privileges preserved, new restricted NOLOGIN credentials pending; owned history cascade and config deleted-actor cleanup avoid legacy account deletion regression.
- Source/UI/tests/domain/navigation/error messages plus two migrations, productionRuntimeMigration/rehearsal/testProductionMigration/cohort SQL and SSOT/docs changed. Full403/402PASS/1SKIP, strict types/front build/Deno import PASS. Agus pending/version1/no module grant unchanged; main gateway inactive, provider capability failed, no live acceptance yet.

### 2026-10-03 — Runtime migration/cohort dependency committed

- New assistant Admin/module scope and runtime isolation APPLIED_PRODUCTION atas action-time user approval; postflight9/9 true, original foundation13/13 already PASS. Only Agus active/version2/use+configure/module all plants; original permissions/scope preserved by atomic assert. Other Admin accounts not activated automatically.
- Runtime remains inactive: three principals NOLOGIN until user credential handoff, provider plan HTTP429, no allowlisted model. Frontend Agus menu/route accessible. Main Edge deployed/JWT enabled/default inactive; no QC DML. Evidence SSOT/production receipt/runtime setup; general RBAC unchanged.

### 2026-11-27 — RBAC-1 — Retensi manual QC

- Migration [pembatasan RPC](supabase/migrations/20261127120000_restrict_delete_old_records.sql), [rollback](supabase/rollback/20261127120000_restrict_delete_old_records.sql), dan [uji PostgreSQL](tests/rbac/deleteOldRecords.sql). PostgreSQL 16 disposable memverifikasi grant, penolakan profil non-admin atau hilang, cutoff tanggal, filter sampel, dan rollback yang menutup akses aplikasi.
- [Route REST](server/src/routes/system.ts) memeriksa admin untuk preview dan delete, meneruskan count RPC, serta meneruskan error fungsi ke handler Express. [Konfigurasi](pages/Configuration.tsx) dan [Data Cleanup](components/configuration/System.tsx) memakai status admin untuk visibilitas.
- Uji HTTP Express dengan router terpasang sesuai urutan dan PostgreSQL disposable lulus. Request tanpa sesi, manager, dan token tanpa profil ditolak. Admin dapat preview dan menerima jumlah penghapusan yang sesuai. Suite regresi `npm test` menghasilkan 519 lulus dan 1 dilewati. Build frontend masih gagal pada impor `restFetch` di Executive Report yang tercatat pada audit sebelumnya.
- Status migration produksi belum diterapkan. Sebelum apply, inspeksi metadata fungsi dengan akses baca-saja. Setelah apply, target readback adalah `anon_execute=false`, `authenticated_execute=true`, dan `service_role_execute=false`. Grant `authenticated` memungkinkan RPC dijangkau. Pemeriksaan role di tubuh fungsi tetap membatasi mutasi ke admin. Periksa owner, definisi, `search_path`, dan ACL dari catalog tanpa memanggil fungsi retensi.

```sql
SELECT p.oid::regprocedure AS routine,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute,
       pg_get_functiondef(p.oid) AS definition
FROM pg_proc AS p
WHERE p.oid = to_regprocedure('public.delete_old_records(timestamptz,uuid)');
```

### 2026-11-27 — RBAC-1 — Penerapan RPC retensi ke produksi

- Supabase `form_qc` main (`hbdpqdqtmgvcefrlrgki`) menerapkan migration `20261127120000` melalui SQL Editor setelah user mengonfirmasi eksekusi pada peringatan dashboard.
- Rehearsal wrapper pada PostgreSQL 16 disposable lulus. Transaksi produksi memeriksa fingerprint fungsi historis dan jumlah overload, menerapkan SQL yang direview, mengassert grant, lalu mencatat versi dan isi migration di `supabase_migrations.schema_migrations` sebelum commit.
- Receipt setelah commit menunjukkan owner `postgres`, `SECURITY DEFINER`, `search_path=pg_catalog, pg_temp`, `anon_execute=false`, `authenticated_execute=true`, `service_role_execute=false`, dan `admin_check=true`. Eksekusi deployment hanya menyentuh definisi, grant, dan riwayat migration. Uji penghapusan dilakukan pada fixture lokal.
- Rollback fail-closed tersedia untuk menutup akses RPC aplikasi sambil mempertahankan guard admin. Perubahan UI dan Express dari sesi lokal belum dirilis dalam deployment ini.
