# Security Hardening Implementation Plan

Tanggal audit: 2026-06-09
Baseline score: 38/100 - High Risk
Target score phase 1: >= 60/100
Target score phase 2: >= 75/100
Target score final: >= 85/100

## Ringkasan Risiko

Aplikasi belum layak production tanpa hardening besar. Risiko utama bukan SQL injection klasik, tetapi kombinasi broken access control, Supabase edge functions dengan service role tanpa validasi auth yang cukup, eksekusi formula via `eval`/`new Function`, potensi stored XSS dari HTML tooltip chart, dan credential hardcoded di repo.

Area prioritas:

| Area | Baseline | Target | Prioritas |
|---|---:|---:|---|
| Authorization/RBAC/ABAC | 25/100 | 85/100 | Critical |
| Supabase edge functions | 20/100 | 85/100 | Critical |
| Injection, XSS, DOM manipulation | 35/100 | 85/100 | Critical |
| Secrets/config management | 30/100 | 90/100 | Critical |
| Auth/session hardening | 45/100 | 80/100 | High |
| Infra headers/CORS/TLS | 55/100 | 85/100 | High |
| Dependency hygiene | 50/100 | 80/100 | High |
| RLS policy governance | 45/100 | 85/100 | High |

## Prinsip Implementasi

- Perbaiki kontrol akses sebelum menambah fitur baru.
- Hilangkan eksekusi JavaScript dinamis dari data user atau database.
- Jangan gunakan service role pada endpoint yang dapat dipanggil publik tanpa validasi admin/cron yang kuat.
- Semua secret harus berasal dari environment atau secret manager, bukan file repo.
- Terapkan defense-in-depth: validasi server, RLS database, CSP browser, rate limit, dan audit log.
- Setiap fase harus punya test verifikasi dan rollback plan.

## Phase 0 - Emergency Containment

Target durasi: 1-2 hari
Tujuan: menutup celah paling kritikal yang bisa langsung dieksploitasi.

### Task List

- [ ] Rotasi semua credential yang pernah muncul di repo:
  - [ ] Password FDW/database di `supabase/migrations/add_fdw_user_mapping.sql`.
  - [ ] Password database di `_check_types.py`.
  - [ ] Token OAuth/test token di `test-oauth-parsing.cjs` jika pernah valid.
  - [ ] Supabase service role key, anon key jika pernah ikut tersebar, Google refresh token, Azure secret, WuzAPI token.
- [ ] Hapus credential hardcoded dari file repo dan ganti dengan placeholder environment variable.
- [ ] Pastikan `.env`, `.env.local`, `.env.production`, backup dump, dan tar deploy tidak pernah tracked.
- [ ] Disable sementara atau restrict akses function berisiko tinggi:
  - [ ] `import-labhar`
  - [ ] `backup-data`
  - [ ] `export-to-sheets`
  - [ ] `sync-powerbi`
  - [ ] `ncqr-auto-detect`
  - [ ] `get-db-stats`
  - [ ] `send-hourly-report`
- [ ] Tambahkan allowlist CORS sementara untuk domain aplikasi production.
- [ ] Pastikan `JWT_SECRET` wajib ada di production dan aplikasi gagal start jika secret masih default.
- [ ] Nonaktifkan deploy migration permisif seperti `rollback_to_permissive.sql` dari pipeline production.

### Acceptance Criteria

- Tidak ada secret real yang tersisa di source code.
- Semua secret kritikal sudah dirotasi.
- Edge function service-role tidak bisa dipanggil publik tanpa auth/cron secret valid.
- Production tidak bisa start dengan default JWT secret.

## Phase 1 - Access Control Foundation

Target durasi: 3-5 hari
Tujuan: mencegah user biasa menjalankan aksi admin atau mutasi data sensitif.

### Task List

- [ ] Buat middleware backend:
  - [ ] `requireAuth` tetap untuk user login.
  - [ ] `requireRole(...roles)` untuk admin/manager/operator/analyst/guest.
  - [ ] `requirePermission(permission)` untuk permission granular.
  - [ ] `requireSelfOrRole(paramUserId, roles)` untuk endpoint profil user.
- [ ] Validasi role dari database pada setiap request sensitif, bukan hanya dari token.
- [ ] Terapkan role guard pada route:
  - [ ] `server/src/routes/users.ts`: list users, update role, access rules, delete user, login history.
  - [ ] `server/src/routes/system.ts`: settings, backup, db stats, delete old records.
  - [ ] `server/src/routes/reports.ts`: recipients, templates, WhatsApp broadcast.
  - [ ] `server/src/routes/samples.ts`: categories, samples, parameters, templates, formulas, quality targets.
  - [ ] `server/src/routes/organization.ts`: plants, units, sub-units, shifts, operators.
  - [ ] `server/src/routes/domains.ts`: QAF, NCQR, business domain config.
  - [ ] `server/src/routes/records.ts`: create/update/validate records by plant/sample permission.
- [ ] Perbaiki import auth di `server/src/routes/shiftCrew.ts` agar memakai middleware yang benar.
- [ ] Tambahkan server-side validation untuk role value dan permission value.
- [ ] Tambahkan audit log untuk aksi admin:
  - [ ] Role change.
  - [ ] User delete.
  - [ ] System setting update.
  - [ ] Formula/template update.
  - [ ] Data delete/backup/export.
  - [ ] WhatsApp send.

### Acceptance Criteria

- User guest/operator tidak bisa memanggil endpoint admin.
- User hanya bisa membaca/mengubah profil sendiri kecuali admin/manager.
- Semua endpoint destructive dan broadcast butuh role eksplisit.
- Ada automated test untuk minimal kasus allow dan deny per route sensitif.

## Phase 2 - Injection, XSS, and DOM Hardening

Target durasi: 4-7 hari
Tujuan: menghilangkan eksekusi kode dari data dan menutup jalur stored XSS/browser DOM manipulation.

### Task List

- [ ] Ganti formula evaluator:
  - [ ] Hapus `new Function` dari `services/formulaEngine.ts`.
  - [ ] Hapus `eval` dari `ControlChart.tsx`.
  - [ ] Hapus `eval` dari `DailyEntryForm.tsx`.
  - [ ] Gunakan parser expression aman seperti `expr-eval` atau parser AST custom dengan whitelist operator.
  - [ ] Whitelist identifier hanya parameter code yang valid.
  - [ ] Whitelist function matematika yang dibutuhkan saja.
  - [ ] Batasi panjang formula dan kompleksitas AST.
  - [ ] Reject formula yang mengandung property access, call arbitrary function, assignment, template string, global object, DOM API, network API.
- [ ] Tambahkan validasi formula server-side sebelum menyimpan parameter/template.
- [ ] Tambahkan migration atau script untuk scan formula existing dan tandai formula yang tidak valid.
- [ ] Escape semua nilai yang masuk ke ECharts HTML tooltip:
  - [ ] `AbnormalitySpiderChart.tsx`
  - [ ] `MainDashboard.tsx`
  - [ ] `BoxPlotChart.tsx`
  - [ ] `TrendChart.tsx`
  - [ ] `ComparisonTrendChart.tsx`
  - [ ] `CoatingBehaviorView.tsx`
  - [ ] Komponen chart lain yang memakai `tooltip.formatter` dengan string HTML.
- [ ] Prefer `tooltip.renderMode = "richText"` jika tidak butuh HTML.
- [ ] Tambahkan helper `escapeHtml` terpusat untuk formatter yang harus HTML.
- [ ] Review dependency `marked`; hapus jika tidak dipakai atau sanitasi output jika dipakai.
- [ ] Tambahkan CSP tanpa `unsafe-eval` setelah formula evaluator aman:
  - [ ] `default-src 'self'`
  - [ ] `script-src 'self'`
  - [ ] `object-src 'none'`
  - [ ] `base-uri 'self'`
  - [ ] `frame-ancestors 'self'`
  - [ ] Allowlist `connect-src` hanya Supabase/API/domain yang diperlukan.
- [ ] Tambahkan test XSS payload untuk tooltip dan formula.

### Acceptance Criteria

- Tidak ada `eval` atau `new Function` di source aplikasi.
- Formula berbahaya seperti akses `globalThis`, `document`, `window`, `fetch`, `constructor`, dan property chain ditolak.
- Tooltip menampilkan payload HTML sebagai teks, bukan menjalankan HTML/script/event handler.
- CSP dapat diterapkan tanpa `unsafe-eval`.

## Phase 3 - Supabase Edge Functions and RLS

Target durasi: 4-7 hari
Tujuan: memastikan service role hanya dipakai setelah auth/authorization kuat dan database policy konsisten.

### Task List

- [ ] Buat helper auth bersama untuk edge functions:
  - [ ] Parse `Authorization: Bearer`.
  - [ ] Verifikasi token via Supabase auth.
  - [ ] Fetch user profile/role dari database.
  - [ ] Require admin/manager sesuai function.
  - [ ] Return 401/403 konsisten.
- [ ] Terapkan helper ke:
  - [ ] `import-labhar`
  - [ ] `backup-data`
  - [ ] `export-to-sheets`
  - [ ] `sync-powerbi`
  - [ ] `ncqr-auto-detect`
  - [ ] `get-db-stats`
  - [ ] `set-google-token`
- [ ] Perbaiki `send-hourly-report`:
  - [ ] Cron path hanya menerima HMAC/cron secret valid.
  - [ ] User path harus verifikasi JWT dan role.
  - [ ] Jangan menganggap Authorization header otomatis valid.
- [ ] Batasi CORS edge functions ke origin production dan staging.
- [ ] Kurangi penggunaan service role:
  - [ ] Gunakan anon/client user context bila memungkinkan.
  - [ ] Service role hanya untuk operasi admin internal setelah role check.
- [ ] Review dan rapikan RLS:
  - [ ] Pastikan policy permissive tidak aktif.
  - [ ] Revisi policy NCQR yang memakai `USING (true)` dan `WITH CHECK (true)`.
  - [ ] Terapkan ABAC berdasarkan `access_rules`, plant, sample, role, atau ownership.
  - [ ] Tambahkan test query untuk role guest/operator/analyst/manager/admin.
- [ ] Tambahkan CI check untuk mendeteksi policy `true` pada tabel sensitif.

### Acceptance Criteria

- Semua edge function sensitif mengembalikan 401 tanpa token valid.
- Semua edge function sensitif mengembalikan 403 untuk role tidak cukup.
- Cron endpoint tidak bisa dipicu dengan bearer token asal-asalan.
- RLS production tidak punya broad policy pada tabel sensitif kecuali memang read-only public by design.

## Phase 4 - Auth, Session, and Abuse Protection

Target durasi: 3-5 hari
Tujuan: mengurangi dampak XSS, brute force, token replay, dan abuse API.

### Task List

- [ ] Tambahkan rate limit backend:
  - [ ] Login.
  - [ ] Register.
  - [ ] Password reset.
  - [ ] WhatsApp/send report.
  - [ ] Backup/export/import/sync.
  - [ ] Mutasi bulk.
- [ ] Tambahkan account lockout atau progressive delay untuk gagal login berulang.
- [ ] Pertimbangkan migrasi REST JWT ke cookie `HttpOnly; Secure; SameSite=Lax/Strict`.
- [ ] Jika tetap memakai browser storage:
  - [ ] Pendekkan TTL token.
  - [ ] Tambahkan refresh-token rotation jika tersedia.
  - [ ] Pastikan CSP ketat sudah aktif.
- [ ] Tambahkan issuer/audience pada JWT.
- [ ] Tambahkan revocation check atau session version pada database untuk user disabled/password changed.
- [ ] Validasi semua input API dengan schema validator seperti Zod:
  - [ ] Body shape.
  - [ ] Enum role/status.
  - [ ] UUID.
  - [ ] Date range.
  - [ ] Array length.
  - [ ] String length.
- [ ] Bound query mahal:
  - [ ] Limit `days` pada recent records.
  - [ ] Limit bulk IDs.
  - [ ] Limit report/export range.
- [ ] Parameterize interval SQL di `records.ts` tanpa string interpolation.

### Acceptance Criteria

- Brute-force login terbatas dan tercatat.
- Disabled user/token lama tidak bisa terus dipakai.
- Input invalid ditolak dengan 400, bukan masuk ke query/business logic.
- Query dengan range sangat besar ditolak atau dipaginasi.

## Phase 5 - Infrastructure and Dependency Hardening

Target durasi: 2-4 hari
Tujuan: memperkuat deployment surface dan supply-chain.

### Task List

- [ ] Update dependency frontend hasil audit:
  - [ ] `jspdf` ke versi fixed.
  - [ ] `lodash` ke versi fixed.
  - [ ] `uuid` ke versi fixed.
  - [ ] Resolve transitive `minimatch`, `tmp`, `brace-expansion`, `dompurify`, `ws`.
- [ ] Update dependency backend:
  - [ ] `express`
  - [ ] `body-parser`
  - [ ] `qs`
  - [ ] `path-to-regexp`
  - [ ] `uuid`
- [ ] Jalankan:
  - [ ] `npm audit --omit=dev`
  - [ ] `npm --prefix server audit --omit=dev`
  - [ ] `npm run build`
  - [ ] backend build/test jika tersedia.
- [ ] Tambahkan Nginx/security headers:
  - [ ] `Strict-Transport-Security`
  - [ ] `Content-Security-Policy`
  - [ ] `Permissions-Policy`
  - [ ] `Cross-Origin-Opener-Policy`
  - [ ] `Cross-Origin-Resource-Policy`
  - [ ] `X-Content-Type-Options`
  - [ ] `Referrer-Policy`
- [ ] Pastikan TLS/HTTPS wajib di production.
- [ ] Pastikan static deploy tidak membundle secret:
  - [ ] Hapus exposure `GEMINI_API_KEY` dari client bundle.
  - [ ] Panggilan AI harus lewat backend proxy dengan server-side secret.
- [ ] Tambahkan CI security checks:
  - [ ] Secret scanning.
  - [ ] Dependency audit.
  - [ ] `rg` guard untuk `eval`, `new Function`, `dangerouslySetInnerHTML`.
  - [ ] RLS broad-policy detector.

### Acceptance Criteria

- `npm audit --omit=dev` tidak memiliki critical/high yang relevan untuk production.
- Header security aktif di response production.
- Tidak ada secret di bundle frontend.
- CI gagal jika ada secret, `eval`, `new Function`, atau policy permissive baru.

## Phase 6 - Monitoring, Incident Response, and Governance

Target durasi: 3-5 hari
Tujuan: memastikan hardening tetap berjalan setelah deployment.

### Task List

- [ ] Tambahkan security audit trail:
  - [ ] Login success/failure.
  - [ ] Role/access rule change.
  - [ ] Formula/template change.
  - [ ] Report broadcast.
  - [ ] Export/import/backup/restore.
  - [ ] Edge function invocation.
- [ ] Tambahkan alert:
  - [ ] Login failure spike.
  - [ ] Role escalation.
  - [ ] Data delete/export.
  - [ ] Edge function 401/403 spike.
  - [ ] CSP violation reports.
- [ ] Buat incident response checklist:
  - [ ] Credential leak.
  - [ ] XSS/token theft.
  - [ ] Unauthorized data mutation.
  - [ ] Service role exposure.
- [ ] Dokumentasikan role matrix dan permission matrix.
- [ ] Jadwalkan security review berkala sebelum release besar.

### Acceptance Criteria

- Aksi sensitif bisa ditelusuri ke user, waktu, IP/request metadata, dan payload ringkas yang aman.
- Ada alert untuk aktivitas berisiko tinggi.
- Ada prosedur rotasi secret dan revoke session.

## Definition of Done Global

- Semua task phase 0-3 selesai sebelum production hardening dinyatakan aman.
- Tidak ada credential hardcoded di repo.
- Tidak ada `eval` atau `new Function` di source aplikasi.
- Semua endpoint mutasi sensitif memiliki role/permission guard.
- Semua edge function service-role memiliki auth dan authorization.
- RLS production sudah diverifikasi dari database live.
- CSP aktif tanpa `unsafe-eval`.
- Dependency audit tidak memiliki critical/high production finding yang tidak dimitigasi.
- Security regression checks berjalan di CI.

## Suggested Implementation Order

1. Phase 0: containment dan rotasi secret.
2. Phase 1: backend authorization middleware dan guard route.
3. Phase 3: edge function auth dan RLS verification.
4. Phase 2: formula evaluator aman, tooltip escaping, CSP.
5. Phase 4: rate limit, session, validation.
6. Phase 5: dependency update dan infra headers.
7. Phase 6: monitoring, alerting, governance.

## Risiko Residual Setelah Phase 3

Jika phase 0-3 selesai, risiko terbesar yang tersisa biasanya berasal dari supply-chain dependency, konfigurasi deployment, dan bug validasi input spesifik bisnis. Pada titik itu aplikasi bisa masuk security validation/staging, tetapi production release tetap perlu dependency audit bersih, CSP aktif, dan test akses per role.
