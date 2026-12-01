---
name: form-qc
description: Use when working in the CemLab Form QC repository on QC input and reports, QA/LIMS imports, Auth/RBAC, provider selection, or Ubuntu self-hosted staging.
---

# Bekerja di Form QC

Mulai di root checkout pengembangan. Baca `AGENTS.md`, lalu pilih alur atau chapter yang relevan di `SYSTEM_MAP.md`. Catat branch, SHA, dan pekerjaan lokal dengan `git status --short --branch` dan `git rev-parse HEAD`. Rujukan berikut mengikuti jalur self-hosted. Pada revisi lain, pastikan simbol dan tes tersedia dengan `git ls-files` atau `rg`.

## Dari tugas ke kode

`index.tsx` memuat `App.tsx`. Guard sesi dan `router.tsx` mengatur akses ke halaman. Periksa impor `api` pada komponen yang sedang diubah. Di `services/apiProvider.ts`, nilai build `VITE_API_PROVIDER=supabase` memilih adapter Supabase, nilai lain memilih REST. Build staging melalui `scripts/supabase-self-hosted/build_access_frontend.mjs` memilih Supabase dan origin browser.

| Tugas | Jalur yang ditelusuri |
| --- | --- |
| Simpan input QC | `components/AnalysisModal.tsx` memanggil `onSave`. `components/dashboard/InputData.tsx` memiliki `handleSaveRecord` → `api.records.save`. Pada Supabase, ikuti `recordService.save` di `services/api/records.ts` ke `analysis_records`. Pada REST, ikuti `restRecords` di `services/providers/rest/index.ts` ke `server/src/routes/records.ts`. |
| Baca laporan | `pages/Report.tsx` dan `components/dashboard/ReportView.tsx` memilih data mentah atau agregasi. Ikuti `getRawByDateRange` atau `getAggregatedReport`. Adapter Supabase memanggil RPC `get_aggregated_report` untuk agregasi yang didukung. Periksa periode, shift dan hak plant pada hasil. |
| Login dan hak akses | `pages/Login.tsx` (`handleAuth`) → `api.auth.signIn` → `getUserProfile` → `stores/authStore.ts`. Periksa `AuthGuard` di `App.tsx`, `beforeLoad` di router dan `PermissionService` di `services/permissions.ts`. Verifikasi hak aktual pada RLS/RPC atau middleware REST. |
| Impor QA atau LIMS | `pages/DataQA.tsx` (`handleUpload`) mengirim baris XLSX via `api.functions.invoke('import-labhar')` pada Supabase. `supabase/functions/import-labhar/index.ts` memeriksa akses lalu upsert `lab_results` pada `date,unit,parameter_uji`. Pada REST, cocokkan pemanggilan `/api/import-labhar` dengan route server di SHA tersebut. Untuk writer LIMS, telusuri `scripts/sync_lims.py` atau `scripts/LIMSSync.bas`. |

Untuk Evaluasi Mutu Semen, baca `cement_eval_implementation_plan.md` sebelum menelusuri file modul. Gunakan Code Change Map, handoff, dan kontrak pembaruan di `AGENTS.md`.

## Verifikasi dan serah terima

Pilih tes sesuai jalur yang berubah. Sesudah dependensi lockfile tersedia, contoh dari root checkout self-hosted:

```bash
node --import tsx --test tests/qcInput/parameterWriteScope.test.ts tests/rbac/sessionConsistency.test.ts tests/deployment/browserOrigin.test.ts
```

Untuk masalah Web Locks saat refresh login, periksa keberadaan `tests/auth/supabaseAuthLock.test.ts` di kandidat rilis. Checkpoint `4fe89a2de` mendahului tes khusus itu. Gunakan fixture pada database pengembangan untuk uji tulis dan uji penolakan lintas plant. Laporkan SHA, provider, perintah dan hasil yang benar-benar diperiksa.

Untuk Ubuntu, baca bagian **Host baru, snapshot Kingston dan Hermes** di `docs/IK-Deploy-Form-QC-Ubuntu.md`. Hermes bekerja pada checkout pengembangan. Operator memilih SHA rilis dan mengelola runtime, snapshot terenkripsi dan secret di luar repo. Ikuti ketentuan inspeksi produksi dan persetujuan migrasi remote di `AGENTS.md`.
