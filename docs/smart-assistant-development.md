# Smart Assistant — pengembangan terisolasi SA-101/SA-102/SA-201

SA-101 menyediakan kontrak, authorization/scope normalizer, katalog, validator,
provider capability metadata, dan packaging core portable. SA-102 menambah
Migration additive, profil lama/new profile `pending` hingga diaktifkan eksplisit,
role/policy read-write terpisah,
column-limited QC SELECT dengan restrictive scope RLS, assistant store, dan
pengujian PostgreSQL disposable. SA-201 menambah pure analytics core untuk
classification zero/null/blank/invalid, summary/trend/compare, MAD anomaly
candidates, dan deduplikasi link abnormalitas. Contract v2 memisahkan `invalid`
dari `missing`/`excluded` dan melaporkan jumlah `provisional` sebagai subset.
Source reader Node SA-201 menyediakan query katalog sampel dan observasi yang
fixed, dibatasi RLS, transaction-local actor, `READ ONLY`, dan timeout. Reader
wajib menerima pool terpisah, mengasumsikan role `smart_assistant_reader`, dan
memeriksa login session yang diharapkan. Compile dan acceptance SQL/RLS pada
PostgreSQL 16.13 disposable PASS; harness menggunakan test-only login dan
membersihkannya sebelum rollback. Belum ada route/menu, gateway, evidence reader,
panggilan LLM, atau credential database login. Default assistant tetap disabled;
katalog tool tidak mengaktifkan executor. Migration belum diterapkan pada staging
atau production. Guidance utama:
`smart_assistant_implementation_plan.md`.

## Branch dan deployment

Pekerjaan berlangsung pada `codex/smart-assistant-dev`. Metadata Vercel yang
diverifikasi pada 2026-10-02 oleh sesi ini: project `form-qc`, production branch
`main`, production deployment `dpl_HfnP7T3QkgFM36p6FFJH2vPWgmf4`, revision
`b3af58e`. Informasi ini merupakan snapshot, bukan pemeriksaan keadaan terbaru.

Preview branch memakai `build:smart-assistant-preview` dan guard lokal yang
menolak target Vercel production. Jangan mempromosikan deployment branch ini
ke production. `server/Dockerfile.smart-assistant-dev` hanya artifact smoke;
tidak menjalankan Express atau mengubah konfigurasi static production.
Production Dockerfile, server entrypoint, dan deployment workflows existing
tidak menjadi consumer core pada SA-101.

Workflow `.github/workflows/smart-assistant-development.yml` hanya berjalan untuk
branch development tersebut. CI memeriksa typecheck/test dan actual artifact
Node, source Deno, serta non-root Docker container dengan network none. Workflow
tidak memakai kredensial aplikasi, melakukan migration, atau deploy produksi.
Push Git branch development menggunakan integrasi Vercel existing untuk Preview.
Hasil CI/Preview dan pemeriksaan ulang production dicatat dalam Changelog SSOT.

Implementation commit `6924265a` telah lulus [CI development](https://github.com/rizal0404/form_qc/actions/runs/36906681928):
87/87 foundation tests, strict typecheck, Node artifact import, native Deno source
import dan actual Docker artifact PASS. Full suite lokal 184/184 PASS.
[Preview branch](https://form-qc-git-codex-smart-assistant-dev-rizal0404s-projects.vercel.app)
READY; production deployment ID/revision di atas tetap identik sesudah push.
Pemeriksaan ini belum menjadi UAT chatbot; gateway/UI/database module belum ada.

Sebelum gateway atau pengujian terhadap Supabase development aktif, siapkan
environment database terpisah dan environment variables Preview khusus branch
ini. SA-101 belum memerlukan koneksi database/provider; Preview pada tahap ini
hanya frontend existing dan fondasi inactive. Jangan menguji write-denial/migration
dengan database production.

## SA-102/SA-201 disposable PostgreSQL

`npm run test:smart-assistant-db` membuat cluster PostgreSQL private di folder
temporary Windows (`$env:TEMP`), bind ke loopback, membuat database bernama tetap
`smart_assistant_sa102_disposable`, lalu menjalankan baseline fixture, migration,
authorization/privilege/workflow assertions, SA-201 reader acceptance, dan
rollback. Cluster dihentikan dan folder cluster temporary dihapus pada akhir
run. Database layanan lokal dan project Supabase tidak digunakan. PostgreSQL bin dapat diarahkan dengan
`SMART_ASSISTANT_POSTGRES_BIN` atau argumen `-PostgresBin`.

Harness membuktikan model dan kontrak SA-102 pada schema disposable yang
memodelkan tabel dan policy existing yang diperlukan. Fixture turut memodelkan
`SECURITY DEFINER` yang executable oleh `PUBLIC` dan membuktikan transaksi
`READ ONLY` menolak write melalui function tersebut. Harness tidak memverifikasi
policy/function/grant aktual pada Supabase manapun. Sebelum provisioning LOGIN
principal atau mengaktifkan reader, lakukan inspeksi read-only pada database
development bernama dan audit seluruh `PUBLIC EXECUTE`/`SECURITY DEFINER` function
yang dapat dijangkau. Role yang dibuat migration tetap `NOLOGIN`; credential tidak
disediakan oleh migration atau harness.

## Node artifact dan TypeScript portable

Source authority berada di `shared/smartAssistant/`. Import relatif memakai
ekstensi `.ts` agar native Deno dapat memuat source. `tsconfig.smart-assistant.json`
menggunakan `types: []`, library ES2022/DOM, strict checking, dan tidak memberi
core akses type globals Node. Auth/database/secrets/clock runtime harus
disuntikkan oleh adapter tahap berikutnya.

Build menjalankan TypeScript terpasang, saat sesi ini versi 5.8.3, dengan
`rewriteRelativeImportExtensions`; output CommonJS mendapat import `.js`,
declaration files, `package.json` dengan `type: commonjs`, dan manifest hash source.
Seluruh artifact berada di `.tmp/smart-assistant-core/` yang gitignored. Script
memastikan target absolute tetap di direktori temporary repo sebelum membuang
artifact lama. Source tidak diubah saat emit. Smoke menolak hash source yang
berbeda agar artifact stale tidak menghasilkan PASS.

```powershell
npm run typecheck:smart-assistant
npx tsc -p tsconfig.smart-assistant-tests.json
npm run test:smart-assistant
npm run build:smart-assistant-core
node scripts/smartAssistant/smokeCore.mjs --node-only
npm run smoke:smart-assistant-core
```

Smoke Node menggunakan `require()` pada emitted artifact asli, kemudian memeriksa
scope valid/missing, kontrak request, policy validation QC, katalog READ,
default disabled, dan penolakan executor SA-101. Ini bukan tes gateway atau
jaminan enforcement database.

`tsconfig.smart-assistant-tests.json` memeriksa test fixtures dan type facade
secara strict dengan Node test types. Konfigurasi ini terpisah agar globals Node
pada test runner tidak melonggarkan batas portable core `types: []`.

## Native Deno source check dan import

Jika `deno` tersedia di PATH, smoke memanggil runtime tersebut. Override binary
dapat menggunakan `SMART_ASSISTANT_DENO_BIN`. Sesi ini memperoleh official npm
runtime Deno 2.9.6 hanya dalam temporary directory; script otomatis mengenali
binary temporary berikut dan tidak memerlukan perubahan PATH/global setup:

```powershell
npm install --prefix .tmp/smart-assistant-deno-runtime --no-save --package-lock=false --cache .tmp/npm-smart-assistant-runtime deno@2.9.6
npm run smoke:smart-assistant-core
```

Instalasi npm ini adalah langkah persiapan lokal optional, membutuhkan jaringan;
bukan bagian smoke runtime. Metode npm didukung pada
[dokumentasi instalasi Deno](https://docs.deno.com/runtime/getting_started/installation/).
Smoke source memakai `deno check --no-config --no-npm --no-remote`, kemudian
`deno run` dengan opsi yang sama dan explicit deny network/environment/read/write/run.
Tidak ada izin network, database, secrets, atau proses anak untuk source core.
Cache CLI Deno diarahkan ke `.tmp/smart-assistant-deno-cache/`, bukan profil user.
Native Deno smoke membuktikan source import; deployment Supabase Edge sebenarnya
masih merupakan gate SA-401/602.

## Artifact container yang terpisah

```powershell
docker build --file server/Dockerfile.smart-assistant-dev --tag cemlab-smart-assistant-core:sa101-dev .
docker run --rm --network none cemlab-smart-assistant-core:sa101-dev
```

Dockerfile memakai root build context tetapi memiliki whitelist khusus di
`server/Dockerfile.smart-assistant-dev.dockerignore`. File env, Git metadata,
data QC, node_modules host, dan artifact lama tidak menjadi input image. Compiler
stage menginstal hanya TypeScript pinned 5.8.3, mengompilasi source core, lalu
runtime stage Node 22 menjalankan emitted artifact sebagai non-root dan tanpa
network. Runtime stage tidak membawa source/compiler; `--artifact-only` digunakan
untuk menguji package distribusi yang mandiri.

Root `.dockerignore` dan Dockerfile existing tidak diubah. Tidak ada copy
cross-root ke `server/src`, import mentah yang melanggar `rootDir` server,
atau perubahan build produksi. Integrasi consumer Express/Edge nyata tetap
task berikutnya, menggunakan adapter runtime dan acceptance contract yang sama.

## Arti hasil verification

Script normal mencetak gate `PASS`, `FAIL`, atau `BLOCKED` secara eksplisit.
Runtime yang tidak tersedia menghasilkan `IMPLEMENTED_WITH_GAPS`, bukan
PASS penuh. Strict gate gagal dengan exit nonzero bila Deno atau Docker tidak
tersedia atau smoke gagal:

```powershell
npm run build:smart-assistant-core
npm run verify:smart-assistant-runtime
```

Snapshot verifikasi SA-101 lokal 2026-10-02:

| Gate | Hasil aktual |
|---|---|
| CommonJS emit, TypeScript 5.8.3 | PASS; 7 file source dalam artifact manifest |
| Node 24.15.0 require artifact | PASS; 34 exports, fixture scope/contract/policy/catalog/default disabled/executor absent |
| Deno 2.9.6 native check + import | PASS; source smoke tanpa izin network/env/read/write/run |
| Local Docker artifact runtime | BLOCKED; daemon Docker tidak tersedia, termasuk pada pemeriksaan di luar sandbox |
| Supabase Edge deploy / live provider / database grants / UAT | NOT_RUN pada SA-101 |

Container gate dapat dijalankan melalui
`.github/workflows/smart-assistant-development.yml`, yang hanya memproses branch
`codex/smart-assistant-dev` dan tidak mempunyai langkah deploy, migration, atau
provider credentials. PASS container hanya boleh dicatat setelah run CI aktual
menyelesaikan strict runtime command; adanya file workflow belum memenuhi gate.

SA-102 membuktikan role/table privilege, current status/scope RLS, owner-only
assistant store, expiry routine, existing authenticated fixture workflow, dan
rollback pada disposable PostgreSQL. SA-201 fixture menjalankan reader aktual
lewat test-only `NOINHERIT/NOBYPASSRLS` login yang hanya menjadi member reader role;
fixture memverifikasi direct QC SELECT/INSERT ditolak, scope actor, rollback,
dan pembersihan login. Acceptance ini belum membuktikan schema/grants production,
LLM orchestration, live providers, gateway, atau UAT. Catat hasil aktual masing-
masing gate pada SSOT; pemeriksaan lokal tidak setara dengan staging/production
postflight.

SA-201 analytics menerima baris yang sudah dibatasi oleh trusted reader; fungsi
core tidak mengambil koneksi atau menetapkan scope sendiri. Trend mengharuskan
bucket resolver terpercaya agar timezone/changeover berasal dari konfigurasi
plant. MAD memerlukan minimum 30 observasi sebanding dan hanya memberi kandidat;
hasil itu tidak menulis `analysis_abnormalities`. Input core dibatasi 10.000
baris. Fixed SQL reader source ada di `server/src/services/smartAssistant/qcReader.ts`.
Ia memeriksa semua sample melalui RLS, mensyaratkan satu definisi parameter per
sample/code, menerapkan UTC `[from,to)`, dan menggunakan sentinel 10.001 agar
analytics tidak memakai prefix di atas 10.000 observasi. Catalog menandai
`isActive: null` karena SA-102 tidak memberi grant kolom `is_active`.
Disposable acceptance SA-201 membuktikan actor RLS, interval half-open UTC,
zero/missing/JSON null/invalid/provisional/scheduled, pool context cleanup,
statement timeout, dan row cap. Fixture 10.007 rows dikembalikan sebagai
`PARTIAL` tanpa prefix; satu run reader end-to-end terukur 3.229s dengan timeout
5s. Ini bukti synthetic disposable saja. Evidence pagination/source, effective
grants, query plan/indexes, dan latency di database development bernama masih
`NOT_RUN`; belum tersedia koneksi read-only bernama. Tools masih
`executable=false`; jangan membuat LOGIN/credential/gateway sebelum preflight.

Verifikasi SA-201 core lokal (2026-10-02): full suite 191/191, strict core/test
typechecks, core artifact build, Node artifact import (44 exports), dan Deno
source check/import PASS. `npm run test:smart-assistant-db` kini menjalankan
SA-102 dan SA-201 disposable acceptance; ia tidak mengakses remote.

Verifikasi SA-201 reader (2026-10-02): `npm --prefix server run build` PASS dan
`npm run test:smart-assistant-db` PASS pada PostgreSQL 16.13 disposable. RLS,
half-open interval, row-cap sentinel, timeout, serta pool cleanup lulus; test-only
login di-drop dan tidak ada remote DB yang dibuat/dipakai.
