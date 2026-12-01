# SYSTEM_MAP.md — CemLab QC

> **Terakhir diperbarui:** 2026-12-02
> Gunakan file ini sebagai "daftar isi" proyek. AI cukup baca file ini untuk mengetahui lokasi kode, alur logika, dan struktur data tanpa harus scan seluruh codebase.

---

## Ubuntu 24.04 dan pengembangan dengan Hermes

Staging mengambil kode dari jalur GitHub `codex/form-qc-self-hosted`. Operator membangun rilis dari SHA yang ditinjau dengan `scripts/supabase-self-hosted/build_access_frontend.mjs`. Helper memilih provider Supabase dan origin browser. Hermes bekerja di clone pengembangan dengan fixture tersendiri. Pada checkpoint `4fe89a2de`, auto-deploy Vercel dimatikan khusus untuk nama branch self-hosted tersebut.

Host Ubuntu baru direncanakan untuk dua restore. Volume A menguji backup Kingston 30 November 2026. Volume B memuat snapshot lengkap terbaru dari donor self-hosted yang meneruskan data itu. Pemeriksaan host baru masih menunggu eksekusi. Uji awal memakai HTTPS melalui tunnel SSH operator. [Skill Form QC untuk Hermes](.agents/skills/form-qc/SKILL.md) · [Runbook Ubuntu, bagian 15](docs/IK-Deploy-Form-QC-Ubuntu.md#15-host-baru-snapshot-kingston-dan-hermes)

## Active Development Handoff

Supabase self-hosted staging 2026-11-29 berjalan di Docker dengan
snapshot Cloud yang telah direkonsiliasi. Login, impor QA, input QC Hourly/Daily,
dan pembacaan laporan diuji dengan fixture. Staging memberlakukan scope plant,
unit, dan sub-unit pada tabel `analysis_records` serta kedua RPC pelaporan.
Penulisan QC juga mengikuti tipe sampel dan grant kategori. Pemberian grant akun
operasional dan UAT browser dengan grant tersebut masih terbuka. Matriks 68 kasus
scope granular dan 151 regresi plant lulus setelah overlay dipasang. HTTPS
loopback lulus dengan CA uji. Login dan logout akun admin snapshot lulus di
loopback. Sebanyak 39 akun hasil restore dibuka untuk UAT. Proxy same-origin di
port loopback 15734 dan domain HTTPS pilot melalui Cloudflare Tunnel memakai
staging dan snapshot yang sama. Cloudflare Access menjaga domain pilot dengan
kebijakan penguji yang sudah ada. Browser yang melewati Access mencapai login
CemLab QC di domain pilot. Proxy rehearsal terpisah tersedia untuk rollback.
[Catatan operasi staging](docs/supabase-self-hosted-operations.md) ·
[Inventaris 22 Edge Functions](docs/form-qc-edge-function-inventory.md).

Power BI sync hotfix 2026-10-27: `sync-powerbi` v50 `VERIFIED` for one production
invocation (HTTP 200, 15,933 rows; dashboard success at 12:31:30 WITA). Replaced
the SDK's quadratic bulk-upsert column collector with a fixed-column PostgREST
request, retaining one atomic upsert. Repository guards remain; the targeted
production artifact was built from downloaded v49 to preserve its existing
auth/CORS configuration (`verify_jwt=false`). Do not deploy the repository entry
blindly over this legacy deployment without checking cron/auth compatibility.
No migration or secret changes. Evidence, tests and rollback:
[`docs/sync-powerbi-cpu-fix.md`](docs/sync-powerbi-cpu-fix.md).

Smart Assistant redesign 2026-10-15: SA-RD-000 planning and RD-001/002 VERIFIED
locally; RD-003–009 `IMPLEMENTED_WITH_GAPS`. RD-004 fixed aggregate SQL was checked
on 10,007 synthetic records in disposable PG16.13. RD-005/007 store and gateway
migrations/rollback were rehearsed only in disposable PostgreSQL; remote remains
`NOT_APPLIED`. RD-006/007 connect the scoped aggregate workflow, provider budget,
context/snapshot store and v2/v3 history/rendering. RD-009 adds
`shared/smartAssistant/diagnosticAnalyticsV1.ts` for event/baseline distributions,
paired Pearson/Spearman, approved-profile UTC lags, bounded rolling windows and
histograms. On 2026-10-15, user authorized a local XRD CL 5 FCaO `%` profile with
eight same-record co-measured phase associations, same-period valid non-event baseline,
and no temporal lag. `server/src/services/smartAssistant/qcReader.ts` now has a fixed
read-only pair reader that requires current scoped catalog aliases and rejects unit
conflicts; domain-approved unknown source units carry explicit provenance. The reader
passed 9/9 diagnostic groups in disposable PostgreSQL 16.13. RD-009 now routes one
approved FCaO/Alite-M1 XRD pair through `analystWorkflowV3.ts` and
`analystV3Adapter.ts`; the existing `AssistantAnswer.tsx` table renders the summary.
This response is deterministic and makes no provider call. End-to-end mocked workflow,
gateway parity, typechecks, full suite and local builds passed. The path is still gated
by the off `SA_ANALYST_V3_ENABLED` flag. R1 rollout remains HOLD. The separate SA-201 reader
still has a `QUERY_TIMEOUT`; named-environment performance, live intent, browser/UAT
and rollout ownership remain open.

User memilih asisten analis QC dengan dua skenario utama: “bagaimana kualitas klinker
kemarin?” dan “cek penyebab FCaO klinker CL 5 >1.5%”. RD-006/007 hanya menyatakan
threshold events, bukan causal drivers. RD-007 local integration is complete; runtime
capability stays off until RD-008 gates pass. RD-009 now also has a user-authorized
local profile and fixed read-only same-record XRD pair reader; current scoped source
match and named-environment performance remain open; local disposable validation passed.
The one-candidate route is wired to the existing chat table, while the other seven
profile candidates are not yet exposed. The mapped XRD phases are composition
associations, not process causes. RD-010/011 have not started.
Spesifikasi: [docs/smart-assistant-redesign-plan.md](docs/smart-assistant-redesign-plan.md),
tracking tetap [smart_assistant_implementation_plan.md](smart_assistant_implementation_plan.md).
SA-QC-QUERY-001 diagnosis/deployment/UAT and release/performance gaps remain open;
live intent/query/provider, browser/UAT, named-environment performance, remote inspection
and deployment were not run this task.

Smart Assistant QC availability correction 2026-10-09 is VERIFIED_LOCAL /
IMPLEMENTED_WITH_GAPS. sourceServices returns per-parameter/bucket counts/reasons
and typed validation/provisional/no-valid-value warnings to the LLM; observation
timeseries applies the same validation policy as statistics. Initial UI mode includes
provisional data with visible labelling; explicit/historical strict selections remain.
Static renderer retains availability/counts even if the model omits those columns.
342 tests/341 PASS/1 SKIP, test/UI/reader types and Edge/frontend builds PASS.
No remote deploy/inspection/provider call or migration; production last-observedv57,
exact screenshot population cause/browser UAT/prior QUERY_TIMEOUT unverified.
Count-only Supabase MCP readback prepared/NOT_RUN; browser blocked by MXC Z launcher.
See docs/smart-assistant-qc-query-fix.json and latest Smart Assistant plan handoff.

SA-503/SA-602 update 2026-10-09: Configv4/runtime ACTIVE_VERIFIED9router/cx/gpt-6-luna. V57 fresh authorizer snapshot source exact/ACTIVE/JWT/types/build/config/audit/flags PASS;14 to5 SQL awaits with fresh5s checks retained. Config3 daily admission failure diagnosed; Manager config4 only daily100000 to200000 changed (authorized250000). Current trial07:10:49Z BACKEND_COMPLETE29131ms/manifest1/three settled turns/charge8817; ledger87104spent/0held/112896available. Browser display confirmation/current-selection UAT/performance pending; tests NOT_RUN/IMPLEMENTED_WITH_GAPS/HOLD. Latest evidence: docs/smart-assistant-authorization-snapshot.json. Earlier approved2GET receipt34 logs/nearbyv55 HTTP408; exact cancellation trigger remains unconfirmed. Fresh profile/hierarchy share one READ ONLY transaction without cache; browser MXC nonexistentZ blocker persists.


Smart Assistant activation update 2026-10-03: production frontend route is deployed
and reaches protected login; this does not prove authenticated chat. Four DB/cursor
secret names are present. Admin-only runtime check returned authorizer/reader/store
PASS and cursorFormat PASS with no QC/provider calls. The corrected Gemini probe was
submitted once under the approved two-call ceiling, but the response was not captured;
both diagnostic flags are false and runtime/model allowlist stay inactive. Local
regression411/410PASS/1SKIP, focused provider/orchestration22/22, strict types/builds
PASS. Gateway artifact's final persisted hash remains unconfirmed.

Smart Assistant routing follow-up 2026-10-03: gateway v21 source-exact deployed,
verify_jwt=true. Edge accepts hosted /smart-assistant prefix plus public URL prefix;
live capabilities GET now503 SOURCE_NOT_ENABLED instead of400 INVALID_QUERY.
Local316PASS/1SKIP, types/build PASS. CORS preserved; runtime activation still pending.

Smart Assistant CORS fix 2026-10-03: live localhost preflight reproduced403 without
ACAO while runtime inactive. Edge CORS bootstrap now independent of runtime setup,
with exact default origins (laphar + localhost/127.0.0.1:5173), explicit override and
invalid-config denial. Local315PASS/1SKIP and test/client/UI types + builds PASS;
corrected gateway subsequently DEPLOYED with explicit user approval as v20,
verify_jwt=true and downloaded source hash exact. Live three allowed origins204,
unknown origin403 PASS. Runtime remains gated; no secrets/migrations/provider calls.

Frontend production update 2026-10-03: user-requested static frontend activation
deployed to Vercel `dpl_GsshVAHSCxtA1QPCemwvoU39MyDe` (Ready), domain
`laphar.qcst.my.id`. `/smart-assistant` now reaches protected login instead of
Not Found. UI typecheck, 15 UI/config tests and production build PASS. Runtime/chat
activation remains gated by a captured Gemini capability receipt and the remaining
runtime gates. See the latest handoff above and docs/smart-assistant-runtime-setup.md
for current connection, flag, and provider-probe evidence.

| Fitur | Guidance aktif | Status |
|---|---|---|
| Evaluasi Mutu Semen | `cement_eval_implementation_plan.md` | PSD combined integration selesai lokal; migration M8 user-reported applied manual; postflight/UAT, target resmi lintas plant, dan UAT masih pending |
| PSD Cement Analysis | `task_psd_implementation.md` | M1–M6 selesai; PSD Data Entry aktif sebagai child Dashboard; standalone Quality Link menghidrasi konteks QA dari `lab_results`; batch Juni/Juli/Agustus berjumlah 181 active row di production; postflight combined dan controlled-unit review pending |
| Smart Assistant | `smart_assistant_implementation_plan.md`, `docs/smart-assistant-redesign-plan.md` | SA-RD-000 planning, SA-RD-001 corpus/baseline, SA-RD-002 contracts/context/snapshot VERIFIED lokal; SA-RD-003–009 `IMPLEMENTED_WITH_GAPS`. RD-009 has deterministic analytics plus a user-authorized local XRD CL 5 FCaO `%` profile: eight same-record phase composition associations, same-period valid non-event baseline, no temporal lag; scoped alias/unit validation is required. Fixed reader exists locally but typecheck, tests and disposable DB/performance validation are `NOT_RUN`; no workflow/UI/runtime integration. RD-004 disposable 10,007-record numerical/EXPLAIN oracle PASS. RD-005/007 migrations/rollback and store binding PASS only in disposable PostgreSQL; SA-201 reader suite previously hit `QUERY_TIMEOUT`. Edge/Express R1 workflow/history/render are locally wired; v3 remains off pending R1 gates. Remote migrations NOT_APPLIED; live intent score null; production v57/config4 historical. Browser/UAT/named-environment performance/release remain open. |

Sesi Codex baru wajib membaca `AGENTS.md`. Untuk pekerjaan Evaluasi Mutu Semen
atau PSD Cement Analysis, baca Current Handoff, Task Board, Open Questions, dan
Decision Log pada guidance aktif sebelum membuka source lain. Pekerjaan PSD yang
menyentuh combined evaluation wajib membaca kedua guidance.
Untuk Smart Assistant, baca metadata, Current Handoff, Task Board dan Decision
Log di guidance; subset permission mengikuti rbac_implementation_plan.md.
User terbaru mengizinkan production runtime/frontend, Agus semua plant dan role
Admin. Dedicated gate Manager/Admin memerlukan active authoritative profile,
permission_version, explicit module grant/scope dan source grants; general Admin
bypass tidak digunakan. Module scope mempunyai precedence bila tersedia; invalid
atau empty deny. QC tetap read-only; configuration/history memakai storage terpisah.

SA102/302/401 foundation production telah diterapkan dan postflight 13/13 PASS;
jangan replay. Tambahan Admin/scope helper 20261003050000 dan runtime isolation
20261003060000 APPLIED_PRODUCTION, final DDL ROLLBACK rehearsal dan runtime postflight9/9 PASS. Runtime
isolation mempertahankan effective public schema privileges setiap existing role,
memutus writer/authorizer dari PUBLIC legacy definer, menyiapkan tiga restricted
NOLOGIN principals dan account-delete lifecycle. Global config tetap ada saat
actor dihapus; historical audit UUID retained, account history/ledger cascade.
Exact packet generator productionRuntimeMigration.mjs terpisah dari original3.
Agus activation committed: active/version2/use+configure/module all plants; permission lama asserted.

SA-401 api.smartAssistant → REST /api/smart-assistant/* atau Edge
/functions/v1/smart-assistant/* → buffered dispatcher → canonical fresh authorizer,
restricted QC reader, writer store. server/.../edgeBootstrap.ts menyediakan tiga
pg pools dari validated SA_* DSNs, fixed project Supabase Auth verifier, fixed
OpenAI/Gemini HTTP transport dan source-hashed bundled artifact buildEdge.mjs.
Startup inactive tanpa exact valid configuration. Tidak memakai platform owner DB,
service-role atau cron sebagai runtime fallback. TLS diverifikasi, no retry/redirect.
Reader/evidence private manifest+dataset digests+HMAC cursor dan final reauth,
reserve→fresh auth→persist dispatch→provider→settle serta account admission ledger
tetap wajib. Abnormality source default disabled.

SA-RD-007 adds a gated v3 path inside that shared dispatcher. The UI negotiates
v2/v3 and decodes mixed history; v3 chat resolves against the fresh scoped catalog,
uses the fixed aggregate adapter, binds analysis-context CAS and private snapshot,
reserves/settles provider budget, and commits the response through the fenced v3
store command. Edge and Express run the same workflow. V3 returns aggregate results
without raw per-record evidence. `SA_ANALYST_V3_ENABLED` is unset/off by default and
must remain off until SA-RD-008 acceptance; migration 20261014160000 was rehearsed
and rolled back only in a temporary PostgreSQL 16.13 database. SA-201 row-cap
performance remains open because the disposable reader query hit `QUERY_TIMEOUT`.

SA-RD-008 local acceptance packet is recorded in `docs/smart-assistant-r1-acceptance.md`.
The current SA-601 replay passes 30 questions across two mocked provider adapters,
dataset parity 30/30 and security negatives 44/44; live intent score remains null.
The seven v3-specific Manager/browser UAT cases are prepared but `NOT_RUN`. Named
database performance, authenticated UI acceptance and rollout review remain open;
release is `HOLD` and `SA_ANALYST_V3_ENABLED` remains unset/off.

smart-assistant-probe is a separate administrator-only diagnostic with no DB/QC access and a server-selected fixed synthetic model. The local implementation validates the final presentation shape and exact synthetic marker while accepting equivalent literal-segment boundaries; failures return an allowlisted cause and a transient redacted assistant-content preview capped at 512 characters. It does not persist raw provider bodies. The hardened probe deployment was used in a successful bounded receipt: one Dashboard POST, two 9router calls, tool calling and structured output true, QC read false. Temporary JWT verification disable was restored (`verify_jwt=true`); provider-smoke and runtime-check flags are false. The one passing `9router` model receipt is enrolled. Runtime was restored false after the production config UI denied the current session for missing verified permission/scope; no configuration save, provider call or QC read occurred. The user reports completing key rotation, but replacement identity and consumer status have not been independently verified. Chat remains inactive pending an authorized production config save and remaining release gates.

SA-501 /smart-assistant dan SA-502 /smart-assistant/config memakai memory-only
controllers. Role/status/grant/scope/session changes abort dan wipe data; renderer
text/table/chart/PNG/evidence menjaga null vs zero/provenance. Config global version
conflict dan provider probe saved version, no browser secrets/persistence.
Local authenticated frontend Agus normal dashboard dan assistant route/menu accessible;
service inactive hingga validated credentials/provider receipt. Live chat acceptance belum tersedia.

Latest full local 411 tests/410 PASS/1 Windows symlink SKIP, strict types/frontend build,
native Deno actual emitted inactive artifact import PASS. Disposable gateway63+
store43/six QC checksum, native Express13 historical PASS; actual Docker BLOCKED.
SA-601 synthetic replay30×2/parity30/30/negative44 tidak menjadi live intent score,
yang tetap null. Negative Admin case sekarang berarti Admin tanpa module grant.
Current CI, live Auth/Edge DB/performance dan 12 UAT NOT_RUN. Offline preparation
source hashes/integrity PASS tetap HOLD/remote readiness false, bukan deployment
authorization. Referensi docs/smart-assistant-{release,runtime-setup,evaluation,
development}.md dan production-evidence.json mencatat actual receipt terpisah.

---

## 1. Project Summary

| Item | Detail |
|---|---|
| **Nama** | CemLab QC (`cemlab-qc`) |
| **Tujuan** | Sistem QC laboratorium semen — input data analisis (hourly/daily), tracking trend, laporan kualitas, sampel kontrol, dan integrasi WhatsApp/Google Sheets/PowerBI |
| **Arsitektur** | Monorepo: React SPA (frontend) + Express API (backend) + Supabase Edge Functions |
| **Frontend** | React 19 + Vite 6 + TypeScript, TanStack Router/Query/Table, Zustand, ECharts, TailwindCSS 3, Framer Motion |
| **Backend** | Express.js + node-postgres (`pg`), JWT auth (bcryptjs + jsonwebtoken) |
| **Database** | PostgreSQL (Supabase hosted atau self-hosted VPS) |
| **Edge Functions** | Supabase Edge Functions (Deno) — 18 existing + 1 smart-assistant local inactive wrapper |
| **Pola Arsitektur** | Provider Pattern (API switchable Supabase ↔ REST), Repository Pattern (service layer), Granular RBAC |

---

## 2. Core Logic Flow (Function-Level)

### 2.1 Alur Utama: Input Data → Laporan

Pada checkpoint self-hosted, UI `DataQA` meminta `/api/import-labhar` dalam mode REST. Handler Express untuk path tersebut belum terdaftar di checkpoint ini. Pada mode Supabase, adapter aplikasi meneruskan sesi pengguna ke Edge Function `import-labhar`. Fungsi memeriksa role, lalu melakukan upsert ke `public.lab_results` dengan kunci `(date, unit, parameter_uji)`.

```
index.tsx (ReactDOM.createRoot)
  → App.tsx (QueryClientProvider > ThemeProvider > ToastProvider > AuthGuard > RouterProvider)
    → router.tsx (TanStack Router — route definitions + permission guards)
      → AppLayout.tsx (sidebar + breadcrumb + <Outlet />)
        → pages/* (Dashboard, Report, Configuration, DataQA, OfflineData, SampelKontrolPage)
          → components/* (UI views + modals)
            → services/apiProvider.ts
              ├─ supabase → services/providers/supabase/index.ts
              │    → Supabase Auth / PostgREST (tabel, RPC) / Edge Functions
              └─ rest → services/providers/rest/index.ts → HTTP /api
                   → server/src/index.ts → server/src/routes/*
                   → server/src/config/database.ts → PostgreSQL
```

### 2.2 Alur Auth

```
Login.tsx [handleAuth]
  → api.auth.signIn(email, password)
    → REST: POST /api/auth/login (server/src/routes/auth.ts)
      → bcrypt.compare → generateToken (JWT)
    → Supabase: supabase.auth.signInWithPassword
  → authStore.setSession(session)
  → api.auth.getUserProfile(userId)
  → App.AuthGuard memverifikasi sesi dan memuat ulang profil database
    untuk session.user.id sebelum route privat dirender
  → authStore.setUserProfile(profile)
  → [role operator | analyst]
      → ShiftSetupModal.tsx → api.auth.getShiftSetupOptions()
        (Mencari jadwal regu hari ini dari shift_crew_schedule untuk pre-fill shift & anggota)
      → api.auth.createShiftSession({ shift_id, selection_mode, analyst_1_user_id, analyst_2_user_id, other_team_member })
      → authStore.setShiftSession(shiftSession)
  → [role admin | manager | guest]
      → langsung navigate ke dashboard
  → Guard desktop/mobile memeriksa kecocokan identitas sesi dan profil
      → AppLayout + useShiftAutoLogout → ShiftExpiryModal ketika shift berakhir
  → router beforeLoad guards → PermissionService.canView(feature)

Login.tsx [handleForgotPassword] — Lupa Password
  → api.auth.resetPassword(email)
    → supabase.auth.resetPasswordForEmail(email, { redirectTo })
  → User receives email → clicks link → redirected to /login?type=recovery
  → App.AuthGuard onAuthStateChange(PASSWORD_RECOVERY) → redirect to /login?type=recovery
  → Login.tsx [mode='reset'] → handleResetPassword()
    → api.auth.updatePassword(newPassword)
      → supabase.auth.updateUser({ password })
    → signOut → redirect to signin

Sidebar.tsx [ChangePasswordModal] — Ganti Password dari Profile
  → api.auth.updatePassword(newPassword)
    → supabase.auth.updateUser({ password })
```

Pada browser yang menyediakan Web Locks, `services/supabaseClient.ts` memakai `services/supabaseAuthLock.ts` untuk menjaga penguncian sesi antartab. Refresh otomatis melewati siklus saat lock sedang dipakai. [Tes regresi Web Locks](tests/auth/supabaseAuthLock.test.ts)

### 2.3 Alur Input Data Analisis

```
InputData.tsx → AnalysisModal.tsx (formulaEngine.calculateValues untuk nilai turunan, handleSave → executeSave → onSave)
  → InputData.handleSaveRecord → api.records.save
    ├─ Supabase → services/api/records.ts (recordService.save) → analysis_records
    └─ REST → POST /api/records → server/src/routes/records.ts → analysis_records
Report.tsx → api.records.getAggregatedReport → RPC get_aggregated_report (Supabase)
```

### 2.4 Alur Laporan (Reports)

```
Report.tsx (tab container)
  ├─ ReportView.tsx → SpreadsheetView.tsx ← Tabular report (Glide Data Grid)
  ├─ MoistureReportTab.tsx → api.moisture.getMoistureData()
  ├─ CementQualityReportTab.tsx → api.records.getAggregatedReport()
  ├─ QAFClinkerReportTab.tsx → api.qafClinker.getReport()
  ├─ QISIDashboard.tsx ← QISI quality index dashboard
  ├─ QAFReportTab.tsx → api.qafReport.getReport() / recalculateMonths()
  ├─ HistogramReportTab.tsx → api.records.getRawByDateRange()
  ├─ LabComparisonReportTab.tsx → api.labComparison (api/labComparison.ts)
  └─ ExecutiveSummaryReportTab.tsx → api.executiveReport.getConfig/getNotes()
```

### 2.5 Alur Sampel Kontrol

```
SampelKontrolPage.tsx (tab: Config | Input | Chart | Report)
  → components/SampelKontrol/* (ControlSampleTypeConfig, DailyEntryForm, ControlChart, MonthlyReport)
    → api.controlSample.types/parameters/trueValues/records/config/stats
      → REST: /api/control-samples/* (server/src/routes/domains.ts)
```

### 2.6 Alur WhatsApp Hourly Report

```
HourlyReportConfig.tsx [sendToWhatsApp]
  → api.reports.sendToWhatsApp({ templateId, targetHour, reportText })
    → REST: POST /api/reports/whatsapp/send (server/src/routes/reports.ts)
      → Edge Function: send-hourly-report (supabase/functions/send-hourly-report/)
        → WuzAPI webhook → WhatsApp
```

### 2.7 Alur Evaluasi Mutu Semen

```
/dashboard/analysis/cement-evaluation
  → permission analysis.cement_evaluation (default off untuk non-admin)
  → pages/CementEvaluationPage.tsx
    → selector Plant → Produk finished cement
    → CementTargetConfigDialog multi-plant (admin/manager; no cross-plant copy)
    → api.cementEvaluation (contract provider-neutral)
      ├─ REST: server/src/routes/cementEvaluation.ts
      │   → server/src/services/cementEvaluation.ts
      │   → server/src/services/cementEvaluationEngine.ts
    └─ Supabase: services/api/cementEvaluation.ts
          → verify session user + can_access_cement_evaluation_sample
          → RLS denial dan missing active profile menjadi error terpisah
          → services/domain/cementEvaluation/*
          → save_cement_evaluation_targets RPC (target write transactional)
            → cement_evaluation_targets; direct authenticated DML dicabut
    → sources: analysis_records.values + production_values, lab_results
      → Supabase staging: RLS QC mengikuti irisan plant, unit, dan sub-unit profil
    → config: cement_evaluation_profiles + parameter_map + targets
      → profile/mapping lintas plant diturunkan oleh migration dari
        sample hierarchy + cement_report_conf.feeder_config + parameters
      → feeder_config.paramCodes authoritative; metadata parameters optional
      → empty feeder_config valid (CM2/CM3 SPK → 0 feeder map)
      → Tonasa 4: CL 4 XRD (D), candidate D/D-1/D-2
      → Tonasa 2/3: tanpa XRD terdaftar, method NONE, state NOT_APPLICABLE
      → cement_evaluation_targets scoped by cement_sample_id
      → plant diturunkan dari sample hierarchy; tidak ada cross-plant copy
    → output on-demand: production_date × cement_sample_id
       (outcome, QC, QA, feeder, XRD candidates, data quality, insight evidence)
```

### 2.8 Alur PSD Cement Analysis — Standalone M1–M4 + M6 Selesai

```text
Workbook PSD A1:BQ34 atau flat instrument export 62 kolom
  → [implemented local] auto-detect legacy vs flat CSV/TSV/XLSX
  → [production verified] /dashboard/input/psd → PSD Data Entry
    → Glide grid → paste Excel / muat file → snapshot CSV review
    → natural Sample Name → fail-closed canonical product routing
  → [implemented local] parser signature + row gate Sample Name nonblank
  → [implemented local] context C:I nullable/warning; PSD J:BQ required numeric
  → [implemented local] correction/data-quality + file/record SHA-256
  → [implemented local] dry-run review INSERT/SKIP/REJECT/CONFLICT
    → REJECT action Perbaiki → audited row overlay → parse/local dry-run ulang
      → remote dry-run hanya bila local review tidak blocked
  → [production verified] mapping Plant + natural sample name
    → sample_definitions.id (exactly one active cement/semen sample)
  → [production applied] transactional direct Supabase RPC
    → psd_cement_import_batches + psd_cements_analysis
      → [implemented local] ApiProvider.psdCementAnalysis
        ├─ REST: server/src/routes/psdCementAnalysis.ts
        │   → server/src/services/psdCementAnalysis.ts
        │   → scoped report/dry-run/transactional commit
        └─ Supabase: services/api/psdCementAnalysis.ts
            → scoped RLS report/dry-run/commit_psd_cement_import RPC
            → report hydration dari lab_results dengan exact key sample_date + cementSampleName
      → [implemented local + authenticated production-data smoke] /dashboard/analysis/psd-analysis
        → permission analysis.psd_analysis default-off + lazy route/navigation
        → filter/query/pagination + grouped table + canonical column picker
        → presets + provenance/distribution detail + filter-wide Excel export
        → loading/empty/partial/access/config/freshness states + accessibility
        → admin/manager upload → local parse → remote dry-run/review → RPC commit
      → [implemented local] /dashboard/analysis/cement-evaluation
        → active PSD rows pada production_date × cement_sample_id
        → effective-dated mapping + daily MEAN/count + response catalog
        → optional PSD group/picker/preset/detail/provenance/export
        → missing/unit-pending PSD tidak mengubah outcome atau completeness
```

Status dan guardrail:

- sumber baseline: `06. Hasil Uji PSD Sample SEMEN (JUNI 2026).xlsx`;
- referensi flat: `Hasil data analisa PSD Agustus 2026.xlsx`, satu sheet,
  62 kolom, 8 row; local parse menghasilkan 8/8 insert-ready dan 0 reject;
- 12 candidate product sheets, 9 non-empty, 103 measurement rows;
- `Sheet1`, empty placeholder rows, dan kolom setelah `BQ` tidak diimpor;
- dua tanggal typo dan double slash mempunyai correction/normalization audit;
  `PCC SM`→`SPK` diterima, sedangkan OPC FM2/FM3 belum mempunyai sample live;
- types, 67-entry parameter catalog, parser, validation, hash, dan dry-run
  manifest sudah ada;
- migration production mendefinisikan import batch, typed analysis rows, active-version
  lineage, RLS, audit, direct-DML revocation, dan transactional commit RPC;
  bootstrap REST sudah sinkron;
- empat endpoint REST, direct Supabase adapter, normalized JSON review boundary,
  transaction REST, 67-parameter catalog, pagination/filter guard, dan parity
  tests sudah ada;
- M4/M6 UI lokal mencakup permission/route/navigation/breadcrumb, filter/report,
  presets/picker, provenance/distribution detail, export, visual/a11y states,
  serta admin/manager upload/dry-run/review/commit;
- Dashboard mempunyai child route **PSD Data Entry** berbasis Glide Data Grid
  untuk paste Excel dan load CSV/TSV/flat XLSX; adapter mengisi context C:I
  sebagai null/warning dan menurunkan range 3–30 tanpa melewati
  dry-run/commit guardrail;
- production schema dan tiga batch Juni/Juli/Agustus berisi 181 active row;
  dry-run ulang batch Agustus menghasilkan 0 insert/8 skip;
- follow-up workbook Juli sudah ada di production dengan 70 row. Row
  `FM2(PCC) SM!6` memakai source day 3/sample date 2026-07-03 dan menyimpan
  normalisasi manual `02/07→03/07` sebagai warning provenance;
- action **Perbaiki** dapat mengedit identity/67 parameter pada row REJECT,
  mempertahankan workbook/raw name/file hash, mencatat correction warning, dan
  menjalankan ulang local/remote dry-run; actual workbook lulus 70/70 dengan
  overlay verifikasi source day `3→2`;
- acuan lengkap: `task_psd_implementation.md`.
- M5 combined integration selesai lokal; migration
  `20260804100000_integrate_psd_cement_evaluation.sql` dilaporkan user sudah
  diterapkan manual di Supabase, tetapi postflight remote belum dijalankan sesi
  ini.

---

### 2.9 Smart Assistant — SA-401 Gateway + SA-501/502 UI + SA-601 Evaluation

```text
/smart-assistant → SmartAssistantPage (exact Manager/profile/session key)
  → SmartAssistantWorkspace / memory-only uiController (abort/fenced same-ID retry)
  → AssistantAnswer (validated dataset → safe text/table/ECharts/PNG)
  → AssistantEvidence (accessible paginated modal, current source checks)
/smart-assistant/config → SmartAssistantConfigPage (exact Manager + use/configure)
  → SmartAssistantConfigWorkspace / memory-only configController
  → versioned global config / allowlisted models / saved-version idempotent probe
ApiProvider.smartAssistant (REST / Supabase)
  → shared/smartAssistant/httpClient.ts (fresh bearer, abort, no assistant cache/retry)
  → Express raw route / Edge Request handler (default inactive)
  → gateway.ts / gatewayServices.ts (fixed ops, buffered JSON, final reauth)
    → verified mode-specific identity → authorizer READ ONLY current actor helpers
    → config/history/claim/admission store → isolated writer commands/RLS
    → sourceServices.ts → qcReader READ ONLY → deterministic QC analytics
      → private source_manifests (filters/time/source + public dataset/evidence digest)
      → private run_snapshots (run/context/dependency/dataset digest + as-of time; no QC population)
    → conversation analysis_context (bounded v3 context + epoch/revision; reset fenced)
      → current replay/evidence/delivery reload + integrity + owner/scope/expiry check
    → injected OpenAI/Gemini transport (fixture only) → presentation blocks
```

SA-401 migration menambah NOLOGIN authorizer dan private manifests; hanya disposable
applied/rollback. Node build memaketkan shared core dalam `server/dist/shared/`,
server code dalam `server/dist/server/src/`, dengan preserved `dist/index.js` shim.
`server/Dockerfile` sekarang membutuhkan repository root sebagai build context;
container build belum terverifikasi. SA-501 UI/PNG renderer teruji synthetic browser
fixture; 20-row discovery cursor pada QC reader memakai grants existing dan final
resource reauth. No migration baru; UI memanggil actual provider contract dengan
default inactive state. Fixture entry `tests/smartAssistant/fixtures/sa501.html`
tidak masuk bundle produksi atau mengganti auth/API aplikasi. Panduan Manager:
`docs/smart-assistant.md`; local QA/typecheck: `tsconfig.smart-assistant-ui.json`.
SA-502 fixture `tests/smartAssistant/fixtures/sa502.html` memakai actual config
workspace lewat synthetic HTTP/core API, tidak masuk bundle produksi. 7 config
tests/full 270 PASS; configured models berbeda dari credential readiness. Global
save tidak retry otomatis; probe memakai same ID dan mengecek versi sebelum/sesudah.
Schema/backend tidak berubah pada SA-502; live verification tetap pending.

SA-601 `tests/smartAssistant/evaluationCorpus.ts`/`evaluationHarness.ts`/
`evaluation.test.ts` menjalankan 30×2 native adapter replays, independent golden
math dan authorization/mutation/injection/source/evidence matrix (109 tests).
`scripts/smartAssistant/evaluate.ts` → `.tmp/sa601-evaluation-report.json` dengan
SHA-256 input sources, per-case results dan explicit NOT_RUN live intent/performance.
Gateway disposable harness membandingkan OpenAI REST dengan Gemini REST+Edge,
same-ID retry tanpa dispatch tambahan dan checksum enam QC tables; 63 checks.
Actual LLM/project Auth masih mocked. Full suite 379/379; scoped typechecks/builds,
Node/Deno/isolated core container, Edge mocks dan responsive browser fixture PASS.
Tidak menambah route/service/schema/runtime permission atau mengaktifkan gateway.
Panduan: `docs/smart-assistant-evaluation.md`; next SA-602 named staging/live/UAT.

SA-602 offline preparation: `scripts/smartAssistant/prepareRelease.ts`/
`releaseContracts.ts` → `.tmp/sa602-release-readiness.json` (bounded SHA-256 sources,
validated replay digest, NOT_RUN remote gates, HOLD/false readiness, null owner/env).
`scripts/smartAssistant/sa602_preflight.sql` hanya store/authorizer metadata READ ONLY;
disposable harness menjalankannya sebelum schema dan setelah SA-401 fixture migration.
`tests/smartAssistant/releaseReadiness.test.ts` menolak stale/duplicate/forged-count/
synthetic-live claims dan memeriksa template UAT belum dijalankan; 8 tests/full 387 PASS.
Panduan/12-scenario template: `docs/smart-assistant-release.md`/
`smart-assistant-uat-template.json`. Runtime/UI/schema/permissions tidak berubah;
remote apply/deploy/enable memerlukan exact environment/review/rollback authorization.

## 3. Clean Tree

```
form_qc/
├── smart_assistant_implementation_plan.md # SSOT SA-101/102/201/301/302/401; default disabled
├── shared/smartAssistant/gateway.ts # SA-401 portable dispatcher/session/API/client/identity/source/time; local fixtures
├── server/src/routes/smartAssistant.ts # Inactive-by-default HTTP boundary mounted before legacy parsers
├── server/src/services/smartAssistant/gatewayRuntime.ts # Injected authorizer/reader/writer pools + providers/private manifest composition
├── supabase/functions/smart-assistant/ # Inactive Edge wrapper + verified project Auth adapter
├── shared/smartAssistant/          # Portable v2/v3 contracts/analytics/orchestration + SA-302/RD-005 store/context facade; v3 not runtime-enabled
├── server/src/services/smartAssistant/qcReader.ts # SA-201 fixed catalog/observations, snapshot evidence + recorded events; PASS disposable, inactive
├── server/src/services/smartAssistant/storeTransport.ts # SA-302/RD-005 fixed commands, isolated writer pool, default inactive
├── supabase/migrations/20261012120000_sa005_snapshot_context_store.sql # Local/disposable RD-005 context/snapshot schema + v3 finish binding; remote NOT_APPLIED
├── server/scripts/smartAssistant/testSnapshotContextDisposable.ts # RD-005 owner/context CAS/snapshot digest/revoke/expiry acceptance
├── supabase/rollback/20261012120000_sa005_snapshot_context_store.sql # Guarded rollback; refuses active context or snapshot state
├── server/scripts/smartAssistant/testStoreDisposable.ts # SA-302 two-instance claims/config/budget, scope/lease/history/write-denial/retention acceptance
├── server/scripts/smartAssistant/testQcReaderDisposable.ts # SA-201 loopback-only SQL/RLS/row-cap/timeout acceptance runner
├── server/scripts/smartAssistant/testEvidenceReaderDisposable.ts # Owner/cursor/snapshot/revoke, event RLS/dedup/no-write/cap/timeout runner
├── server/tsconfig.smart-assistant-tests.json # Strict reader/Node acceptance runner check; dedicated npm/CI gate
├── tests/smartAssistant/sql/       # SA-102/201/302 fixtures, role/RLS/cap/lease/history cleanup and rollback assertions
├── scripts/smartAssistant/         # Isolated Node/Deno/container, SA-102/201/302 disposable PostgreSQL, Preview build guard
├── supabase/migrations/20261002120000_sa102_smart_assistant_database_foundation.sql # Local-only SA-102 schema
├── docs/smart-assistant-development.md # Development branch/runtime commands dan gap
├── task_psd_implementation.md      # SSOT PSD upload/report/cement-evaluation integration
├── tsconfig.psd-analysis.json      # Typecheck terisolasi fondasi PSD
├── index.html                    # HTML shell
├── index.tsx                     # React entrypoint
├── index.css                     # Global styles
├── App.tsx                       # Root component (providers + auth guard)
├── router.tsx                    # Semua route definitions + permission guards
├── constants.ts                  # Formula Bogue, mock data, Supabase config
├── package.json                  # Frontend dependencies
├── vite.config.ts                # Vite build config
├── tailwind.config.js            # TailwindCSS config
├── tsconfig.json                 # TypeScript config
│
├── pages/
│   ├── LandingPage.tsx           # Public landing
│   ├── Login.tsx                 # Auth login
│   ├── Legal.tsx                 # Privacy & Terms
│   ├── Dashboard.tsx             # Dashboard shell (header + plant selector + Outlet)
│   ├── Report.tsx                # Report tab container
│   ├── Configuration.tsx         # Admin/manager config panel
│   ├── DataQA.tsx                # Data QA / validation page
│   ├── OfflineData.tsx           # Offline data entry
│   ├── SampelKontrolPage.tsx     # Control sample management
│   └── mobile/
│       ├── MobileDashboard.tsx
│       ├── MobileLogin.tsx
│       ├── MobileDataEntry.tsx
│       ├── MobileAnalysisForm.tsx
│       ├── MobileReportView.tsx
│       ├── MobileLayout.tsx
│       └── mobile.css
│
├── components/
│   ├── auth/
│   │   └── ShiftSetupModal.tsx   # Modal setup shift + tim untuk login operator/analis
│   ├── layout/
│   │   ├── AppLayout.tsx         # Main layout (sidebar + content + shift setup guard)
│   │   └── Breadcrumb.tsx
│   ├── sidebar/
│   │   ├── SidebarNavItem.tsx
│   │   ├── SidebarNavSection.tsx
│   │   ├── SidebarPlantTree.tsx
│   │   └── ChangePasswordModal.tsx  # Modal ganti password dari sidebar profile
│   ├── Sidebar.tsx               # Navigasi sidebar (with change password action)
│   ├── ThemeProvider.tsx          # Dark/light theme context
│   ├── Toast.tsx                  # Toast notification system
│   │
│   ├── ui/                       # Design system primitives
│   │   ├── Badge, Button, Card, Chart, CommandPalette
│   │   ├── DataTable, EmptyState, Input, Modal
│   │   ├── MultiSelect, SearchableSelect, Select
│   │   ├── Skeleton, Tabs, Tooltip
│   │   └── index.ts              # Barrel export
│   │
│   ├── dashboard/                # Dashboard child views
│   │   ├── MainDashboard.tsx     # Overview cards + KPI
│   │   ├── InputData.tsx         # Sample slot grid (hourly/daily)
│   │   ├── DataEntryView.tsx     # Data entry form view
│   │   ├── Analysis.tsx          # Analysis tab switcher
│   │   ├── TrendsView.tsx        # Trend charts (84KB)
│   │   ├── SpreadsheetView.tsx   # Glide Data Grid tabular view (52KB)
│   │   ├── ReportView.tsx        # Legacy report view
│   │   ├── SampleBrowserView.tsx # Advanced sample browser + filter
│   │   ├── AbnormalityView.tsx   # Abnormality tracking
│   │   └── SampelKontrolView.tsx # Control sample in-dashboard view
│   │
│   ├── reports/                  # Report tab components
│   │   ├── QAFReportTab.tsx      # QAF report utama (62KB)
│   │   ├── CementQualityReportTab.tsx
│   │   ├── MoistureReportTab.tsx
│   │   ├── QAFClinkerReportTab.tsx
│   │   ├── QISIDashboard.tsx
│   │   ├── HistogramReportTab.tsx
│   │   ├── LabComparisonReportTab.tsx
│   │   ├── ExecutiveSummaryReportTab.tsx
│   │   ├── ControlSampleValidation.tsx
│   │   ├── CementReportConfigModal.tsx
│   │   ├── StartStopTable.tsx
│   │   ├── MoistureBlock.tsx
│   │   ├── QAFClinkerBlock.tsx
│   │   └── AbnormalityDataTable.tsx
│   │
│   ├── configuration/            # Admin config modals/panels
│   │   ├── Organization.tsx
│   │   ├── StructureAndSamples.tsx (54KB)
│   │   ├── Parameters.tsx
│   │   ├── Parameter_Library.tsx
│   │   ├── HourlyReportConfig.tsx (73KB)
│   │   ├── MoistureConfig.tsx
│   │   ├── QualityTargetsConfig.tsx
│   │   ├── CorrectionFactorConfig.tsx  # Parameter correction factor config (toggle, if-condition, preview)
│   │   ├── SiloAndDustConfig.tsx
│   │   ├── WhatsAppRecipientsConfig.tsx
│   │   ├── UserManagement.tsx (48KB)
│   │   ├── BackupRestore.tsx (47KB)
│   │   ├── System.tsx
│   │   ├── ValidationQueue.tsx
│   │   ├── PermissionConfigModal.tsx
│   │   ├── SpiderConfigModal.tsx
│   │   ├── ExecutiveReportConfigModal.tsx
│   │   ├── AbnormalityManagementModal.tsx
│   │   └── redesign/
│   │       ├── ConfigDetail.tsx
│   │       ├── ConfigHeader.tsx
│   │       ├── ConfigNavigation.tsx
│   │       ├── ConfigStats.tsx
│   │       └── ConfigTree.tsx
│   │
│   ├── executive/
│   │   └── ExecutiveSection.tsx   # Executive summary section (55KB)
│   │
│   ├── SampelKontrol/            # Control sample module
│   │   ├── Configuration/ (ControlSampleTypeConfig, ParameterConfig, TrueValueConfig, ChartConfig)
│   │   ├── InputData/ (DailyEntryForm, EntryHistory)
│   │   ├── Reports/ (MonthlyReport, StatisticsTable)
│   │   ├── Visualization/ (ControlChart, ParameterSelector)
│   │   └── index.ts
│   │
│   ├── AnalysisModal.tsx          # Modal input data analisis (61KB)
│   ├── HourlyReportModal.tsx      # Preview hourly report → WhatsApp
│   ├── ShiftReportModal.tsx       # Shift report modal
│   ├── SampleSlotCard.tsx         # Card per sample slot di dashboard
│   ├── TrendChart.tsx             # Single trend chart component
│   ├── ComparisonTrendChart.tsx   # Multi-series trend chart
│   ├── HistogramChart.tsx         # Histogram chart
│   ├── BoxPlotChart.tsx           # Box plot chart
│   ├── AbnormalityPareto.tsx      # Pareto chart for abnormality
│   └── AbnormalitySpiderChart.tsx # Spider/radar chart
│
├── services/
│   ├── apiProvider.ts             # Factory: memilih REST atau Supabase provider
│   ├── api.ts                     # Re-export backward compat
│   ├── supabaseClient.ts          # Supabase JS client init
│   ├── permissions.ts             # PermissionService class (Granular RBAC)
│   ├── formulaEngine.ts           # calculateValues() — formula Bogue/Moduli
│   ├── navigationUtils.ts         # Helper navigasi sidebar/route
│   ├── timeUtils.ts               # Utilitas waktu (changeover, shift calc)
│   ├── archiveClient.ts           # Client untuk archive/backup edge functions
│   ├── backupClient.ts            # Client untuk backup operations
│   ├── api/                       # Service layer per domain (Repository Pattern)
│   │   ├── index.ts               # Barrel export + unified `api` object
│   │   ├── auth.ts, users.ts, organization.ts
│   │   ├── samples.ts, records.ts, templates.ts
│   │   ├── system.ts, validation.ts
│   │   ├── hourlyReport.ts, moisture.ts, qualityTargets.ts
│   │   ├── qafClinker.ts, qafReport.ts
│   │   ├── cementReportConfig.ts, labComparison.ts
│   │   ├── executiveReport.ts, sampleBrowser.ts
│   │   └── abnormality.ts
│   └── providers/
│       ├── types.ts               # ApiProvider interface (404 baris) — kontrak semua provider
│       ├── rest/
│       │   ├── httpClient.ts      # Axios-like HTTP client + token management
│       │   └── index.ts           # REST provider implementation (25KB)
│       └── supabase/
│           └── index.ts           # Supabase provider implementation
│
├── stores/
│   ├── appStore.ts                # Zustand: sidebar state, plant/subUnit selection
│   └── authStore.ts               # Zustand: session, userProfile, shiftSession, requiresShiftSetup, loading
│
├── hooks/
│   ├── index.ts                   # Barrel export
│   ├── useQueryMetadata.ts        # Combined metadata fetch (plants+units+subUnits+samples+params)
│   ├── useQueryPlants.ts          # TanStack Query: plants
│   ├── useQueryUnits.ts           # TanStack Query: units
│   ├── useQuerySubUnits.ts        # TanStack Query: sub-units
│   ├── useQuerySamples.ts         # TanStack Query: samples
│   ├── useQueryParameters.ts      # TanStack Query: parameters
│   ├── useQueryRecords.ts         # TanStack Query: records
│   ├── useQueryShifts.ts          # TanStack Query: shifts
│   └── useQuerySettings.ts        # TanStack Query: settings
│
├── types/
│   ├── index.ts                   # Barrel: organization, sampling, analysis, users, system, reports, moisture, controlSample, abnormality, qafReport, shiftSession
│   ├── organization.ts            # Plant, Unit, SubUnit, Shift, Operator, etc.
│   ├── sampling.ts                # SampleDefinition, AnalysisParameter, ParameterTemplate
│   ├── analysis.ts                # AnalysisRecord, ValidationStatus
│   ├── users.ts                   # UserProfile, UserRole, AccessRules, PermissionLevel, FeaturePermissions, ReportPermissions, etc.
│   ├── shiftSession.ts            # ShiftSetupOptions, ShiftSession, ShiftSessionInput
│   ├── system.ts                  # AppSetting, TimeSettings, GoogleSettings, ArchivingLog, ExportLog
│   ├── reports.ts                 # HourlyReportTemplate, HourlyReportItem
│   ├── moisture.ts                # MoistureBlockConfig, MoistureBlockMaterial, MoistureBlockData
│   ├── controlSample.ts           # ControlSampleType/Parameter/TrueValue/Record/Config/Statistics
│   ├── abnormality.ts             # Abnormality types
│   └── qafReport.ts               # QAF report types
│
├── config/
│   └── navigationConfig.ts        # Sidebar navigation menu structure
│
├── utils/
│   └── i18n.ts                    # Internasionalisasi (ID/EN)
│
├── lib/
│   ├── cn.ts                      # clsx + tailwind-merge helper
│   └── formatters.ts              # Number/date formatters
│
├── server/                        # ── BACKEND (Express API) ──
│   ├── package.json               # Dependencies: express, pg, bcryptjs, jsonwebtoken
│   ├── tsconfig.json
│   ├── Dockerfile
│   ├── .env.example               # DATABASE_URL, JWT_SECRET, WUZAPI_URL, POWERBI_PUSH_URL
│   └── src/
│       ├── index.ts               # Express server entrypoint (port 3001)
│       ├── config/
│       │   └── database.ts        # pg Pool + query helpers (query, queryOne, queryAll, insertReturning)
│       ├── middleware/
│       │   ├── auth.ts            # JWT verify, generateToken, requireAuth, optionalAuth
│       │   └── errorHandler.ts    # Global error handler
│       ├── routes/
│       │   ├── auth.ts            # POST login, register, GET profile
│       │   ├── organization.ts    # CRUD plants, units, sub-units, shifts, operators, categories, product_types
│       │   ├── samples.ts         # CRUD samples, parameters, templates
│       │   ├── records.ts         # CRUD analysis records + aggregation
│       │   ├── users.ts           # User management + role update
│       │   ├── system.ts          # Settings, backup, archiving, Google integration
│       │   ├── reports.ts         # Hourly report templates, WhatsApp send, recipients
│       │   └── domains.ts         # Silo, quality targets, moisture, control samples, abnormality, functions proxy (39KB)
│       └── db/
│           └── init.sql           # Full database schema (24KB)
│
├── supabase/
│   ├── functions/                 # 18 Supabase Edge Functions (Deno)
│   │   ├── archiver/              # Automatic data archiving
│   │   ├── backup-config/         # Config backup
│   │   ├── backup-data/           # Data backup
│   │   ├── restore-config/        # Config restore
│   │   ├── restore-data/          # Data restore
│   │   ├── export-backup/         # Export backup
│   │   ├── import-backup/         # Import backup
│   │   ├── read-backup/           # Read backup
│   │   ├── read-archive/          # Read archive
│   │   ├── export-daily-report/   # Daily report to Sheets
│   │   ├── export-to-sheets/      # Generic Sheets export
│   │   ├── send-hourly-report/    # Hourly report via WhatsApp (WuzAPI)
│   │   ├── get-db-stats/          # Database statistics
│   │   ├── import-labhar/         # LIMS lab data import
│   │   ├── replicator/            # Data replication
│   │   ├── set-google-token/      # Google OAuth token storage
│   │   ├── sync-powerbi/          # PowerBI data sync
│   │   └── wuzapi-webhook/        # WuzAPI webhook handler
│   └── migrations/                # 54 SQL migration files
│
├── scripts/                       # Utility scripts
│   ├── sync_lims.py               # Sync dari LIMS database (Python)
│   ├── sync_measurements.py       # Sync measurement data
│   ├── sync_parameters.py         # Sync parameter definitions
│   ├── migrate.ts                 # Migration runner (TypeScript)
│   ├── archiver.js                # Manual archiver script
│   ├── setup_neon_views.py        # Setup Neon DB views
│   ├── refresh_neon_views.py      # Refresh materialized views
│   ├── LIMSSync.bas               # VBA script untuk LIMS sync
│   └── verify_*.py                # Verification scripts
│
├── deploy/
│   ├── DEPLOY.md                  # Deployment guide
│   └── nginx.conf                 # Nginx reverse proxy config
│
├── docs/
│   ├── PRD_frontend_improvement.md
│   ├── RLS_MIGRATION_GUIDE.md
│   ├── FIX_SECURE_RLS_GUIDE.md
│   └── GCP_PUBLISHING_GUIDE.md
│
├── .env.example                   # VITE_API_PROVIDER, VITE_SUPABASE_URL, GEMINI_API_KEY
├── .env.local                     # Local env (gitignored)
├── .env.production                # Production env
├── Dockerfile                     # Frontend Docker build
├── docker-compose.yml             # Compose: frontend + backend
└── vercel.json                    # Vercel deployment config
```

---

## 4. Module Map (The Chapters)

### 4.1 Frontend — Pages

| File | Fungsi/Class Utama | Peran |
|---|---|---|
| `pages/LandingPage.tsx` | `LandingPage` | Halaman publik marketing/landing |
| `pages/Login.tsx` | `Login` → `handleLogin()`, `handleForgotPassword()`, `handleResetPassword()` | Form login (email/password), forgot password, reset password, dan setup shift untuk operator/analis |
| `pages/Dashboard.tsx` | `Dashboard` | Shell dashboard: header, plant selector, `<Outlet />` untuk child routes |
| `pages/Report.tsx` | `Report` → tab switching per `activeTab` prop | Container semua tab laporan (tabular, moisture, cement quality, QAF, dll) |
| `pages/Configuration.tsx` | `Configuration` | Panel konfigurasi admin/manager — tabs: Organization, Parameters, Hourly, dll |
| `pages/DataQA.tsx` | `DataQA` | Halaman validasi data (approve/reject records) |
| `pages/OfflineData.tsx` | `OfflineData` | Data entry offline (CSV import/manual) |
| `pages/SampelKontrolPage.tsx` | `SampelKontrolPage` | Halaman utama sampel kontrol (config, input, chart, report) |
| `pages/CementEvaluationPage.tsx` | `CementEvaluationPage` | Selector Plant → Produk, combined table evaluasi semen, filter, evidence drawer, target entry point, dan export Excel |
| `pages/PsdAnalysisPage.tsx` | `PsdAnalysisPage` | Guarded standalone PSD filters, grouped report, pagination, presets, detail, freshness, dan filter-wide export Excel |
| `pages/PsdDataEntryPage.tsx` | `PsdDataEntryPage` | Child route Dashboard yang memuat metadata/provider serta guard admin/manager untuk entry tabular PSD |

### 4.2 Frontend — Core Components

| File | Fungsi Utama | Peran |
|---|---|---|
| `components/layout/AppLayout.tsx` | `AppLayout` | Layout utama: sidebar + content area + auth state listener + shift setup enforcement |
| `components/auth/ShiftSetupModal.tsx` | `ShiftSetupModal` | Modal wajib pilih shift dan tim saat login operator/analis |
| `components/Sidebar.tsx` | `Sidebar` | Navigasi sidebar (legacy) |
| `components/dashboard/MainDashboard.tsx` | `MainDashboard` | Overview KPI + summary cards |
| `components/dashboard/InputData.tsx` | `InputData` | Grid slot-slot sampel untuk data entry |
| `components/AnalysisModal.tsx` | `AnalysisModal` → `handleSave()` → `onSave` | Modal input data analisis — form besar (61KB) |
| `components/dashboard/TrendsView.tsx` | `TrendsView` | Visualisasi trend (84KB, banyak chart logic) |
| `components/dashboard/SpreadsheetView.tsx` | `SpreadsheetView` | Tampilan spreadsheet Glide Data Grid (52KB) |
| `components/dashboard/SampleBrowserView.tsx` | `SampleBrowserView` | Browser sampel canggih + advanced filter (48KB) |
| `components/reports/QAFReportTab.tsx` | `QAFReportTab` | Laporan QAF utama — perhitungan + caching + export (62KB) |
| `components/cementEvaluation/CementTargetConfigDialog.tsx` | `CementTargetConfigDialog` | Selector dan tabel input target effective-dated lintas plant/sample; draft-loader hanya Tonasa 5 dan tidak ada pewarisan target |
| `components/psdAnalysis/*` | PSD report/import components | Canonical column picker, sticky grouped table, provenance/distribution drawer, accessible state panels, dan upload/dry-run/commit dialog |
| `components/dashboard/PsdDataEntry.tsx` | `PsdDataEntry` | Grid 62 kolom untuk paste Excel/load CSV/TSV/XLSX dan handoff ke import review PSD |

### 4.3 Frontend — Services Layer

| File | Fungsi/Export Utama | Peran |
|---|---|---|
| `services/apiProvider.ts` | `api` (factory) | Memilih backend: `rest` atau `supabase` berdasarkan `VITE_API_PROVIDER` |
| `services/providers/types.ts` | `ApiProvider` interface | Kontrak interface untuk semua provider (auth, plants, records, dll) |
| `services/providers/rest/index.ts` | `restApiProvider` | Implementasi REST provider — semua HTTP calls ke Express backend |
| `services/providers/rest/httpClient.ts` | `httpClient` | HTTP client wrapper + JWT token management |
| `services/providers/supabase/index.ts` | `supabaseApiProvider` | Implementasi Supabase provider — direct SDK calls |
| `services/permissions.ts` | `PermissionService` class | Granular RBAC: `canView()`, `canEdit()`, `canAccessReport()`, `canAccessConfigTab()` |
| `services/formulaEngine.ts` | `calculateValues()` | Hitung parameter terkalkulasi (LSF, SM, AM, C3S, dll) via `new Function()` |
| `services/supabaseClient.ts` | `supabase` client instance | Inisialisasi Supabase JS client |
| `services/api/index.ts` | `api` object + individual exports | Barrel export semua service (authService, recordService, dll) |
| `services/api/qafReport.ts` | `qafReportService` | QAF report: business units, attribute targets, tonnage, calculate, recalculate |
| `services/api/cementEvaluation.ts` | `cementEvaluationService` | Direct Supabase repository/config/target/evaluation implementation dengan verified session/RLS read preflight |
| `services/domain/cementEvaluation/*` | pure domain functions | Aggregation, maturity, target, XRD lag, deterministic insight, export rows, serta katalog finished-cement lintas hierarchy plant |

### 4.4 Frontend — State Management

| File | Store | Peran |
|---|---|---|
| `stores/authStore.ts` | `useAuthStore` | Session, userProfile, shiftSession, shiftExpired (untuk auto-logout), requiresShiftSetup, loading state |
| `stores/appStore.ts` | `useAppStore` | Sidebar collapse, selectedPlantId, selectedSubUnitId, expandedMenus |

### 4.5 Backend — Express API

| File | Route/Export Utama | Peran |
|---|---|---|
| `server/src/index.ts` | `app` (Express) | Server entrypoint: middleware setup, route mounting, health check |
| `server/src/config/database.ts` | `pool`, `query()`, `queryOne()`, `queryAll()` | PostgreSQL connection pool + query helpers |
| `server/src/middleware/auth.ts` | `requireAuth`, `generateToken`, `verifyToken` | JWT authentication middleware |
| `server/src/middleware/errorHandler.ts` | `errorHandler` | Global error handler |
| `server/src/routes/auth.ts` | `POST /api/auth/login`, `/register`, `GET /profile`, `GET /shift-setup`, `POST /shift-session` | Autentikasi + setup shift login |
| `server/src/routes/organization.ts` | `CRUD /api/plants, /units, /sub-units, /org/*` | Struktur organisasi (plant → unit → sub-unit, shift, operator) |
| `server/src/routes/samples.ts` | `CRUD /api/samples, /parameters, /templates` | Definisi sampel & parameter analisis |
| `server/src/routes/records.ts` | `CRUD /api/records + /aggregated` | Data analisis (save, query, aggregasi) |
| `server/src/routes/users.ts` | `CRUD /api/users + /role, /access` | Manajemen user & role |
| `server/src/routes/system.ts` | `/api/system/*` | Settings, backup sync, archiving, Google integration |
| `server/src/routes/reports.ts` | `/api/reports/*` | Hourly report templates, WhatsApp send, recipients |
| `server/src/routes/domains.ts` | `/api/silo, quality-targets, moisture, control-samples, abnormality, functions` | Domain-specific (39KB — silo, moisture, sampel kontrol, abnormality, functions proxy) |
| `server/src/routes/cementEvaluation.ts` | `GET/PUT /api/cement-evaluation*` | Read scoped evaluation + admin/manager config/target mutation dan audit |
| `server/src/services/cementEvaluation.ts` | repository/service | Query PostgreSQL dan transaksi config/target |
| `server/src/services/cementEvaluationEngine.ts` | pure engine | Provider-parity aggregation, maturity, lag, target, insight |
| `server/src/db/init.sql` | DDL | Full database schema (~53 public tables, views, PL/pgSQL RPCs `get_aggregated_report`, `get_daily_report_for_export`, `delete_old_records`) |
| `server/src/db/init_smart_assistant.sql` | DDL | Local PostgreSQL Smart Assistant bootstrap (compatibility roles + SA-102 through SA-007 migrations) |
| `server/src/db/migrate.ts` | CLI | Local PostgreSQL schema initializer (`init.sql` + `init_smart_assistant.sql`) |
| `server/src/routes/functions.ts` | `POST /api/functions/:name` | Local Express parity for Edge Functions (`sync-powerbi`, `smart-assistant-probe`, `get-db-stats`, `export-backup`, `import-backup`, `backup-config`, `backup-data`, `restore-config`, `restore-data`, `read-backup`, `read-archive`, `archiver`, `replicator`) |
| `server/src/services/smartAssistant/restBootstrap.ts` | `createConfiguredAssistantRestRuntime` | Local JWT + PostgreSQL runtime bootstrap for `/api/smart-assistant/*` |

### 4.6 PSD Cement Analysis Modules

| Path/object | Status | Peran |
|---|---|---|
| `types/psdCementAnalysis.ts` | Implemented local | Contract report, QA context, catalog, parse/review/import manifest |
| `services/domain/psdCementAnalysis/parameterCatalog.ts` | Implemented local | 67 canonical C:BQ parameters dan default-visible PSD |
| `services/domain/psdCementAnalysis/parser.ts` | Implemented + actual-workbook verified | Fixed-range Excel parser, merged-header handling, corrections, validation, row gate |
| `services/domain/psdCementAnalysis/tabularParser.ts` | Implemented + actual August reference verified | Flat 62-column source reader, header mapping, natural-product routing, context-null adaptation, CSV snapshot |
| `services/domain/psdCementAnalysis/hash.ts` | Implemented local | Canonical JSON dan SHA-256 file/record |
| `services/domain/psdCementAnalysis/dryRunManifest.ts` | Implemented local | All-or-nothing review actions dan conflict classification |
| `services/domain/psdCementAnalysis/workbookSchema.ts` | Implemented local | Allowlist 12 sheet, natural mapping candidates, approved corrections |
| `services/domain/psdCementAnalysis/providerContract.ts` | Implemented local | Query/payload guard, normalized dry-run, manifest approval, parameter selection |
| `services/domain/psdCementAnalysis/uiModel.ts` | Implemented local | Presets, grouping, value lookup, export rows, error states, dan neutral freshness |
| `services/domain/psdCementAnalysis/qaContext.ts` | Implemented local | Exact-key hydration tujuh parameter QA `lab_results` tanpa cross-product fallback; raw workbook context tetap provenance |
| `services/domain/psdCementAnalysis/importModel.ts` | Implemented local + production smoke | Period inference, exactly-one live mapping, dan normalized dry-run payload |
| `supabase/migrations/20260803160000_create_psd_cements_analysis.sql` | Applied production | Import batch + analysis schema, validation, RLS, audit, dan transactional RPC |
| `supabase/migrations/20260803170000_allow_nullable_psd_context.sql` | Applied menurut laporan user; local executable test lulus; remote postflight belum diverifikasi sesi ini | C:I nullable, finite guard, dan RPC number-or-null tanpa melemahkan J:BQ |
| `supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql` | Implemented/executable-tested local; user-reported applied manually; postflight pending | Constraint/mapping/RLS read untuk optional PSD group pada Cement Evaluation |
| `supabase/migrations/20260810100000_allow_tabular_psd_entry.sql` | Applied production 2026-08-10 via SQL Editor setelah rollback-only dry-run; migration history direkonsiliasi sebagai applied 2026-08-11 | Melonggarkan provenance row dari legacy 4–34 menjadi 2–32767 tanpa mutasi data existing |
| `services/domain/cementEvaluation/buildEvaluationRows.ts` | Implemented local M5 | Daily PSD aggregation, source state, provenance, dan optional completeness guardrail |
| `server/src/db/init.sql` | Implemented local | Bootstrap REST untuk kedua tabel PSD, constraints, indexes, lineage, dan audit trigger |
| `tests/psdCementAnalysis/*` | Implemented local | Golden workbook, migration/provider parity, permission, pure UI model, dan static UI contract tests |
| `services/api/psdCementAnalysis.ts` | Implemented local | Direct Supabase scoped report/dry-run/RPC adapter + RLS-backed QA context hydration |
| `server/src/routes/psdCementAnalysis.ts` | Implemented local | Empat report/catalog/dry-run/commit endpoints |
| `server/src/services/psdCementAnalysis.ts` | Implemented local | Scoped PostgreSQL report + QA context hydration, manifest parity, dan import transaction |
| `server/src/services/psdParameterCatalog.ts` | Implemented local | REST mirror katalog 67 parameter; parity-protected |
| `pages/PsdAnalysisPage.tsx` | Implemented local + authenticated smoke | Halaman `/dashboard/analysis/psd-analysis` dengan report/export dan admin/manager upload provider-neutral |
| `components/psdAnalysis/*` | Implemented local + authenticated smoke | Picker, grouped table, provenance/detail/distribution, visual/a11y states, import dialog, dan audited REJECT editor/re-run |
| `scripts/psd/reconcileWorkbook.ts` | Implemented + baseline verified | CLI reconciliation memakai parser/manifest yang sama dengan UI |
| `docs/psd-analysis.md` | Implemented | Panduan user/admin/import operator dan postflight guardrail |
| `public.psd_cement_import_batches` | Applied production | Tiga batch committed: Juni, Juli, dan snapshot tabular Agustus 2026 |
| `public.psd_cements_analysis` | Applied production | 181 active row; typed metrics + 42 bins + correction lineage |
| `task_psd_implementation.md` | Implemented | SSOT, decisions, mapping, task board, handoff |

---

## 5. Data & Config

### 5.1 Environment Files

| File | Fungsi |
|---|---|
| `.env.example` | Template env frontend: `VITE_API_PROVIDER`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` |
| `.env.local` | Env lokal (gitignored) |
| `.env.production` | Env production |
| `server/.env.example` | Template env backend: `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `WUZAPI_URL`, `WUZAPI_TOKEN`, `POWERBI_PUSH_URL` |

### 5.2 Skema Data Inti (Entity + Relasi)

```
plants (1)
  └─ production_units (N)
      └─ sub_units (N)
          └─ sample_definitions (N)
              └─ analysis_parameters (N)
              └─ analysis_records (N) ← data analisis per jam/hari
              └─ quality_targets (N) ← target min/max per parameter
              └─ correction_factors (N) ← faktor koreksi tampilan per parameter (on/off, optional condition operator & value)

user_profiles (N)
  → role: admin | manager | operator | analyst | guest
  → status: pending | active | suspended | deactivated; legacy/new profiles pending until explicit activation; assistant requires active
  → permission_version increments for role/status/access_rules changes
  → access_rules: { permissions: { features, reports, config_tabs, analysis, scope, smart_assistant } }

user_shift_assignments (1:1) ← DEPRECATED (Phase 1)
  → user_id → user_profiles.id
  → shift_id → shift default dari database untuk login operator/analis

shift_crews (N) ← Phase 2 (Manajemen Regu)
  ├─ shift_crew_members (N) ← Anggota default struktural regu
  ├─ shift_crew_schedule (N) ← Jadwal harian regu untuk suatu shift
  └─ shift_crew_overrides (N) ← Substitusi personil sementara (sakit/cuti)

user_shift_sessions (N)
  → user_id → user_profiles.id
  → shift_id → shifts.id
  → selection_mode: auto | manual
  → context tim: operator_name, analyst_1, analyst_2, other_team_member

hourly_report_templates (N) → hourly_report_items (N)
whatsapp_recipients (N)

moisture_block_configs (N) → moisture_block_materials (N)

control_sample_types (N)
  ├─ control_sample_parameters (N)
  ├─ control_sample_true_values (N)
  ├─ control_sample_records (N)
  └─ control_sample_configs (N)

abnormality_records (N)
  └─ analysis_abnormalities (N) ← junction ke analysis_records

silo_destinations (N), dust_destinations (N)

executive_summary_configs (N), executive_summary_notes (N)

qaf_business_units (N)
  └─ qaf_unit_sample_mappings (N)
qaf_attribute_targets (N)
qaf_tonnage_data (N)
qaf_report_cache (N) ← cache hasil kalkulasi bulanan

cement_report_configs (N)
lab_results (N) ← hasil lab eksternal

cement_evaluation_profiles (N)
  → xrd_sample_id nullable hanya ketika xrd_lag_method = NONE
  └─ cement_evaluation_parameter_map (N)
cement_evaluation_targets (N) ← effective-dated; hanya APPROVED dipakai engine

-- Schema PSD diterapkan production 2026-08-03; M5 join selesai lokal, migration user-reported applied manual dan postflight pending --
sample_definitions (1)
  ├── psd_cement_import_batches (N)
  └── psd_cements_analysis (N)
      → satu row per pengukuran PSD × sample date
      → typed core metrics + 42-bin result_sizes JSONB + file provenance
      → source context C:I nullable; missing dicatat sebagai warning, bukan zero
      → satu versi aktif per business key; correction melalui supersedes_id
      → optional source group PSD untuk cement evaluation daily grain

-- SA-102 disposable-tested; migration belum diterapkan pada staging/production --
smart_assistant (schema)
  ├─ smart_assistant_configs (1) ← singleton; disabled, versioned, no secret
  ├─ smart_assistant_config_audit (N) ← append-only actor/version/field diff
  ├─ smart_assistant_conversations (N) ← Manager owner + scope fingerprint
  │   ├─ smart_assistant_messages (N) ← composite conversation/owner FK
  │   └─ smart_assistant_runs (N) ← unique owner/client request id
  └─ purge_expired_history() ← maintenance-only expiry routine

smart_assistant_reader (NOLOGIN)
  → column SELECT only: sample_definitions, parameters, analysis_records
  → restrictive RLS checks fresh Manager/status/module grant and resolved sample scope
smart_assistant_store_writer (NOLOGIN)
  → EXECUTE fixed store_command only; no direct table access
  → SECURITY DEFINER smart_assistant_store_service (NOLOGIN/nonowner/NOBYPASSRLS)
  → assistant-only tables, current Manager/owner/sample/domain RLS; no QC privileges
  → request_claims + usage_daily + provider_leases survive history deletion
```

### 5.3 Migration & Seed

- **Retensi manual QC** — Supabase migration `20261127120000_restrict_delete_old_records.sql` commit di produksi `form_qc` pada 2026-11-27. Grant efektif terverifikasi untuk `authenticated` dan guard fungsi mewajibkan profil admin dari `auth.uid()` sebelum mutasi. Workspace lokal juga memuat guard admin untuk preview dan delete di Express serta visibilitas Data Cleanup di UI. [RBAC Implementation Plan](rbac_implementation_plan.md)

- **Lokasi migration:** `supabase/migrations/` (termasuk config schema `20260729120000_create_cement_evaluation_config.sql`, target RPC `20260730110000_add_cement_evaluation_target_rpc.sql`, repair helper read/RLS `20260730150000_repair_cement_evaluation_read_access.sql`, dan profile/mapping lintas plant `20260731120000_add_cross_plant_cement_evaluation_profiles.sql`)
- **Status target RPC:** applied production `hbdpqdqtmgvcefrlrgki` pada 2026-07-30 11:29 WITA melalui SQL Editor; manual apply harus direkonsiliasi sebelum future `db push`
- **Status repair helper read/RLS:** CEM-EVAL-211 diterapkan production `hbdpqdqtmgvcefrlrgki` pada 2026-07-30 19:44 WITA; postflight helper/grant dan browser smoke CM552 8/8 row lulus
- **Status profile/mapping lintas plant:** CEM-EVAL-212 diterapkan production `hbdpqdqtmgvcefrlrgki` pada 2026-07-31 15:20 WITA; postflight 12 profile/539 mapping/5 target, RLS tetap aktif, dan migration tidak memutasi target
- **Status PSD Cement Analysis:** M1–M6 selesai; child route Dashboard/tabular migration/upload Agustus production-verified; tiga batch berisi 181 active row; remote UAT combined dan unit controlled-spec pending
- **Status SA-102:** `20261002120000_sa102_smart_assistant_database_foundation.sql` PASS migration, privilege/RLS, workflow regression dan rollback pada PostgreSQL 16.13 disposable; tidak applied remote; role tetap `NOLOGIN` sampai preflight schema/function/grant di environment development bernama
- **Status SA-201:** analytics/catalog/observation/evidence/abnormality reader PASS PostgreSQL 16.13 disposable. Evidence owner/HMAC/snapshot/current revoke; events scoped/dedup/inactive master/hidden-master/no-write lulus; 10.007 observations/2.762s dan 10.004 distinct links/10.005 junctions/1.135s row-cap+timeout gate PARTIAL tanpa prefix; rollback/cleanup PASS. Abnormality source grants/helper hanya fixture; named source/grant/function/index/plan/performance, domain authorization/run store dan runtime integration pending; tools non-executable.
- **Status SA-301:** orchestration/provider mocks VERIFIED lokal, keseluruhan IMPLEMENTED_WITH_GAPS; live transport/capability/gateway pending. Provider budget kini terhubung kontrak reserve/dispatch/settle SA-302; core 0.4.0-sa302.
- **Status SA-302:** config/history/memory + atomic store ledger VERIFIED lokal; 43 PostgreSQL 16.13 disposable checks/migration/rollback, full suite 234/234, strict typechecks/Node/Deno 53 exports two-provider + store-config mocks PASS. Overall IMPLEMENTED_WITH_GAPS; migration `20261002180000_sa302_smart_assistant_store_services.sql` NOT_APPLIED remote. Current CI/container/named/live/HTTP/UI/scheduler NOT_RUN. Temporary server stopped; beberapa filesystem temp folder belum terhapus. Next SA-401 API/gateway parity/private evidence loader.
- **Schema init backend:** `server/src/db/init.sql` (termasuk PSD lokal dan field `user_profiles.status`/`permission_version` untuk bootstrap REST)
- **Migration runner:** `scripts/migrate-supabase-to-local.ts` (direct PostgreSQL-to-PostgreSQL migration termasuk `auth.users.encrypted_password` → `public.users.password_hash`, ~53 `public.*` tables, dan `smart_assistant.*` tables) & `scripts/migrate.ts` (legacy REST export/import)
- **Seed data:** Tidak ada file seed terpisah; mock data di `constants.ts`

### 5.4 Output / Runtime Artifacts

| Path | Isi |
|---|---|
| `dist/` | Vite production build output |
| `server/dist/` | TypeScript compiled server |
| `scripts/logs/` | Script execution logs |
| `scripts/export_data/` | Exported data files |

---

## 6. External Integrations

| Service | Tujuan | Modul Pemanggil |
|---|---|---|
| **Supabase** (PostgreSQL + Auth + Storage) | Database, Auth, Edge Functions | `services/supabaseClient.ts`, `services/providers/supabase/` |
| **WuzAPI** (WhatsApp gateway) | Kirim laporan hourly via WhatsApp | `supabase/functions/send-hourly-report/`, `server/src/routes/reports.ts` |
| **Google Sheets** (OAuth) | Export laporan harian ke Sheets | `supabase/functions/export-to-sheets/`, `supabase/functions/export-daily-report/` |
| **Google OAuth** | Login via Google | `services/providers/supabase/index.ts` (signInWithGoogle) |
| **PowerBI** | Pull `OPC_PCC_QA` semantic-model data, transform/dedupe, atomic fixed-column PostgREST upsert ke `lab_results` | `supabase/functions/sync-powerbi/`, `docs/sync-powerbi-cpu-fix.md` |
| **LIMS Database** | Sync data lab (VBA + Python) | `scripts/sync_lims.py`, `scripts/LIMSSync.bas` |
| **OpenAI / Gemini API** | Registry, strict schemas dan injected transport adapters/orchestration mock tersedia; HTTP/live gateway belum dibuat | `shared/smartAssistant/providers.ts`, `providerAdapters.ts`, `orchestrator.ts`; default registry kosong sampai staging capability smoke. Server secret/HTTP wrapper belum dibuat |
| **Neon DB** | Backup/read views (FDW) | `scripts/setup_neon_views.py`, `scripts/refresh_neon_views.py` |

---

## 7. Risks / Blind Spots

| Risiko | Detail |
|---|---|
| **File besar, logika padat** | `AnalysisModal.tsx` (61KB), `TrendsView.tsx` (84KB), `HourlyReportConfig.tsx` (73KB), `QAFReportTab.tsx` (62KB), `Report.tsx` (59KB) — refaktorisasi belum dilakukan |
| **Dynamic import (lazy)** | Semua page di `router.tsx` menggunakan `lazy()` — path di-resolve runtime, bisa berubah tanpa compile error |
| **Edge Functions isolation** | 18 Edge Functions di `supabase/functions/` — masing-masing independen, tidak ada shared code selain Supabase client |
| **Dual provider** | `services/providers/rest/` dan `services/providers/supabase/` harus dijaga sinkron secara manual; fitur baru harus diimplementasi di kedua provider |
| **Generated code** | `tsconfig.tsbuildinfo`, bundle output di `dist/` — tidak perlu dibaca |
| **Config tidak terversikan** | `.env.local` tidak ada di repo; variabel kritis bisa hilang |
| **SQL migration ordering** | Beberapa migration file tidak memiliki prefix timestamp konsisten (e.g. `add_hourly_report_tables.sql` vs `20260102_...sql`) |
| **`server/src/routes/domains.ts`** | File routing monolitik (39KB) — menangani 6+ domain sekaligus (silo, quality targets, moisture, control samples, abnormality, functions) |
| **Test coverage tidak merata** | Modul Evaluasi Mutu Semen memiliki suite `tests/cementEvaluation`; modul legacy lain masih minim test |
| **Type definitions verbose** | `services/providers/types.ts` (404 baris) — setiap perubahan API harus update interface ini |
| **PSD workbook schema** | Header semantik berada pada row 1–2, row 3 adalah technical table header, row kosong masih dapat mempunyai formula nol, dan beberapa used range melewati BQ; importer wajib memakai schema/allowlist ketat |
| **PSD sample aliases** | `FM2/3(PCC) SM`→`CM 2/3 SPK` diterima dan live exactly-one verified; `FM2/3(OPC)` berbeda dari MERDEKA, belum terdaftar, kosong pada baseline, dan tetap fail-closed |
| **PSD data anomalies** | Dua tanggal typo dan double slash mempunyai correction/normalization audit; repeated sequence berbeda tanggal menjadi warning. Baseline production menyimpan tujuh warning tanpa reject/conflict |



Acceptance scope note: READ ONLY comparison shows the config4 COMPLETE run used the same question and different filters/source selections from the preceding config3 budget failure. It proves completion for that latest selection; the original failed filter combination and browser display remain unconfirmed. Metadata comparison retry succeeded sequentially after temporary CLI login28P01; no credential changes.
