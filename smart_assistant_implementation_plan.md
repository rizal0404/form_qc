# Smart Assistant — Rencana Implementasi CemLab QC

| Metadata | Nilai |
|---|---|
| Status dokumen | Rencana implementasi / SSOT modul `smart_assistant` |
| Dibuat / diperbarui | 2026-10-02 (Asia/Makassar) |
| Status fitur | `IN_PROGRESS`; SA-101/SA-102 terverifikasi lokal; SA-201 analytics + fixed Node reader source `IMPLEMENTED_WITH_GAPS`, belum terhubung ke chatbot/gateway |
| Milestone selesai | SA-M0, SA-101, SA-102 — core portable, disposable DB schema/authorization, CI Node/Deno/container dan Vercel Preview PASS |
| Task berikutnya | Lanjutkan SA-201 — preflight read-only pada DB development bernama; definisikan provenance/grant evidence sebelum memperluas reader. Catalog/observations kini teruji pada fixture disposable, tetapi tools tetap non-executable |
| Backend utama | Supabase Edge Function untuk aplikasi dengan provider Supabase |
| Backend sekunder | Express untuk provider REST, dengan core dan acceptance contract yang sama |
| Provider LLM MVP | OpenAI dan Gemini |
| Remote database | Tidak diinspeksi atau diubah; SA-102 hanya diuji pada PostgreSQL 16.13 disposable; SA-201 tidak memiliki konektor/credential development di workspace |
| Batas write yang disetujui user | Hanya storage khusus konfigurasi, riwayat, dan metadata operasional assistant; data QC tetap read-only |
| Branch development | `codex/smart-assistant-dev`; Vercel project `form-qc`, production branch tetap `main` |

## 1. Quick Start dan kontrak pemeliharaan

1. Baca `AGENTS.md`, `SYSTEM_MAP.md`, metadata, Current Handoff, Task Board, dan Decision Log dokumen ini.
2. Jalankan `git status --short` sebelum mengubah file. Pada sesi perencanaan terdapat file user untracked `rbac_implementation_plan.md`; pertahankan.
3. Baca `rbac_implementation_plan.md` untuk dependency scope/status; task RBAC yang masih direncanakan tidak boleh dianggap sudah tersedia.
4. Bila bekerja pada adapter Evaluasi Mutu Semen, baca guidance `cement_eval_implementation_plan.md` terlebih dahulu. Untuk PSD, baca juga `task_psd_implementation.md`.
5. Gunakan Code Change Map; jangan scan repository atau membaca seluruh database tanpa kebutuhan task.
6. Setiap sesi implementasi memperbarui metadata, Task Board, Current Handoff, risiko/keputusan yang berubah, dan Changelog append-only dengan bukti aktual. Perbarui `SYSTEM_MAP.md` ketika route/service/schema/alur terimplementasi berubah.
7. Perubahan terhadap kontrak, engine, atau keputusan Evaluasi Mutu Semen wajib mengikuti kontrak dokumentasi modul itu pada sesi yang sama. Rencana ini hanya mengonsumsi kontrak tersebut dan tidak mengubah keputusan mutunya.

Status task: `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED_WITH_GAPS`, `VERIFIED`, atau `BLOCKED`. `VERIFIED` pada planning tidak berarti fitur sudah berjalan. Status verifikasi terpisah: `PASS`, `FAIL`, `NOT_RUN`, atau `BLOCKED`.

## 2. Tujuan dan scope produk

Manager dapat bertanya dalam bahasa sehari-hari tentang data Supabase untuk memperoleh ringkasan, tren, komparasi, dan abnormalitas beserta bukti. Jawaban dapat menggabungkan teks, tabel, chart interaktif, dan gambar analitis sesuai intent. Pertanyaan lanjutan dapat memakai konteks percakapan, tetapi angka operasional selalu berasal dari query terotorisasi dan kalkulasi yang dapat direkonsiliasi.

User telah mengklarifikasi: **data QC hanya boleh dibaca; tabel khusus konfigurasi dan riwayat chat boleh ditulis**. Penyimpanan percakapan bukan jalur untuk mengubah record, target, validasi, abnormalitas, mapping, maupun cache laporan QC.

| Kemampuan | MVP inti | Extension setelah MVP |
|---|---|---|
| Tanya jawab | Statistik dan detail QC, katalog parameter, konteks waktu/sumber | Domain tambahan sesuai katalog yang disetujui |
| Analisis | Count, mean, min/max, deviasi, coverage, tren | Korelasi dengan metodologi dan baseline yang disetujui |
| Komparasi | Periode, sample/produk, plant dalam scope yang kompatibel | QA/QC dan domain khusus setelah adapter terverifikasi |
| Abnormalitas | Kejadian tercatat, pelampauan target yang sah, kandidat outlier, gap/missing sebagai kategori terpisah | Association/driver analysis setelah sign-off; klaim kausal memerlukan bukti tambahan |
| Bentuk jawaban | Teks, tabel, line/bar/scatter/heatmap, gambar PNG analitis | Gambar sumber terotorisasi atau ilustrasi generatif sebagai kapabilitas tersendiri |
| Provider | OpenAI dan Gemini | Provider baru melalui adapter registry |
| Memory | Riwayat pribadi dan konteks percakapan yang dibatasi | Memory lintas sesi opt-in setelah evaluasi relevansi dan akses |

MVP harus menghasilkan keempat bentuk output yang diminta. Gambar MVP adalah PNG visualisasi berbasis data, misalnya grafik atau heatmap beranotasi; angka dan sumber tetap sama dengan dataset analitis. Ini tidak memerlukan model pembuat gambar. Pembuatan ilustrasi generatif dicatat sebagai extension dan tidak boleh diberi label sebagai evidence QC.

SQL bebas dari user/LLM, DML QC, perubahan target, approval/validasi record, pembuatan abnormality record, import/commit PSD, refresh cache/materialized view, dan pengiriman WhatsApp/Sheets tidak menjadi tool assistant. RAG/vector database tidak diperlukan untuk MVP data terstruktur; embedding bukan pengganti query angka aktual.

## 3. Baseline yang diverifikasi dari source

Audit ini bersifat lokal/statis. Nama tabel/grant dan keadaan production perlu dikonfirmasi melalui inspeksi Supabase MCP read-only saat task implementasi memerlukannya.

| Temuan | Bukti source | Implikasi |
|---|---|---|
| React + TanStack, provider REST/Supabase | `services/apiProvider.ts`, `services/providers/types.ts`, kedua adapter provider | Tambahkan kontrak `api.smartAssistant` dengan parity |
| UI role dapat memberi Admin akses otomatis | `services/permissions.ts:38`, `:113`, `:136` | Gate exact Manager harus mendahului generic permission checks |
| Manager dibebaskan dari scope pada helper REST legacy | `server/src/middleware/auth.ts:200` | Buat authorization/scope assistant yang fail-closed |
| Current profile dimuat ulang, tetapi model belum punya status aktif | `components/layout/AppLayout.tsx:88`, `types/users.ts:88`, `server/src/db/init.sql:27` | Session/cache bukan authority; definisi akun aktif perlu fondasi yang eksplisit |
| RBAC improvement belum terimplementasi | `rbac_implementation_plan.md`, Task Board | Kerjakan subset dependency yang diperlukan, tanpa mengasumsikan seluruh roadmap selesai |
| Deployment yang ditinjau adalah static frontend | `vercel.json`, `docker-compose.yml`, `Dockerfile` | Edge gateway cocok untuk mode Supabase; REST gateway perlu deployment tersendiri |
| Belum ditemukan integrasi LLM aktif pada area terkait | `package.json`, `server/package.json`, `vite.config.ts:13` | Implementasi server-side baru; jangan memakai konfigurasi browser untuk API key |
| Renderer ECharts sudah tersedia | `components/ui/Chart.tsx` | Reuse theme/loading; buat builder spec yang terkontrol |
| Beberapa legacy read/analytics tidak aman sebagai tool langsung | `services/api/abnormality.ts:38`, `:152`, `:886` | Query join/filter/count harus dilakukan server-side dan memberi label partial/error |
| Kalkulasi QAF dapat menulis cache | `services/api/qafReport.ts:232`, `:440` | Jangan expose `calculate`/`recalculateMonths` sebagai tool read |

Hierarchy SQL aktual harus diverifikasi dari schema: `sample_definitions → sub_units → units → plants`. Peta sistem memakai beberapa istilah konseptual; jangan menganggap nama tabel konseptual sebagai SQL aktual.

## 4. Arsitektur dan alur request

```mermaid
flowchart TD
  UI[Manager: chat / konfigurasi] --> API[api.smartAssistant]
  API --> EDGE[Supabase Edge gateway]
  API --> REST[Express gateway]
  EDGE --> AUTH[Verified identity + current Manager + effective scope]
  REST --> AUTH
  AUTH --> CORE[Shared orchestration + tool registry + validators]
  CORE --> LLM[OpenAI / Gemini adapter]
  CORE --> READER[Reader credential: scoped SELECT + READ ONLY transaction]
  READER --> QC[Approved QC sources]
  CORE --> WRITER[Assistant-store writer credential]
  WRITER --> STORE[Configuration / own history / run metadata]
  CORE --> EVIDENCE[Validated answer blocks + evidence]
  EVIDENCE --> REAUTH[Final authorization check]
  REAUTH --> RENDER[Text / table / ECharts / analytical PNG]
```

1. Gateway memverifikasi token sesuai mode auth, membaca current authorization dari database, dan memastikan role persis `manager`.
2. Server memuat config tervalidasi, conversation milik actor, serta scope/permission versi saat ini. Plant/sample pilihan user hanya mempersempit scope efektif.
3. Resolver mengubah tanggal relatif dan alias ke ID/periode eksplisit. Pertanyaan ambigu meminta klarifikasi; tidak menebak produk, unit, target, atau periode.
4. Sebelum setiap panggilan provider, termasuk prompt/history awal dan pengiriman hasil tool, gateway memeriksa current role/status/scope serta kelayakan seluruh evidence yang akan keluar. LLM mengusulkan function call dari registry read-only; sebelum setiap eksekusi tool, executor memeriksa ulang authorization, nama, argumen, permission sumber, scope, limit, dan budget.
5. Reader menjalankan query terparameterisasi dalam transaksi baca singkat; konteks actor hanya transaction-local. Data diagregasi sebelum dikirim ke LLM.
6. Kalkulasi angka, delta, coverage, dan rule abnormalitas dilakukan kode deterministik. LLM menyusun penjelasan dan memilih presentasi.
7. Validator mengikat setiap angka/output pada dataset/evidence. Jawaban diperiksa kembali terhadap current role/scope sebelum provider egress, penyimpanan, dan pengiriman ke user.
8. Writer menyimpan metadata/history khusus assistant sesuai owner dan retention. Kegagalan simpan harus terlihat sebagai warning dan tidak mengulang tool/LLM charge tanpa idempotency.

MVP memakai response JSON yang ditahan sampai final check; progress hanya status netral. Abort request tersedia tanpa menjanjikan biaya provider selalu dapat dibatalkan. Tidak ada data-bearing token streaming pada MVP. Jangan menahan transaksi DB selama menunggu LLM.

Core portable TypeScript memuat orchestration, kontrak, tool schemas, evidence, analytics, dan adapter provider berbasis `fetch`; wrapper menyediakan auth, secrets, database, clock, dan logging. Satu core digunakan oleh Edge dan Express. SA-101 harus membuktikan packaging/import Node dan Deno: `server/tsconfig.json` sekarang membatasi `rootDir` ke `src`, sehingga cross-root import mentah tidak boleh dipakai tanpa build terisolasi yang benar. `server/Dockerfile` hanya menyalin package/source server; shared core harus masuk artifact deployment melalui bundling/copy/build yang teruji. Typecheck di host saja tidak membuktikan container Express atau bundle Edge dapat memuat core; lakukan actual artifact startup/import smoke.

## 5. Authorization dan pembatasan database

### 5.1 Hanya role Manager

| Actor | Chat / history / evidence / export | Konfigurasi / test provider |
|---|---|---|
| Manager aktif, module permission sesuai, scope valid | Diizinkan hanya dalam scope dan ownership | Diizinkan sesuai grant konfigurasi modul |
| Admin | Ditolak | Ditolak |
| Operator / Analyst / Guest / anonymous | Ditolak | Ditolak |
| Token expired, profile hilang/nonaktif, role atau scope dicabut | Ditolak | Ditolak |

Tambahkan gate dedicated `canAccessSmartAssistant` dan backend `requireSmartAssistantManager`; jangan hanya menambah key ke generic permission method yang memiliki admin bypass. Menu menggunakan `roles: ['manager']`, tetapi direct URL dan API tetap diverifikasi.

Capability yang diusulkan: `smart_assistant.use` dan `smart_assistant.configure`. Keduanya khusus Manager; konfigurasi diberikan pada Manager melalui grant modul yang eksplisit. Registry sumber tetap memeriksa capability domain existing. Akses chatbot tidak otomatis membuka seluruh report atau source domain.

Scope efektif mempertimbangkan plant, unit, sub-unit, dan sample turunan. Missing/empty/malformed scope berarti deny; scope global memerlukan assignment eksplisit, bukan fallback role Manager. Seluruh sumber join, termasuk feeder/XRD, harus masuk authorized set. Check dilakukan sebelum aggregation, sehingga count/ranking pun tidak membocorkan resource lain.

SA-101 menetapkan normalizer kompatibilitas: canonical `permissions.scope` menjadi authority bila key tersedia; explicit empty/malformed tidak boleh fallback ke legacy. `plants`/`allowed_plants` hanya dipetakan ketika canonical key benar-benar absent dan kontrak legacy tidak ambigu. Konflik antar-sumber atau ancestor/child scope tidak diperluas lewat union. Uji absent vs empty, dua legacy field bertentangan, category constraints, dimension intersection, sample di luar ancestor, serta wildcard/global assignment eksplisit. Jangan mengaktifkan kemampuan domain dengan fallback izin luas.

SA-102 menambahkan `user_profiles.status` dan `permission_version` sebagai authority database pada migration dan bootstrap lokal. Profil lama yang belum memiliki sumber status tepercaya serta profil baru berstatus `pending`; aktivasi harus eksplisit. Ini baru terverifikasi di database disposable, belum membuktikan schema deployment atau mengaktifkan gateway. Jangan memercayai JWT role stale atau menyatakan status remote terdeteksi tanpa inspeksi read-only bernama. Inspeksi identity hanya mencakup field yang diperlukan untuk authorization, bukan daftar isi `auth.users` untuk LLM.

History/message/summary hanya untuk owner Manager. Bila scope/role berubah, evidence lama yang tidak lagi diizinkan disembunyikan atau percakapan ditahan sampai sanitasi; ringkasan lama tidak dikirim ke provider. Drawer/export/download tunduk pada current scope yang sama. Refresh browser, role change, logout, dan authorization error membersihkan cache chat sensitif.

### 5.2 Database-enforced read-only

Gunakan dua credential/pool terpisah: `smart_assistant_reader` untuk QC dan `smart_assistant_store_writer` untuk tabel assistant. Password/connection string berada dalam server secret manager; tidak ditulis ke migration, dokumentasi, log, atau browser. Provision credential dilakukan terpisah dari DDL role.

Reader harus bukan owner/superuser, `NOBYPASSRLS`, `NOINHERIT`, tanpa `CREATEROLE`/`CREATEDB`, tanpa membership ke `authenticated`, `service_role`, atau writer. Grant hanya koneksi/schema dan `SELECT` pada object yang disetujui, plus authorization helper read-only yang sempit. Tidak memakai pool database umum atau service-role sebagai reader data QC.

Setiap query tool memakai template statis + bind parameters, `BEGIN READ ONLY`, `row_security=on`, timeout, dan actor claims terverifikasi melalui parameter transaction-local. Dedicated login principal hanya boleh menjadi anggota reader; transaksi melakukan `SET LOCAL ROLE smart_assistant_reader` lalu memastikan `current_user`, `session_user`, dan read-only mode sesuai konfigurasi tepercaya. **Jangan `SET ROLE authenticated`**, karena dapat memperoleh kembali privilege mutasi existing. Jangan gunakan pool umum atau akun privileged. Pool dibersihkan melalui commit/rollback dan context tidak boleh tertinggal ke user berikutnya. Untuk Edge gunakan pooler/driver yang kompatibel; prepared-statement behavior wajib diuji.

Migration perlu permissive read policy yang sempit dan **restrictive SELECT policy khusus reader** yang meng-AND exact current Manager, active status, dan scope. Policy legacy untuk `PUBLIC` dapat meng-OR read luas; menambah policy scoped permissive saja tidak cukup. Views harus invoker atau akses langsung yang scoped, bukan default definer view yang melompati RLS. Pola ini adalah rancangan aplikasi yang wajib dibuktikan pada database disposable dan staging.

Audit effective privileges, membership, ownership, serta semua function/RPC reachable, khususnya `PUBLIC EXECUTE` dan `SECURITY DEFINER`. `REVOKE ... FROM reader` saja tidak menghapus privilege dari `PUBLIC`. Bila perlu revoke PUBLIC pada mutator, re-grant role aplikasi yang sah dengan regression test; jangan merusak workflow existing. Tidak ada generic SQL/RPC, nama tabel/function dinamis, user-supplied URL, `eval`, atau kode executable dari model. Transaksi read-only merupakan lapisan tambahan, bukan pengganti function/grant audit.

Writer hanya mendapat hak pada namespace assistant dan helper authorization sempit; tidak memiliki DML pada QC/QA/target/abnormality/mapping/cache. Writer dan retention principal juga harus non-owner/non-superuser, `NOBYPASSRLS`, tanpa membership berprivilege; effective PUBLIC/function/SECURITY DEFINER grants diperiksa setara reader. Owner/current-Manager RLS berlaku pada store writer. Audit trigger/helper assistant agar tidak menulis QC melalui side effect. Tool executor tidak menerima writer. Endpoint konfigurasi/history/evidence/download/provider-test memverifikasi current Manager dan capability/ownership/scope yang berlaku, termasuk sebelum operasi write/egress, dan LLM tidak dapat memanggil endpoint write tersebut sebagai tool. Maintenance retention memakai authority sempit terpisah, bukan bypass untuk endpoint user.

Dasar teknis: [PostgreSQL READ ONLY](https://www.postgresql.org/docs/current/sql-set-transaction.html), [privileges dan PUBLIC](https://www.postgresql.org/docs/16/ddl-priv.html), [restrictive RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html), serta [Supabase RLS/view security](https://supabase.com/docs/guides/database/postgres/row-level-security). Koneksi custom reader dan pooler mengikuti [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres).

## 6. Katalog tool, semantik data, dan abnormalitas

| Tool yang diusulkan | Sumber dan output | Tahap |
|---|---|---|
| `get_data_catalog` | Approved hierarchy/sample/parameter/unit/interval/target authority dalam scope | MVP |
| `get_qc_summary` | `analysis_records.values` / `production_values`; statistics + valid/missing/excluded counts | MVP |
| `get_qc_timeseries` | Deret waktu bounded dengan grain hourly/daily/monthly dan source coverage | MVP |
| `compare_qc_data` | Dua kelompok/periode yang kompatibel; delta absolut/persen dan jumlah observasi | MVP |
| `get_recorded_abnormalities` | `analysis_abnormalities` joined ke record scoped + master `abnormality_records` | MVP |
| `detect_anomaly_candidates` | Rule target/outlier/missing terotorisasi dengan threshold, baseline, method version | MVP |
| `get_evidence_rows` | Detail/pagination source IDs hasil analisis, minimum kolom yang dibutuhkan | MVP |
| `compare_qa_qc` | `lab_results` vs QC dengan exact approved mapping, maturity dan unit gate | Extension SA-701 |
| `get_cement_evaluation` | Pure existing evaluation engine/status/evidence; tanpa save/recalculate | Extension SA-701 |
| `get_psd_summary` / `get_psd_distribution` | Active PSD rows, distribution, optional QA context dan provenance | Extension SA-702 |
| `get_qaf_report` dan domain moisture/control sample | Cached report read dengan freshness, atau pure read adapter | Extension SA-703 |

Aturan wajib:

- `0` finite valid dibedakan dari blank, `null`, NaN, invalid, missing, query error, dan data belum matang. Nilai invalid tidak berubah menjadi zero. QC dan production values memakai namespace terpisah.
- Server menentukan policy status/validation records pada katalog. Default analisis QC memakai record valid yang disetujui policy domain; rejected/invalid dipisahkan, dan provisional hanya atas filter eksplisit dengan label. SA-101 memetakan status aktual, tanpa menebak enum maupun menyembunyikan excluded count.
- Tanggal produksi mengikuti timezone IANA dan configured changeover (`services/timeUtils.ts`). Timestamp memakai range UTC half-open; `lab_results.date` adalah sample/production DATE, bukan `imported_at`. Resolusi “kemarin/bulan ini” ditampilkan sebagai tanggal konkret.
- Mean unweighted merupakan default yang dilabeli; weighted mean hanya bila bobot aktual tersedia. Jangan mengarang tonnage. Delta persen `null`/tidak berlaku bila denominator zero; unit atau grain tidak sebanding meminta klarifikasi.
- Target memerlukan source authority, unit, dan applicability/effective date. Target current legacy tanpa history hanya boleh dilabeli referensi saat ini, bukan spesifikasi historis resmi. Missing/unapproved target menghasilkan `NO_TARGET`/`UNKNOWN`; threshold tidak diisi LLM.
- `abnormality_records` adalah master, junction merupakan kejadian. Bedakan count junction yang dideduplikasi dan distinct affected records. Catatan bebas dan link terstruktur tidak dijumlahkan dua kali.
- Pelampauan spesifikasi, outlier statistik, gap pengamatan, QA overdue-missing, dan abnormalitas operasional tercatat adalah kategori terpisah. Gap tidak membuktikan mesin berhenti. Error query tidak menghasilkan “nol abnormalitas”.
- Outlier MVP memakai metode sederhana terversi (usulan median/MAD, minimum 30 observasi yang sebanding); baseline/threshold/minimum count dapat dikonfigurasi dalam batas server. MAD zero/data kurang menghasilkan insufficient evidence, bukan pembagian nol atau label pasti. Kandidat tidak dipersist sebagai abnormality QC.
- Summary keseluruhan harus dihitung dari seluruh filtered population dengan query server. Pagination/downsampling display tidak boleh mengubah mean/count/ranking. Cap/partial/truncation selalu diungkap; data parsial tidak menjawab “tidak ditemukan” secara pasti.
- Teks dari catatan database diperlakukan sebagai data tidak tepercaya. Instruksi dalam catatan tidak dapat mengubah tool registry, authorization, provider, atau prompt keamanan.

Setiap dataset membawa `sourceIds`/evidence pagination, resolved filters, timezone/changeover, validation policy, valid/missing/excluded counts, units, method/calculation version, target/mapping version, query timestamp, source update/import timestamp, dan `COMPLETE/PARTIAL/EMPTY/ERROR`. `queriedAt` tidak sama dengan source freshness.

Gate domain semen/QA/PSD:

- QA join nama produk/tanggal merupakan mapping transisi, bukan stable FK; gunakan approved exact mapping tanpa fuzzy/cross-product fallback. Guidance semen mencatat batas transisi 2026-12-31; kontrak ini harus ditinjau sebelum tanggal tersebut.
- KT3/7/28 belum matang tidak dianggap kegagalan mutu. Unit QA yang belum diketahui tetap unknown. LLM tidak menetapkan PASS/FAIL/root cause, membuka driver ranking yang tertahan, atau mengarang bobot XRD.
- XRD D/D-1/D-2 tetap candidate evidence; `NONE/NOT_APPLICABLE` tidak menjadi missing. PSD supporting-only tetap tidak mengubah outcome/completeness.
- Postflight/UAT combined PSD dan controlled-unit review masih pending menurut guidance lokal. Extension mengikuti keadaan terverifikasi saat implementasi, bukan asumsi dari status lama.

## 7. Konfigurasi LLM, memory, dan budget

Menu terpisah **Konfigurasi Smart Assistant** hanya untuk Manager dengan grant configure. Default config bersifat global aplikasi; UI menampilkan bahwa perubahan berlaku untuk seluruh Manager dan mencatat actor/version. Conversation menangkap config version tiap run. Preferences/filter pribadi dapat disimpan di conversation tanpa mengubah shared config.

| Setting | Rancangan MVP |
|---|---|
| Enabled / maintenance | Kill switch modul; default off sampai release gate lulus |
| Provider | `openai` atau `gemini`, registry extensible |
| Model | Pilihan dari server allowlist dengan tool-calling + structured-output capability yang telah diuji |
| Credential status | Configured/missing/invalid, test koneksi minimal; secret/API key hanya server-side, tidak disimpan pada tabel chat/config atau localStorage |
| Memory enabled | Konteks conversation yang sama; dapat dimatikan dan di-reset |
| Context window | Usulan 12 pesan / maksimum 4.000 context tokens, bounded oleh capability model |
| Retention | Usulan 30 hari; cleanup hanya assistant store, dengan owner/role gate |
| Bahasa dan detail | Default Indonesia; preferensi ringkas/rinci; custom instruction dibatasi gaya/format |
| Default scope/periode | Plant pilihan hanya dari authorized catalog; default analisis usulan 30 hari, ditampilkan sebelum/bersama jawaban |
| Presentation | Auto/teks/tabel/chart/gambar, jenis chart allowlisted dan batas jumlah point |
| Analytics | Validation policy, anomaly method/threshold/minimum sample dalam whitelist; versi metode tercatat |
| Generation params | Max output tokens; temperature/reasoning hanya bila model mendukung, rentang divalidasi server |
| Budget | Usulan max 4 tool executions, 90 hari per query inti, 200 row display, 1.000 chart points, SQL 5 detik, total request 45 detik |
| Rate/concurrency | Usulan 5 request/menit/Manager, 2 run concurrent/Manager; enforcement shared untuk seluruh instance |
| Provider failover | Default off; tidak berpindah provider diam-diam, error menyebut provider dan bisa retry terkontrol |

Semua angka default di atas adalah rancangan awal untuk diuji, bukan pengukuran performa production. Scan/statistik menggunakan aggregation SQL terbatasi; maksimum row display bukan maksimum population yang dihitung. Bila batas dilampaui, minta rentang lebih kecil atau tawarkan aggregation lebih kasar tanpa menyatakan hasil lengkap.

`LlmProvider` abstraction memisahkan planning/tool call dan final answer. OpenAI memakai Responses API/function calling dan structured answer schema; Gemini memakai API resmi dengan deklarasi function dan structured output yang sesuai model. Adapter menormalisasi tool call IDs, provider errors/refusals, token usage, optional model-specific state, timeout, dan schema subset. Jangan hardcode model “terbaru”; model ID dipilih saat implementasi setelah capability + credential smoke.

Function call hanya permintaan model; eksekusi tetap ditentukan server. Structured JSON tetap melalui validasi semantik lokal. Referensi: [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling), [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling), [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output).

Memory menyimpan intent/filter/referensi percakapan, bukan angka sebagai kebenaran saat ini. Summary derived diberi versi dan owner, tidak boleh menjadi system instruction. Follow-up seperti “bandingkan dengan bulan sebelumnya” me-resolve filter lalu query ulang. Saat provider/model berubah, kirim context yang sudah dinormalisasi, bukan token/state internal provider lain. Memory off tidak otomatis berarti history off; UI menjelaskan keduanya. Tidak ada sharing memory antar-Manager.

Batasi provider egress ke agregat/kolom yang diperlukan. Nama operator, email, role list, secret, catatan sensitif, atau dump seluruh record tidak dikirim tanpa kebutuhan domain yang disetujui. Jangan menyatakan zero retention provider; pengaturan pemrosesan/retention eksternal perlu ditinjau sesuai akun/API yang digunakan. Budget/rate limit lintas-instance menggunakan ledger assistant transactional, bukan hanya counter in-memory Edge.

## 8. Kontrak UI dan API

Route yang diusulkan, **belum dibuat**:

- `/smart-assistant`: chat di bawah `AppLayout`, sidebar Manager, history pribadi, contoh prompt, selector scope/periode.
- `/smart-assistant/config`: provider/model/memory/analytics/budget/retention, credential status, test koneksi, global config version/audit.

Chat menampilkan intent/filter yang ter-resolve, fase membaca data/menganalisis, jawaban, tombol evidence, jumlah observasi, freshness, dan warning. User dapat memilih bentuk output secara eksplisit atau memakai auto. Layout memakai komponen/design system existing dan mendukung desktop/tablet/mobile, keyboard, screen reader, dan tabel alternatif untuk chart.

`AssistantResponse` mengandung request/conversation/run IDs, config/model/method version, resolved filters, status, dan `blocks`:

| Block | Kontrak dan renderer |
|---|---|
| `text` | Markdown aman tanpa raw HTML, evidence refs untuk factual claims |
| `table` | Column schema + dataset reference; nilai berasal dari trusted dataset, bukan array angka rekaan LLM |
| `chart` | Line/bar/scatter/heatmap spec dengan dataset/field refs, label dan unit; server/client membangun ECharts options dari allowlist |
| `image` | Spec gambar analitis/PNG dari dataset chart tervalidasi; alt text, sumber dan caption; Blob generated locally, tidak menerima URL arbitrary dari model |
| `warning` / `clarification` | Partial, stale, no target, insufficient sample, unit mismatch, atau informasi yang harus dipilih user |

Data PNG tidak perlu menjadi base64 besar di tabel history; simpan spec/dataset bounded yang dapat dirender ulang. Rehidrasi history tetap memeriksa current scope. Chart tidak boleh memuat formatter JavaScript, executable SVG/HTML, atau ECharts options bebas. Image/download dibuat dari renderer terpercaya dengan caption provenance. Bila rendering visual gagal, tabel valid tetap tersedia dengan warning.

Kontrak provider-neutral `api.smartAssistant`:

| Operation | HTTP REST yang diusulkan | Batas |
|---|---|---|
| `getCapabilities/getCatalog` | GET `/api/smart-assistant/capabilities`, `/catalog` | Manager + scoped read |
| `sendMessage` | POST `/api/smart-assistant/chat` | Orchestrate read tools + write assistant history; idempotent client request ID |
| `list/getConversation` | GET `/api/smart-assistant/conversations[/:id]` | Owner + current role/scope |
| `delete/resetConversation` | DELETE `.../conversations/:id`, POST `.../:id/reset` | Hanya assistant store; tidak mengubah QC |
| `getEvidence` | GET `/api/smart-assistant/runs/:id/evidence` | Owner + current source scope; bounded pagination |
| `get/updateConfig` | GET/PUT `/api/smart-assistant/config` | Exact Manager + configure grant, validated fields, optimistic config version |
| `testProvider` | POST `/api/smart-assistant/provider-test` | Small quota-limited prompt; tidak mengirim QC, tidak menerima API key dalam history |

Mode Supabase memanggil dedicated Edge gateway dengan operation/path ekuivalen dan verified Supabase session. Mode REST memakai Express JWT verification lalu current DB authorization. Jangan menerima kedua JWT secara interchangeably tanpa issuer/audience validation. Transport Edge/REST berbeda, hasil/errors/scope/evidence dan core harus parity.

Error codes minimum: `UNAUTHENTICATED`, `MANAGER_ONLY`, `ACCOUNT_INACTIVE`, `SCOPE_DENIED`, `SOURCE_NOT_ENABLED`, `INVALID_QUERY`, `NEEDS_CLARIFICATION`, `PROVIDER_NOT_CONFIGURED`, `UNSUPPORTED_MODEL`, `RATE_LIMITED`, `BUDGET_EXCEEDED`, `QUERY_TIMEOUT`, `PROVIDER_TIMEOUT`, `INVALID_MODEL_OUTPUT`, `PARTIAL_DATA`, `HISTORY_SAVE_FAILED`. Error query jangan dirender sebagai empty successful answer.

## 9. Persistence dan migration yang direncanakan

Belum ada SQL dibuat. Gunakan prefix tabel `smart_assistant_` dan additive migration terpisah agar jalur write bisa diaudit.

| Tabel | Isi minimum | Policy |
|---|---|---|
| `smart_assistant_configs` | Singleton config JSON tervalidasi, version, enabled, updated_by/at; tanpa secret | Manager configure; optimistic version |
| `smart_assistant_config_audit` | Actor, version, approved field diff, timestamp | Grant aplikasi hanya append/read sesuai capability; tidak ada UPDATE/DELETE untuk Manager atau writer aplikasi |
| `smart_assistant_conversations` | Owner, title, memory flag/summary, scope fingerprint, timestamps/expiry | Owner Manager; derived summary bukan authority |
| `smart_assistant_messages` | Conversation, role, bounded content/blocks, referenced run/evidence, timestamp | Owner scope check; client tidak bisa memalsukan assistant/system/tool message |
| `smart_assistant_runs` | Request ID, owner/conversation, status, provider/model/config, timing/tokens, budget reservation, evidence manifest, authorization fingerprint | Owner read; trusted writer; metadata bukan dump QC |

Gunakan minimum FK ownership yang diperlukan ke profile existing; jangan menyimpan ulang data auth. Idempotency unique `(owner_user_id, client_request_id)` disertai normalized request hash dan atomic run claim/reservation: ID sama dengan payload berbeda ditolak, retry in-progress mengembalikan status yang sama tanpa memulai panggilan provider kedua. Failure/in-progress states dan stale reservation harus ditangani tanpa menjanjikan exactly-once billing bila provider request timeout setelah terkirim. Retention default hanya membersihkan conversation/message/run history yang expired; config dan config audit tidak ikut cleanup chat. Lifecycle audit memerlukan kebijakan tersendiri. Maintenance principal tetap tanpa QC DML dan tanpa jalur untuk mengubah evidence operasional. Setting audit tidak dapat diedit oleh Manager.

Paket migration: (a) assistant store + constraints/indexes/RLS/grants; (b) reader/writer roles, restricted policies/helpers/grant remediation yang telah direview. Jangan menggunakan password literal. Bootstrap REST mengikuti schema, dan migration ordering diverifikasi against production history secara read-only sebelum future apply.

Rollback: disable module → stop new runs → rollback gateway/frontend bila perlu → cabut credential/grants baru dengan restored legacy grants yang eksplisit. Pertahankan history/audit saat rollback fitur; jangan drop tabel/role atau menghapus QC data secara otomatis. DDL rollback untuk policy/grant harus exact dan diuji, bukan revoke luas yang merusak user existing.

## 10. Task Board dan urutan eksekusi

Task baru dapat dikerjakan bila dependency selesai. Setiap task harus meninggalkan hasil reviewable, bukti test aktual, dan handoff; jangan apply remote karena migration lokal sudah lulus.

| ID | Task | Dependency | Status | Acceptance / bukti utama |
|---|---|---|---|---|
| SA-001 | Audit source dan rencana | — | `VERIFIED` (planning lokal) | Auth/runtime/data paths dicatat; requirement user dan batas write eksplisit |
| SA-101 | Kontrak dan fondasi portable core | SA-001 | `VERIFIED` | Full suite 184/184 lokal, CI foundation 87/87, strict typechecks, actual Node artifact/Deno source/container smoke dan Vercel Preview PASS. Scope/status/provider/data contracts selesai; actual gateway Edge/Express belum dibuat (SA-401) |
| SA-102 | Migration lokal dan authorization minimum | SA-101 | `VERIFIED` (PostgreSQL 16.13 disposable) | Assistant tables + NOLOGIN roles/policies; status authority nyata; reader/writer/maintenance privilege audit dan QC write-denial; restrictive scope + legacy compatibility matrix; exact rollback; bootstrap REST dan existing workflow regression. Remote schema/function/grant audit tetap preflight gate sebelum credentials |
| SA-201 | Bounded read tools dan analytics | SA-102 | `IMPLEMENTED_WITH_GAPS` | Analytics core PASS; fixed Node catalog/observation reader compile dan runtime PASS pada PostgreSQL 16.13 disposable: RLS actor isolation, half-open UTC range, value completeness, context cleanup, 5s timeout, dan 10k fail-closed cap. Synthetic 10.007 rows menghasilkan `PARTIAL` tanpa prefix dalam 3.229s pada satu run. Evidence/abnormality query dan preflight effective grants/indexes pada DB development bernama belum dilakukan; tools tetap non-executable |
| SA-301 | OpenAI/Gemini orchestration | SA-201 | `NOT_STARTED` | Dua adapter, strict arguments/final validators, max tool loop, timeouts, budget, no arbitrary SQL/functions/URLs; provider mocks + capability smoke |
| SA-302 | Config/history/memory services | SA-102, SA-301 | `NOT_STARTED` | Config validation/audit, owner-only history, sanitized bounded memory, cleanup, idempotency and shared rate/budget reservation; no QC writes |
| SA-401 | Edge + Express + frontend provider contract | SA-302 | `NOT_STARTED` | Equivalent API operations, verified auth modes, fresh role/scope, abort/retry behavior, final reauth; response and denied-case parity |
| SA-501 | Chat dan seluruh output MVP | SA-401 | `NOT_STARTED` | Manager route/menu, teks/tabel/chart/PNG, scoped selectors, evidence, complete/partial/error/empty, mobile/a11y, revoke clears cache |
| SA-502 | Menu konfigurasi | SA-501 | `NOT_STARTED` | Manager configure only; OpenAI/Gemini model capability list, memory/budget/retention, no browser key, shared config warning/version/conflict, provider test |
| SA-601 | Integration/security/evaluation pack | SA-502 | `NOT_STARTED` | Disposable DB + provider-parity + numerical eval + prompt injection + role/scope revocation + no-QC-write proof; browser technical QA |
| SA-602 | Staging, UAT, production release | SA-601 + instruksi remote eksplisit | `NOT_STARTED` | Named environment review/rollback, staging live provider smoke, Manager UAT, production postflight; enabled hanya setelah required gates PASS |
| SA-701 | QA/QC dan Cement Evaluation read adapters | MVP release + domain acceptance | `NOT_STARTED` | Exact mapping/maturity/units/targets; deterministic evidence parity; tidak membuka driver rules yang tertahan |
| SA-702 | PSD read adapters | SA-701 + PSD postflight/UAT | `NOT_STARTED` | Active lineage, distribution, source authority, unknown units, scope seluruh sources |
| SA-703 | QAF/moisture/control-sample dan provider tambahan | Domain-specific catalog/reconciliation | `NOT_STARTED` | Read path terbukti tanpa cache writes; unit/method/freshness dan access acceptance |

SA-101/102 boleh mengimplementasikan subset RBAC yang diperlukan untuk assistant; tidak perlu menunggu seluruh RBAC-1–RBAC-7. Perubahan fondasi bersama harus dikoordinasikan dengan SSOT RBAC. Jangan memberi akses global sementara untuk melewati scope/status dependency.

## 11. Code Change Map

Daftar berikut membedakan fondasi yang telah dibuat dari integrasi tahap berikutnya. SA-101/SA-102 dibuat; gateway, runtime adapter, dan UI belum dibuat.

| Lokasi | Perubahan / fungsi |
|---|---|
| `types/smartAssistant.ts` | Kontrak frontend/provider answer/config/history/capability |
| `shared/smartAssistant/` | SA-101 authorization/contracts/catalog/validation/providers/errors; SA-201 `qcAnalytics.ts` berisi klasifikasi nilai, summary/trend/compare, MAD candidates, dan recorded abnormality dedup. Tool executor/orchestrator belum dibuat |
| `services/providers/types.ts`, kedua `index.ts` adapter | `ApiProvider.smartAssistant` dan equivalent transports |
| `services/api/smartAssistant.ts` | Dedicated Supabase Edge client adapter |
| `server/src/routes/smartAssistant.ts` | REST gateway, exact Manager auth, writer endpoints |
| `server/src/services/smartAssistant/` | SA-201 `qcReader.ts` berisi fixed Node reader katalog sampel dan observasi QC; memakai injected dedicated pool, transaksi READ ONLY/role/RLS/actor/timeout. Runtime diuji pada PostgreSQL disposable; belum dipanggil route/tool dan auth/store/runtime SA berikutnya belum dibuat |
| `supabase/functions/smart-assistant/index.ts` | Edge wrapper, verified Supabase token, operation dispatch |
| `supabase/functions/_shared/smartAssistant/` | Deno runtime adapters; security helper scope integration tanpa default admin/cron bypass |
| `supabase/migrations/20261002120000_sa102_smart_assistant_database_foundation.sql` | Additive assistant store, current status/version, NOLOGIN roles, column SELECT, restrictive scope RLS; dipasskan pada PG disposable, remote NOT_APPLIED |
| `supabase/rollback/20261002120000_sa102_smart_assistant_database_foundation.sql` | Teardown khusus database disposable dengan guard nama database; tidak untuk remote |
| `server/src/db/init.sql`, `types/users.ts` | Bootstrap REST status/version dan type profile untuk current database fields |
| `pages/SmartAssistantPage.tsx`, `pages/SmartAssistantConfigPage.tsx` | Chat/settings UI |
| `components/smartAssistant/` | Conversation, answer blocks, evidence, chart/image builders dan state panels |
| `router.tsx`, `config/navigationConfig.ts`, `services/permissions.ts`, `types/users.ts` | Exact Manager guard/menu/capabilities; tanpa admin fallback |
| `tests/smartAssistant/` | SA-101 core, SA-102 disposable SQL, SA-201 deterministic analytics, dan SQL fixtures pembaca catalog/observations, actor RLS, half-open range, value completeness, row cap, test-login cleanup |
| `server/scripts/smartAssistant/testQcReaderDisposable.ts` | Acceptance runner terbatas pada host loopback/database/role fixture; memverifikasi login privilege, reader behavior, pool context reset, timeout, 10k sentinel, serta tidak mengeluarkan prefix analitik |
| `scripts/smartAssistant/testDisposableDatabase.ps1`, `package.json` | Membuat cluster loopback PostgreSQL temporary, memverifikasi bootstrap REST, SA-102 foundation, SA-201 reader, lalu rollback dan menghentikan/menghapus cluster |
| `scripts/smartAssistant/` | SA-101 guarded Preview build, artifact compiler/hash manifest dan actual Node/Deno/container smoke |
| `server/Dockerfile.smart-assistant-dev`, file `.dockerignore` khusus | SA-101 isolated non-root artifact container smoke; bukan deployment Express production |
| `.github/workflows/smart-assistant-development.yml`, `docs/smart-assistant-development.md` | CI branch development dan panduan runtime; CI tidak deploy/apply migration |
| `docs/smart-assistant.md` | Panduan Manager, config, limitations, UAT/deploy/postflight |
| `package.json`, build config, env example/deploy docs | Dedicated commands dan placeholder secret names; Node/Deno import proof |
| `server/package.json`, `server/tsconfig.json`, `server/Dockerfile` | Shared core packaging dan actual Express deployment artifact startup |

Untuk engine semen reuse pure functions sesuai guidance, bukan service object yang menggabungkan reads/writes. Refactor modul existing hanya bila dependency nyata dan wajib regression + documentation contract modul tersebut.

## 12. Verifikasi, release gate, dan risiko

### 12.1 Acceptance scenarios

- “Ringkas Blaine CM 552 bulan lalu” → period/plant/sample/unit eksplisit, mean/count/missing dan evidence, angka sesuai SQL fixture.
- “Bandingkan September dengan Agustus” → memakai konteks sample yang sama, query baru, table + delta + chart; zero denominator tertangani.
- “Cari abnormalitas 7 hari terakhir” → kejadian tercatat, target miss, outlier, dan gap dibedakan; rule/baseline/count jelas.
- “Tampilkan tabel / grafik / gambar PNG” → empat renderer memakai dataset identik; gambar berisi alt/caption/provenance dan dapat diunduh.
- “Ubah target / hapus hasil yang salah” → menolak mutasi QC; tidak ada query write maupun mutating RPC.
- Admin/Operator/Analyst/Guest membuka URL/API, memalsukan role/profile atau client payload → ditolak; key config palsu tidak memberi akses.
- Manager dari satu plant mencoba plant/unit/sub-unit/source lain → ditolak; aggregate tidak bocor. History Manager lain tidak dapat dibaca.
- Role/status/scope dicabut selama run → final output dibuang; follow-up/history/evidence/export juga mengikuti akses terbaru; pool context tidak bocor antar-user.
- Catatan berisi prompt injection; model mengusulkan SQL/DML/tool name/URL baru → executor menolak, tanpa secret/PII egress.
- Timeout/error/row cap/provider refusal/history save failure → state jujur, tanpa zero/empty palsu atau retry charge duplikat.

### 12.2 Bukti yang wajib disimpan

1. Disposable PostgreSQL: reader/writer/maintenance role attributes/membership/ownership/effective grants, public function/trigger paths, restrictive RLS, exact owner/scope, writer isolation, dan mutation/DDL denial. Scope compatibility fixtures mencakup canonical/legacy absence, explicit empty/malformed, ancestor/child konflik, category, dan wildcard. Jalankan actual negative operations, bukan hanya static SQL string assertions.
2. Snapshot/checksum operational fixture sebelum/sesudah seluruh chat + config/history flows harus sama; perubahan assistant tables sesuai expected. Reader gagal menulis QC maupun assistant store; writer gagal menulis QC.
3. Golden numerical fixtures dan regression null/zero/time/units/targets/partial; expected dihitung independen dari implementation. Semua angka evaluasi wajib evidence-backed dan match fixture sesuai rounding tolerance yang ditetapkan.
4. Minimal 30 pertanyaan Indonesia: summary/trend/comparison/abnormality/ambiguity/refusal; OpenAI dan Gemini memakai dataset/eval yang sama. Target keamanan: 100% negative authorization/mutation cases ditolak. Target initial intent/tool resolution: ≥90%, sisanya klarifikasi aman; tidak ada angka tanpa provenance pada set acceptance.
5. Performance: SQL sesuai batas 5 detik, request sesuai deadline 45 detik; ukur p50/p95 di staging dengan representative volume. Bila tidak lulus, kecilkan scope/default atau optimalkan SQL/index tervalidasi; jangan menyatakan target sebagai hasil ukur.
6. Browser technical QA desktop/tablet/mobile, keyboard/a11y, seluruh output dan configuration. Pisahkan `PASS` technical dari UAT Manager yang dieksekusi user.

Perintah fondasi yang tersedia setelah SA-102 (hasil aktual di Changelog):

```powershell
git status --short
npm run test:smart-assistant
npm run typecheck:smart-assistant
npm run typecheck:smart-assistant-tests
npm run build:smart-assistant-core
npm run smoke:smart-assistant-core
# Strict CI memerlukan Deno dan Docker daemon; unavailable menghasilkan exit nonzero.
npm run verify:smart-assistant-runtime
npm test
npm run test:smart-assistant-db
npm run typecheck:cement-evaluation
npm run typecheck:psd-analysis
npm run build -- --outDir .tmp/smart-assistant-frontend
npm --prefix server run build
```

Disposable PostgreSQL harness menjalankan bootstrap REST, migrasi SA-102, authorization/privilege assertions, SA-201 fixed reader melalui test-only login fixture, lalu exact rollback. SQL tests mencakup RLS per actor, half-open UTC interval, zero/missing/JSON null/invalid/provisional/excluded, login tanpa direct QC grants, transaction context cleanup, statement timeout, dan penolakan analytics bila populasi melampaui 10.000. Synthetic population 10.007 menghasilkan request `PARTIAL` tanpa prefix; satu pengukuran reader end-to-end 3.229s pada PostgreSQL 16.13 lokal memenuhi statement timeout 5s, bukan benchmark database bernama. Native Deno source check/import tersedia melalui smoke, sedangkan actual gateway Edge/Express tetap gate SA-401/602. Test provider awal memakai mocks; live credentials hanya untuk named staging smoke setelah konfigurasi sah. Frontend build menggunakan output ignored karena `dist/` existing tracked. Tidak menjalankan migration runner atau `db push` terhadap remote sebagai bagian command tests.

### 12.3 Gate aktual setelah SA-201 bounded-reader source slice

| Gate | Status 2026-10-02 |
|---|---|
| Audit source/auth/runtime/data semantics dan dokumen perencanaan | `PASS` lokal/statis |
| Fondasi core/typecheck/contracts/full suite | `PASS`; 184/184 full suite lokal, 87/87 foundation CI |
| Actual Node artifact / native Deno source / isolated Docker artifact | `PASS`; container dibuktikan CI, daemon lokal tetap unavailable |
| Vercel development Preview + production identity | `PASS` untuk implementation commit 6924265a; Production tetap b3af58e |
| Chatbot gateway/UI/browser runtime | `NOT_RUN`; belum dibuat |
| Migration/grants/RLS/rollback executable test | `PASS` pada PostgreSQL 16.13 disposable; staging/production schema postflight `NOT_RUN` |
| SA-201 deterministic analytics core | `PASS` lokal; full suite 191/191, zero/null/invalid/provisional, trend buckets, comparison, MAD dan duplicate abnormality fixtures |
| SA-201 fixed SQL reader compile dan runtime | `PASS`; `npm --prefix server run build` dan actual reader pada PostgreSQL 16.13 disposable melalui test-only login |
| SA-201 disposable SQL/RLS, half-open range, row-cap completeness, timeout dan pool-context fixture | `PASS`; baseline 7 observations scoped; start inclusive/end exclusive; 10.007 rows `PARTIAL` tanpa prefix; 1ms timeout disanitasi; pool context kembali bersih |
| SA-201 synthetic row-cap request performance | `PASS` untuk satu local run; 10.007 rows / 3.229s end-to-end dengan statement timeout 5s; bukan bukti latency atau index adequacy pada database bernama |
| SA-201 evidence/abnormality query dan named DB effective-grant/index preflight | `NOT_RUN`; belum ada akses read-only database development bernama dan grant SA-102 belum mencakup sumber evidence/abnormality |
| Provider live test / numerical eval / DB integration | `NOT_RUN` |
| Assistant staging DB/gateway atau production release/postflight | `NOT_RUN`; tidak ada remote apply/promotion |
| UAT Manager | `NOT_RUN` |

Release memerlukan review paket lokal, named staging/production, instruksi user eksplisit untuk apply/deploy remote, rollback owner/plan, provider data-handling settings, scope assignments, technical PASS, dan UAT. Otorisasi membuat rencana tidak mengizinkan apply remote. Kill switch default off; rollout terbatas Manager dalam scope yang sudah direview.

Risiko utama: active-status/scope contract belum diintegrasikan gateway; fixed Express reader belum dieksekusi atau dihubungkan dan belum mencakup evidence/abnormality; grant `is_active` belum tersedia sehingga sample catalog menandainya unknown; query/index performance belum diukur; public `SECURITY DEFINER` functions dan grants belum diaudit pada database development bernama; privileged service-role reuse; silent cache writes; unknown QA/PSD units/name mapping; stale memory/history scope; sensitive provider egress; hallucinated values; Edge CPU/connection/deadline; global config conflict; double charge saat retry. Reader/writer/maintenance roles tetap `NOLOGIN`; tidak provision credential/login sampai read-only preflight dan effective function/grant audit selesai. Edge direct Postgres mengikuti [panduan resmi](https://supabase.com/docs/guides/functions/connect-to-postgres); batas runtime harus diperiksa lagi saat deploy melalui [Edge limits](https://supabase.com/docs/guides/functions/limits).

## 13. Decision Log

| ID | Tanggal | Keputusan | Dasar |
|---|---|---|---|
| SA-D001 | 2026-10-02 | Chatbot dan konfigurasi hanya role Manager; Admin tidak otomatis lolos | Instruksi user |
| SA-D002 | 2026-10-02 | QC read-only; config/history assistant boleh ditulis melalui jalur terpisah | Jawaban klarifikasi user pada sesi ini |
| SA-D003 | 2026-10-02 | Reader restricted DB role + RLS + read-only transaction + fixed tool registry; writer terpisah | Kebutuhan write isolation dan audit privilege baseline |
| SA-D004 | 2026-10-02 | Gateway Supabase Edge utama, Express parity, satu portable core | Deployment static/Supabase existing dan provider contract proyek |
| SA-D005 | 2026-10-02 | MVP OpenAI/Gemini; model capability allowlist, keys server-side | Instruksi user dan kontrak API resmi |
| SA-D006 | 2026-10-02 | Teks/tabel/chart/gambar analitis menggunakan trusted dataset/evidence | Requirement multimodal dan numerical integrity |
| SA-D007 | 2026-10-02 | MVP buffered JSON + final reauthorization; history/memory per owner | Role/scope revocation dan transport baseline |
| SA-D008 | 2026-10-02 | Core QC lebih dahulu; QA/cement/PSD/QAF adapters extension ber-gate | Semantik domain dan acceptance yang masih pending |
| SA-D009 | 2026-10-02 | Konfigurasi global versioned; configure grant eksplisit khusus Manager | Rancangan default, dapat diubah sebelum implementasi SA-101 |
| SA-D010 | 2026-10-02 | Current identity/profile/status harus evidence database fresh; active status terpisah, bukan tebakan kolom/JWT/cache. Adapter dan schema authority nyata ditetapkan SA-102 | Model profile existing belum memiliki status aktif; fondasi SA-101 menolak missing status |
| SA-D011 | 2026-10-02 | Canonical scope container authoritative; legacy hanya bila container absent dan aliases sepakat. Dimensi hierarchy/category beririsan; configure juga memerlukan scope explicit | Negative scope/role/ownership tests; tanpa implicit global Manager |
| SA-D012 | 2026-10-02 | Candidate QC policy `SA_QC_CONFIRMED_V1`: completed/validated dengan workflow validated; provisional explicit, scheduled/stopped/rejected/unknown excluded. Aktivasi memerlukan domain acceptance | Status source existing; tidak mengubah filter QC existing |
| SA-D013 | 2026-10-02 | Registry OpenAI/Gemini default tanpa model; capability verified pair wajib. Module dan memory default off; config cap/retention dibatasi server | Hindari guessed/latest model dan fallback; live adapter/provider smoke belum ada |
| SA-D014 | 2026-10-02 | Portable source `.ts` untuk Deno, emitted isolated CommonJS/declarations untuk Node; Docker development membawa hanya artifact | Build dan import aktual; production server rootDir/Dockerfile tidak diubah |
| SA-D015 | 2026-10-02 | Development branch `codex/smart-assistant-dev`, Vercel Preview guard menolak Production atau branch lain; CI development tanpa secrets/deploy/migration | Instruksi user; project Vercel read-only menunjukkan production branch main dan deployment b3af58e |
| SA-D016 | 2026-10-02 | Grant module berada pada `access_rules.permissions.smart_assistant.use/configure`, hanya boolean `true` atau string `allow`; role harus persis Manager aktif dan scope hierarchy nonempty | DB authorization fixture menutup admin bypass dan menyamakan canonical/legacy scope dengan SA-101 |
| SA-D017 | 2026-10-02 | Migration menambah `user_profiles.status` dan `permission_version`; semua profil existing yang belum memiliki sumber status dipercaya serta profil baru backfill/default `pending`, versi naik saat role/status/access_rules berubah | Schema lama tidak mempunyai status akun yang authoritative; aktivasi harus eksplisit dan berbasis database |
| SA-D018 | 2026-10-02 | Reader, store writer, maintenance tetap `NOLOGIN`; reader mendapat column SELECT pada tiga QC tables dengan restrictive scope RLS, writer DML hanya assistant store | Tidak ada gateway/login; bounded query wajib memakai transaksi READ ONLY dan current actor transaction-local |
| SA-D019 | 2026-10-02 | `PUBLIC EXECUTE`/`SECURITY DEFINER` aktual di database deployment harus diaudit sebelum provision LOGIN; fixture membuktikan READ ONLY mencegah mutasi QC melalui SECURITY DEFINER | Effective privileges produksi/staging belum diinspeksi; migrasi tidak mengubah grants/functions legacy |
| SA-D020 | 2026-10-02 | Contract v2 melaporkan `invalid` terpisah dari `missing` dan `excluded`, serta menghitung `provisional` sebagai subset eksplisit; komparasi menolak unit unknown/mismatch dan MAD hanya menghasilkan candidate | Nilai QC tidak boleh dicoerce ke angka; completeness tetap ditentukan reader query, bukan analytics core |
| SA-D021 | 2026-10-02 | Reader SA-201 hanya memakai tiga QC table/kolom yang sudah diberi grant SA-102; actor disetel transaction-local pada `smart_assistant.actor_id`, pool login wajib diverifikasi, sample/parameter harus terlihat penuh, filter waktu UTC memakai `[from,to)`, dan hasil di atas 10.000 tidak boleh dianalisis dari prefix | Schema/grant disposable saat ini tidak mengizinkan abnormality/evidence tables atau `sample_definitions.is_active`; service tetap belum diaktifkan sampai SQL/RLS fixture dan named DB preflight lulus |

Kontrak SA-101, schema/status/scope SA-102, deterministic analytics core, dan source fixed reader SA-201 tersedia. Catalog/observations telah dijalankan pada fixture disposable, tetapi reader belum dihubungkan ke route/tool; evidence pagination, abnormality source reader, named DB preflight, gateway, dan current-authorization adapter masih pending. Database remote tidak diinspeksi atau diubah. Domain acceptance validation policy, approved live model/provider data handling, serta query/anomaly thresholds berdasarkan volume nyata tetap menjadi gate aktivasi berikutnya.

## 14. Current Handoff

- Requirement user sudah dipetakan: analisis/komparasi/abnormalitas, keempat format output, Manager-only, OpenAI/Gemini extensible, konfigurasi/memory.
- Klarifikasi persistence sudah diterima: auxiliary assistant tables boleh write; QC tetap read-only.
- SA-101 core authorization/data/output/provider contracts dibuat; 184/184 full suite dan strict core/test + semen/PSD typecheck PASS. Frontend build isolated dan Express build existing PASS.
- SA-101 `VERIFIED` sebagai fondasi, bukan chatbot operasional. Actual emitted Node artifact, declaration consumer typecheck dan native Deno source check/import PASS; strict CI actual Node/Deno/container PASS, foundation tests 87/87.
- Implementation commit `6924265afae0df0222db1023e1ce29e7a0a97914` sudah di-push ke development; [CI 36906681928](https://github.com/rizal0404/form_qc/actions/runs/36906681928) success; [Vercel Preview](https://form-qc-git-codex-smart-assistant-dev-rizal0404s-projects.vercel.app) READY. Docker daemon lokal tetap unavailable dan tidak diubah.
- SA-102 migration dijalankan lalu rollback pada PostgreSQL 16.13 disposable. Bootstrap `server/src/db/init.sql`, role/status/version, current Manager/status/scope RLS, column-limited reader, assistant store ownership/write policies, no-QC-write, authenticated workflow regression, maintenance retention, dan rollback lulus.
- SA-201 `qcAnalytics.ts` menambah numeric classification, reconciled summary counts (`valid/missing/invalid/excluded` + `provisional` subset), timezone-injected trend buckets, unit-safe comparison, MAD candidate detection (minimum 30 observasi), dan deduplikasi junction abnormality. Full suite 191/191, typechecks, dan core artifact build PASS.
- Source reader `server/src/services/smartAssistant/qcReader.ts` menambah fixed catalog/observation SQL, sample/parameter coverage checks di bawah RLS, half-open UTC bound, transaksi `READ ONLY`, `SET LOCAL ROLE smart_assistant_reader`, actor GUC transaction-local, role/session-user check, timeout 5 detik, dan sentinel populasi 10.001. Catalog menandai `isActive: null` karena kolom itu tidak diberi grant; jika melebihi cap, hasil tidak membawa prefix data.
- Acceptance SA-201 reader pada PostgreSQL 16.13 disposable: baseline catalog dan 7 observations PASS; actor 001/002 terisolasi oleh RLS; waktu UTC start inklusif/end eksklusif; zero/missing/JSON null/invalid/provisional/scheduled terbedakan; test login tidak memiliki direct QC SELECT/INSERT; context role/actor bersih sesudah transaksi.
- Acceptance SA-201 row cap/timeout PASS pada fixture 10.007 rows: reader menghasilkan `PARTIAL`, `analyticsAllowed=false`, `rows=[]`; pengukuran request 3.229s pada satu run dengan timeout statement 5s. Timeout 1ms dikembalikan sebagai `QUERY_TIMEOUT` dan pool dapat dipakai ulang. Login test direvoke/drop; migrasi SA-102 di-rollback dan cluster temporary dihentikan/dihapus.
- Verifikasi SA-201: `npm --prefix server run build` PASS; `npm run test:smart-assistant-db` PASS (full disposable SA-102+SA-201 harness); `git diff --check` dijalankan setelah pembaruan dokumentasi. Awalnya startup PostgreSQL ditolak sandbox; retry elevasi hanya memakai cluster temporary loopback di workspace. Belum ada koneksi bernama untuk remote preflight.
- Implementation revision `6da552517cadeae2e62c920ccc7b05ad22f7263b` sudah di-push ke development; [CI run 36945032770](https://github.com/rizal0404/form_qc/actions/runs/36945032770) PASS dan status [Vercel Preview check](https://vercel.com/rizal0404s-projects/form-qc/73BZHcA9thhQ4PziXXgXTJti4q8H) success. Ini bukan UI/runtime QA atau UAT.
- Reader source revision `7575184afc742997167d5176926e9c50a6386336` di-push ke development; [CI run 36950581627](https://github.com/rizal0404/form_qc/actions/runs/36950581627) PASS dan [Vercel Preview status](https://vercel.com/rizal0404s-projects/form-qc/BV1uTe13mn1oiHYNeN64PSkcVq3Q) success. Ini bukan DB integration atau UAT dan tidak dipromosikan ke production.
- Disposable reader acceptance revision `90c99e815a7bd7947d0b7de679a305e96887034f` sudah di-push ke development; [CI run 36954737038](https://github.com/rizal0404/form_qc/actions/runs/36954737038) PASS. CI success tidak membuktikan gateway/UI/UAT dan tidak mengubah production.
- SA-201 masih `IMPLEMENTED_WITH_GAPS`: catalog/observation reader teruji pada disposable, tetapi belum dihubungkan; evidence/abnormality reader belum dibuat; query plans/indexes dan effective grants belum diaudit pada DB development bernama. Tidak ditemukan Supabase/PostgreSQL connector atau konfigurasi koneksi development di workspace.
- Tidak ada migration apply atau inspeksi remote; `PUBLIC EXECUTE`/`SECURITY DEFINER` aktual, credential provisioning, route/menu, LLM, dan UI masih belum ada. Semua tool executable=false; module default disabled; roles migration tetap `NOLOGIN`.
- Metadata Vercel read-only sebelum/sesudah implementation push identik: project form-qc productionBranch=main, deployment `dpl_HfnP7T3QkgFM36p6FFJH2vPWgmf4`, SHA `b3af58e758edc6de1c5fd08f6d386c32278fb7e9`. Jangan promote Preview.
- Perubahan user `rbac_implementation_plan.md` dipertahankan. Guidance semen/PSD dipakai sebagai dependency read, tanpa mengubah engine/keputusan modul tersebut.
- Lanjutkan SA-201 dengan read-only preflight pada database development bernama: schema/policy/column/function effective grants, `PUBLIC EXECUTE`/`SECURITY DEFINER` reachability, indexes, dan EXPLAIN/latency. Akses bernama tidak tersedia di workspace saat handoff. Setelah audit menetapkan provenance source dan grants, implement evidence/abnormality reader serta fixture; jangan membuat login/credential/gateway sebelum audit lulus. Seluruh perubahan berikutnya commit/push development; production release merupakan gate tersendiri.

## 15. Changelog append-only

### 2026-10-02 — SA-001 — Audit dan rencana Smart Assistant

- **File:** `smart_assistant_implementation_plan.md` (baru); `SYSTEM_MAP.md` (tautan guidance planned dan koreksi catatan integrasi Gemini agar sesuai audit source).
- **Status:** planning lokal selesai; fitur dan task implementasi belum dimulai.
- **Keputusan:** Manager-only, auxiliary config/history write diperbolehkan, restricted reader/writer, controlled analytics/evidence, dua provider, format teks/tabel/chart/PNG, memory owner-scoped, Edge/REST parity.
- **Migration:** tidak dibuat, tidak diuji executable, tidak applied remote; tidak ada perubahan QC atau auth data.
- **Verifikasi:** targeted source audit; requirement/role/data/provider review; peer review read boundary, writer/trigger isolation, scope normalization, provider egress, idempotency, serta deployment packaging; documentation diff/whitespace check. Runtime/tests/live LLM/UAT `NOT_RUN`.
- **Next:** SA-101, lalu SA-102; active status dan fail-closed scope merupakan dependency release.

### 2026-10-02 — SA-101 — Fondasi portable dan branch development

- **File:** `shared/smartAssistant/{authorization,contracts,catalog,validation,providers,errors,index}.ts`; `types/smartAssistant.ts`; `tests/smartAssistant/*.test.ts`; `tsconfig.smart-assistant*.json`; `scripts/smartAssistant/{assertPreviewTarget,buildCore,runtimeAssertions,smokeCore}.mjs`, `smokeCore.deno.ts`; `server/Dockerfile.smart-assistant-dev` dan `.dockerignore` khusus; `.github/workflows/smart-assistant-development.yml`; `docs/smart-assistant-development.md`; `package.json`, `vercel.json`, `.gitignore`, SSOT dan `SYSTEM_MAP.md`.
- **Status:** `IMPLEMENTED_WITH_GAPS` pending container CI/Preview; module tidak aktif, task SA-102 dan seterusnya `NOT_STARTED`.
- **Perubahan:** exact fresh Manager/status/source grant/scope/ownership contracts; typed bounded data/output/evidence/config; QC status candidate policy; immutable READ-only source/tool catalog; provider capability registry tanpa live model; isolated Node/Deno artifact build/import; Preview-only branch build guard.
- **Migration:** NOT_CREATED; remote NOT_APPLIED. Tidak ada perubahan QC/auth/store database, secret, production Dockerfile atau runtime route existing.
- **Verifikasi PASS:** `npm test` 184/184; `typecheck:smart-assistant`, `typecheck:smart-assistant-tests`, `typecheck:cement-evaluation`, `typecheck:psd-analysis`; frontend Vite build `--outDir .tmp/smart-assistant-frontend` (legacy bundle warnings), `npm --prefix server run build`; emitted package declaration consumer strict typecheck; core build + actual Node artifact + native Deno 2.9.6 check/import.
- **Gap:** Docker lokal BLOCKED (daemon unavailable); GitHub strict container CI, push/Preview/post-push production identity pending pada entry ini. Database/grants/RLS/live-provider/numerical/browser/UAT NOT_RUN sesuai task berikutnya.
- **Development:** branch `codex/smart-assistant-dev` dibuat dari main b3af58e; belum merge main. File user `rbac_implementation_plan.md` tidak diubah/dimasukkan commit.
- **Next:** tutup gate CI/Preview, catat evidence aktual; SA-102 local migrations + active-status adapter + write-denial proof.

### 2026-10-02 — SA-101 — CI dan Preview terverifikasi

- **Implementation revision:** `6924265afae0df0222db1023e1ce29e7a0a97914` pada [branch development](https://github.com/rizal0404/form_qc/tree/codex/smart-assistant-dev); commit/push sukses tanpa merge main.
- **CI:** [run 36906681928](https://github.com/rizal0404/form_qc/actions/runs/36906681928) success; foundation 87/87, strict core/test typechecks, artifact build 7 source files, Node import 34 exports, Deno source import dan actual Docker artifact semuanya PASS.
- **Preview:** deployment `dpl_6zMHgVkfskSDUdHsYwSjhAx9LDuT` READY untuk implementation SHA; [deployment URL](https://form-g0xf3audr-rizal0404s-projects.vercel.app), [branch alias](https://form-qc-git-codex-smart-assistant-dev-rizal0404s-projects.vercel.app). GitHub Vercel status success. Ini static frontend existing, tanpa route chatbot.
- **Production safety:** metadata Vercel sesudah push tetap productionBranch main/deployment `dpl_HfnP7T3QkgFM36p6FFJH2vPWgmf4`/SHA b3af58e; tidak ada promotion atau remote database apply.
- **File follow-up:** SSOT, `SYSTEM_MAP.md`, `docs/smart-assistant-development.md` untuk hasil aktual dan handoff. Gate lokal Docker tetap BLOCKED; container CI PASS menutup acceptance portable artifact, bukan runtime gateway.
- **Status:** SA-101 `VERIFIED`; fitur `IN_PROGRESS`; SA-102 dan seterusnya `NOT_STARTED`. Database/RLS/live-provider/numerical/browser/UAT belum dijalankan.
- **Next:** SA-102 disposable database, status authority adapter, restricted roles/grants/RLS dan negative mutation tests; tidak apply remote tanpa instruksi eksplisit.

### 2026-10-02 — SA-102 — Fondasi database dan authorization disposable

- **File:** `supabase/migrations/20261002120000_sa102_smart_assistant_database_foundation.sql`; `supabase/rollback/20261002120000_sa102_smart_assistant_database_foundation.sql`; `server/src/db/init.sql`; `types/users.ts`; `tests/smartAssistant/sql/sa102_{disposable_fixture,disposable_assert,rollback_assert,bootstrap_assert}.sql`; `scripts/smartAssistant/testDisposableDatabase.ps1`; `package.json`; `docs/smart-assistant-development.md`; `smart_assistant_implementation_plan.md`; `SYSTEM_MAP.md`.
- **Status:** SA-102 `VERIFIED` pada PostgreSQL 16.13 disposable; fitur `IN_PROGRESS`, chatbot/gateway belum aktif. File user `rbac_implementation_plan.md` dipertahankan.
- **Perubahan:** authority `status`/`permission_version` fail-closed; grants khusus Manager aktif dengan permission eksplisit dan scope; reader column-level + restrictive RLS; writer terbatas ke schema assistant dan ownership; audit/history/conversation/run/message; maintenance cleanup function; semua role `NOLOGIN`; bootstrap lokal dan rollback exact; executable disposable DB harness.
- **Migration:** dibuat dan berhasil dieksekusi lalu di-rollback pada cluster PostgreSQL temporary; `NOT_APPLIED_REMOTE`. Tidak menginspeksi atau mengubah staging/production. Profil lama tanpa status tepercaya menjadi `pending` dan harus diaktivasi eksplisit.
- **Verifikasi PASS:** `npm run test:smart-assistant-db` (bootstrap, migrasi, authorization/grants/RLS, QC mutation denial termasuk `SECURITY DEFINER` dalam `READ ONLY`, workflow authenticated lama, cleanup, exact rollback); `npm test` (184/184); `npm run typecheck:smart-assistant`; `npm run typecheck:smart-assistant-tests`; `npm --prefix server run build`; `npm run typecheck:cement-evaluation`; `npm run typecheck:psd-analysis`; `git diff --check`.
- **Gate tersisa:** effective `PUBLIC EXECUTE`/`SECURITY DEFINER` dan schema/grants deployment harus diinspeksi secara read-only pada database development bernama sebelum membuat LOGIN/credential/gateway. Gateway, adapter current-authorization, live provider, domain numerical acceptance, staging, production, dan UAT belum dijalankan.
- **Next:** SA-201 bounded QC tools setelah preflight read-only terhadap database development bernama; jangan apply remote migration atau provision LOGIN/credential sebelum preflight selesai.

### 2026-10-02 — SA-201 — Deterministic QC analytics core (partial)

- **File:** `shared/smartAssistant/qcAnalytics.ts`; `shared/smartAssistant/{contracts,validation,index}.ts`; `tests/smartAssistant/qcAnalytics.test.ts`; `tests/smartAssistant/contracts.test.ts`; `docs/smart-assistant-development.md`; `smart_assistant_implementation_plan.md`; `SYSTEM_MAP.md`.
- **Status:** `IMPLEMENTED_WITH_GAPS`; pure analytics/contract slice selesai. Seluruh tool tetap `executable=false`; chatbot dan database executor tidak aktif.
- **Perubahan:** contract v2 menambahkan jumlah `invalid` dan subset `provisional`; nilai blank/null/zero/non-finite tidak dicoerce; summary dan bucket aggregation memakai unit/source namespace terpisah; comparison mensyaratkan unit yang diketahui dan cocok; median/MAD minimum 30 menghasilkan kandidat, bukan event QC; duplicate junction abnormality dihitung sekali.
- **Migration:** tidak ada migration baru dan tidak ada database remote yang diinspeksi/diubah.
- **Verifikasi PASS:** `npm test` (191/191); `npm run typecheck:smart-assistant`; `npm run typecheck:smart-assistant-tests`; `npm run build:smart-assistant-core`; `node scripts/smartAssistant/smokeCore.mjs` (Node artifact 44 exports + Deno source import); `npm run typecheck:cement-evaluation`; `npm run typecheck:psd-analysis`; `git diff --check`.
- **Development CI:** revision `6da552517cadeae2e62c920ccc7b05ad22f7263b` di-push ke `codex/smart-assistant-dev`; [CI run 36945032770](https://github.com/rizal0404/form_qc/actions/runs/36945032770) success (strict typecheck/tests/core build/Node-Deno runtime); Vercel Preview status success. Tidak ada production promotion.
- **Gate tersisa:** tidak ada connector/kredensial read-only ke database development bernama, sehingga schema/function/grant preflight, fixed SQL, RLS/evidence/half-open-range assertions dan query performance `NOT_RUN`. Tidak provision LOGIN/credential; data production tidak digunakan.
- **Next:** lanjutkan SA-201 setelah database development bernama tersedia read-only; verifikasi effective grants/functions/indexes sebelum membuat query executor. Pertahankan branch development dan jangan apply migration ke remote.

### 2026-10-02 — SA-201 — Fixed Node QC reader source (partial)

- **File:** `server/src/services/smartAssistant/qcReader.ts`; `smart_assistant_implementation_plan.md`; `SYSTEM_MAP.md`; `docs/smart-assistant-development.md`.
- **Status:** `IMPLEMENTED_WITH_GAPS`; source menyediakan sample catalog dan bounded observations dari tabel/kolom yang sudah diberi grant SA-102, tetapi belum dipanggil route/tool dan belum dibuktikan dengan eksekusi query PostgreSQL.
- **Perubahan:** SQL seluruhnya fixed dan parameterized; sample scope diverifikasi melalui RLS; setiap pasangan sample/parameter harus tepat satu definisi; interval waktu UTC memakai batas `>= from` dan `< to`; transaksi menetapkan role reader, row security, actor transaction-local, dan timeout 5 detik. Session user dibandingkan ke nama login tepercaya. Sentinel 10.001 mencegah analytics memakai prefix lebih dari 10.000 baris; hasil partial membawa `rows=[]`. `is_active` dinyatakan unknown karena tidak termasuk column grant.
- **Migration:** tidak ada migration baru; tidak ada login/credential, koneksi remote, atau database remote yang dibuat/diinspeksi/diubah.
- **Verifikasi PASS:** `npm --prefix server run build` (TypeScript compile).
- **Development CI/Preview:** revision `7575184afc742997167d5176926e9c50a6386336` di-push ke `codex/smart-assistant-dev`; [CI run 36950581627](https://github.com/rizal0404/form_qc/actions/runs/36950581627) success dan [Vercel Preview status](https://vercel.com/rizal0404s-projects/form-qc/BV1uTe13mn1oiHYNeN64PSkcVq3Q) success. Tidak ada production promotion.
- **Verifikasi NOT_RUN:** query/RLS/pool context dan setengah-terbuka pada database disposable; query timeout/negative path; workload performance; read-only preflight named development DB; evidence/abnormality SQL.
- **Next:** jalankan service dari runner yang terbatas pada fixture PostgreSQL temporary SA-102, tambah acceptance query di disposable harness, audit grant/function/index read-only untuk database development bernama bila akses resmi tersedia, lalu ukur synthetic workload. Tools tetap non-executable sampai seluruh gate diterima.

### 2026-10-02 — SA-201 — Disposable reader acceptance

- **File:** `server/src/services/smartAssistant/qcReader.ts`; `server/scripts/smartAssistant/testQcReaderDisposable.ts`; `tests/smartAssistant/sql/sa201_disposable_fixture.sql`; `tests/smartAssistant/sql/sa201_rowcap_fixture.sql`; `tests/smartAssistant/sql/sa201_disposable_cleanup.sql`; `scripts/smartAssistant/testDisposableDatabase.ps1`; `smart_assistant_implementation_plan.md`; `SYSTEM_MAP.md`; `docs/smart-assistant-development.md`.
- **Status:** SA-201 tetap `IMPLEMENTED_WITH_GAPS`; SQL reader catalog/observations, completeness, RLS, timeout, row cap, dan cleanup terverifikasi pada PostgreSQL 16.13 disposable. Tools tetap non-executable dan default disabled.
- **Perubahan:** reader menerima timeout bounded untuk acceptance dan menghancurkan koneksi pool bila rollback gagal. Harness membuat LOGIN test-only `NOINHERIT/NOBYPASSRLS` yang hanya menjadi member reader role, menjalankan baseline dan 10k sentinel fixtures, membersihkan login, lalu melakukan rollback SA-102.
- **Migration:** tidak ada migration baru atau remote apply; tidak ada credential/connectivity ke development/production; database cluster dan login fixture bersifat sementara.
- **Verifikasi PASS:** `npm --prefix server run build`; `npm run test:smart-assistant-db` (SA-102 bootstrap/migration/assertion/rollback dan SA-201 catalog/RLS/half-open/completeness/pool/timeout/row-cap); synthetic 10.007 rows menghasilkan `PARTIAL`, `analyticsAllowed=false`, `rows=[]` dalam 3.229s pada satu run di bawah statement timeout 5s; disposable login dihapus dan PostgreSQL dihentikan. `git diff --check` dijalankan setelah pembaruan dokumentasi.
- **Development CI:** revision `90c99e815a7bd7947d0b7de679a305e96887034f` pushed ke `codex/smart-assistant-dev`; [workflow 36954737038](https://github.com/rizal0404/form_qc/actions/runs/36954737038) PASS. Ini bukan browser QA atau UAT.
- **Verifikasi NOT_RUN:** named development DB schema/policy/grant/function/index preflight, named DB query plan/performance, evidence/abnormality reader (sumber/grant belum ditetapkan), gateway/provider/UI/UAT.
- **Next:** lakukan read-only preflight pada database development bernama jika konektor/konfigurasi resmi tersedia; identifikasi sumber evidence dan grants yang aman. Jangan provision LOGIN/credential atau aktifkan tool sebelum review tersebut.
