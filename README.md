

# CemLab QC - Sistem Informasi Laboratorium Semen

**CemLab QC** adalah aplikasi manajemen data kualitas untuk pabrik semen (Laboratory Information Management System / LIMS). Aplikasi ini membantu analis laboratorium mencatat hasil uji sampel, menghitung parameter kimia secara otomatis (seperti LSF, SM, AM), dan memvisualisasikan tren kualitas secara real-time.

---

## 📚 1. Alur Kerja Aplikasi (Workflow)

Aplikasi ini dirancang dengan alur kerja hierarkis:

### A. Tahap Konfigurasi (Admin/Kepala Lab)
Sebelum data bisa diinput, struktur pabrik harus didefinisikan di menu **Configuration**:

1.  **Structure (Struktur Pabrik)**:
    *   Buat **Plant** (misal: "Semen Tonasa IV").
    *   Buat **Unit** di dalam Plant (misal: "Raw Mill", "Kiln"). Ini adalah pengelompokan level tinggi.
    *   Buat **Sub-Unit** di dalam Unit (misal: "Raw Mill 411", "Kiln 4"). Ini adalah titik sampling spesifik.
2.  **Samples (Definisi Sampel)**:
    *   Tentukan jenis sampel untuk setiap **Sub-Unit** (misal: "Raw Meal" di "Raw Mill 411").
    *   Atur interval jadwal (misal: setiap 1 jam).
3.  **Parameters (Parameter Uji)**:
    *   Tentukan apa yang diuji (misal: SiO2, Al2O3).
    *   Tentukan batas minimum/maksimum standar kualitas.
    *   **Formula Otomatis**: Parameter hitungan (seperti LSF) dengan rumus JavaScript custom.
4.  **Organization**:
    *   Daftarkan Shift (Pagi, Siang, Malam) dan Operator.
    *   Kelola daftar Kategori Sampel dan Tipe Produk Semen.
5.  **System & Data**:
    *   Atur retensi data (berapa hari data disimpan di Hot Storage sebelum dipindah ke Cold Storage).
    *   (BARU) Konfigurasi integrasi dengan Google Sheets untuk ekspor otomatis.

### B. Tahap Operasional (Analis Lab)
Analis bekerja di menu **Dashboard**:

1.  **Data Entry**:
    *   Sistem membuat "Slot Kosong" berdasarkan jadwal untuk setiap sampel.
    *   Masukkan hasil analisa. Nilai hitungan (LSF, SM) muncul otomatis.
    *   Status slot: Scheduled (Abu) -> Partial (Kuning) -> Validated (Hijau).
2.  **Monitoring**:
    *   Tab **Trends** menampilkan grafik pergerakan kualitas 24 jam terakhir.

### C. Tahap Pelaporan
1.  Buka menu **Reports**.
2.  Filter data berdasarkan Tanggal, Sampel, atau Agregasi (Rata-rata Harian/Bulanan).
3.  Sistem otomatis mengambil data gabungan dari Hot Storage dan Cold Archive.

---

## 🏗️ 2. Arsitektur Teknis (Tiered Storage)

Aplikasi ini menggunakan strategi **Hybrid Hot/Cold Storage** untuk efisiensi biaya dan performa.

### Diagram Arsitektur

```mermaid
graph TD
    A[Browser Pengguna] --> B{API Layer (services/api.ts)};
    B --> C{Data < 30 Hari};
    C --> D[Supabase (HOT DB)];
    B --> E{Data > 30 Hari};
    E --> F[Edge Function Proxy];
    F --> G[Neon Postgres (COLD DB)];

    subgraph "Proses Latar Belakang"
        H[Supabase Cron: Harian] --> I[Edge Function: Archiver];
        I --> J{Pindah Data};
        J --> D;
        J --> G;
        
        K[Supabase Cron: Harian] --> L[Edge Function: Export to Sheets];
        L --> D;
        L --> M[Google Sheets API];
    end
```

### Stack Teknologi
*   **Frontend**: React 18, TypeScript, Vite.
*   **UI Framework**: Tailwind CSS, Lucide React.
*   **Database Utama**: Supabase (PostgreSQL).
*   **Database Arsip**: Neon (PostgreSQL) - *Simulasi Cold Storage*.
*   **Backend Logic**: Supabase Edge Functions (Deno).
*   **Integrasi**: Google Sheets API, Google Drive API.

---

## 🔗 3. Fitur Integrasi (Google Sheets)

Aplikasi ini dapat secara otomatis mengekspor data analisis harian ke Google Sheets.

*   **Mekanisme**: Sebuah Supabase Cron Job menjalankan Edge Function setiap hari.
*   **Struktur File**: Function akan membuat file spreadsheet baru setiap bulan (`[Bulan]-[Tahun]`) di folder Google Drive yang telah ditentukan.
*   **Penambahan Data**: Data baru ditambahkan (append) ke baris terakhir dari file bulan berjalan.

**Persiapan (Wajib):**
1.  Buat proyek di **Google Cloud Platform**.
2.  Aktifkan **Google Drive API** dan **Google Sheets API**.
3.  Buat **OAuth 2.0 Client ID** dan simpan kredensialnya (Client ID & Secret).
4.  Buat folder di Google Drive, dan salin **Folder ID**-nya.
5.  Konfigurasi Folder ID dan hubungkan akun Google melalui menu **Configuration > System & Data** di aplikasi.

---

## 📂 4. Struktur Folder

```
/
├── src/
│   ├── components/       # Komponen UI (Modal, Chart, Sidebar)
│   ├── pages/            # Halaman Utama (Dashboard, Config, Report)
│   ├── services/         # Logic API & Komunikasi Database
│   │   ├── api.ts        # Repository Pattern (Titik masuk utama)
│   │   ├── formulaEngine.ts # Logic perhitungan kimia (LSF, SM, dll)
│   │   └── archiveClient.ts # Proxy ke Cold Storage
│   ├── types.ts          # Definisi Tipe TypeScript Global
│   └── constants.ts      # Mock Data & Konstanta Rumus
├── supabase/
│   └── functions/        # Serverless Edge Functions
│       ├── archiver/     # Script pemindahan data otomatis
│       ├── read-archive/ # Script membaca data arsip aman
│       └── export-to-sheets/ # BARU: Script ekspor ke Google Sheets
└── index.html
```

---

## 🛠️ 5. Setup Database (SQL)

Untuk menjalankan aplikasi ini, jalankan script berikut di **Supabase SQL Editor**. Script ini akan membuat tabel, mengaktifkan RLS, dan membuat policy keamanan.

```sql
-- 1. Create Plants Table
create table if not exists plants (
  id uuid default gen_random_uuid() primary key,
  name text not null
);

-- 2. Create Units Table
create table if not exists units (
  id uuid default gen_random_uuid() primary key,
  plant_id uuid references plants(id) on delete cascade,
  name text not null
);

-- 3. Create Sub-Units Table (NEW)
create table if not exists sub_units (
  id uuid default gen_random_uuid() primary key,
  unit_id uuid references units(id) on delete cascade,
  name text not null
);

-- 4. Create Sample Definitions Table (MODIFIED)
create table if not exists sample_definitions (
  id uuid default gen_random_uuid() primary key,
  sub_unit_id uuid references sub_units(id) on delete cascade,
  name text not null,
  category text,
  product_type text,
  schedule_interval_hours int,
  is_active boolean default true
);

-- 5. Create Parameter Templates Table (Library)
create table if not exists parameter_templates (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  code text not null,
  unit text,
  is_calculated boolean default false,
  formula text
);

-- 6. Create Parameters Table
create table if not exists parameters (
  id uuid default gen_random_uuid() primary key,
  sample_definition_id uuid references sample_definitions(id) on delete cascade,
  name text not null,
  code text not null,
  unit text,
  is_calculated boolean default false,
  formula text,
  order_index int default 0,
  min_valid float,
  max_valid float,
  is_displayed_on_card boolean default false
);

-- 7. Create Shifts Table
create table if not exists shifts (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  code text not null,
  start_time text,
  end_time text
);

-- 8. Create Operators Table
create table if not exists operators (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  employee_code text,
  is_active boolean default true
);

-- 9. Create Analysis Records Table (The actual data)
create table if not exists analysis_records (
  id uuid default gen_random_uuid() primary key,
  sample_definition_id uuid references sample_definitions(id) on delete cascade,
  scheduled_time timestamptz not null,
  collected_time timestamptz,
  status text default 'scheduled',
  shift text,
  operator text,
  values jsonb default '{}'::jsonb,
  notes text,
  created_at timestamptz default now()
);

-- 10. Create Settings Table (Configuration)
create table if not exists app_settings (
  key text primary key,
  value text,
  description text,
  updated_at timestamptz default now()
);

-- NEW: Lookup tables
create table if not exists sample_categories (
  id uuid default gen_random_uuid() primary key,
  name text not null unique
);
create table if not exists product_types (
  id uuid default gen_random_uuid() primary key,
  name text not null unique
);

-- Insert Default Retention (30 Days)
insert into app_settings (key, value, description) 
values ('retention_days', '30', 'Days to keep data in Hot Storage before archiving')
on conflict (key) do nothing;

-- 11. Create Archiving Logs Table
create table if not exists archiving_logs (
  id uuid default gen_random_uuid() primary key,
  executed_at timestamptz default now(),
  status text, -- 'success' | 'error'
  records_moved int,
  records_deleted int,
  message text,
  duration_ms int
);

-- 12. Enable Row Level Security (RLS)
alter table plants enable row level security;
alter table units enable row level security;
alter table sub_units enable row level security;
alter table sample_definitions enable row level security;
alter table parameter_templates enable row level security;
alter table parameters enable row level security;
alter table analysis_records enable row level security;
alter table shifts enable row level security;
alter table operators enable row level security;
alter table sample_categories enable row level security;
alter table product_types enable row level security;
alter table app_settings enable row level security;
alter table archiving_logs enable row level security;

-- 13. Create Access Policies (Allow All for Demo)
-- Note: In a production app, these should be restricted (e.g., read-only for public, write for auth).
-- We drop existing policies first to ensure clean application.

drop policy if exists "Enable all access for plants" on plants;
create policy "Enable all access for plants" on plants for all using (true) with check (true);

drop policy if exists "Enable all access for units" on units;
create policy "Enable all access for units" on units for all using (true) with check (true);

drop policy if exists "Enable all access for sub_units" on sub_units;
create policy "Enable all access for sub_units" on sub_units for all using (true) with check (true);

drop policy if exists "Enable all access for sample_definitions" on sample_definitions;
create policy "Enable all access for sample_definitions" on sample_definitions for all using (true) with check (true);

drop policy if exists "Enable all access for parameter_templates" on parameter_templates;
create policy "Enable all access for parameter_templates" on parameter_templates for all using (true) with check (true);

drop policy if exists "Enable all access for parameters" on parameters;
create policy "Enable all access for parameters" on parameters for all using (true) with check (true);

drop policy if exists "Enable all access for analysis_records" on analysis_records;
create policy "Enable all access for analysis_records" on analysis_records for all using (true) with check (true);

drop policy if exists "Enable all access for shifts" on shifts;
create policy "Enable all access for shifts" on shifts for all using (true) with check (true);

drop policy if exists "Enable all access for operators" on operators;
create policy "Enable all access for operators" on operators for all using (true) with check (true);

drop policy if exists "Enable all access for sample_categories" on sample_categories;
create policy "Enable all access for sample_categories" on sample_categories for all using (true) with check (true);

drop policy if exists "Enable all access for product_types" on product_types;
create policy "Enable all access for product_types" on product_types for all using (true) with check (true);

drop policy if exists "Read Settings" on app_settings;
drop policy if exists "Update Settings" on app_settings;
drop policy if exists "Enable all access for app_settings" on app_settings;
create policy "Enable all access for app_settings" on app_settings for all using (true) with check (true);

drop policy if exists "Read Logs" on archiving_logs;
drop policy if exists "Insert Logs" on archiving_logs;
drop policy if exists "Enable all access for archiving_logs" on archiving_logs;
create policy "Enable all access for archiving_logs" on archiving_logs for all using (true) with check (true);
```#   f o r m _ q c  
 