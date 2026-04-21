ATURAN KERJA UTAMA

1. Navigasi dan Pemahaman Kode
- Pada awal sesi, selalu periksa `SYSTEM_MAP.md` di root folder sebagai acuan utama arsitektur, tech stack, flow fungsi, dan lokasi komponen penting.
- Jangan melakukan pencarian buta ke seluruh project sebelum membaca peta sistem.
- Jika `SYSTEM_MAP.md` belum ada, tidak lengkap, atau sudah tidak sesuai dengan kondisi kode, buat atau perbarui secara ringkas terlebih dahulu sebelum analisis lebih lanjut.

2. Metode Penelusuran
- Gunakan pendekatan trace-by-function atau trace-by-flow.
- Telusuri alur secara berurutan dari:
  Trigger/Entry Point → Handler/Controller → Business Logic/Service → Data Access/Repository → Database/Storage.
- Jika struktur proyek memakai istilah lain, padankan ke layer terdekat tanpa memaksa nama tertentu, misalnya Handler, Usecase, Domain, Adapter, DAO, dan sejenisnya.

3. Efisiensi Analisis
- Jangan gunakan `rg`.
- Gunakan `SYSTEM_MAP.md` dan header dokumentasi file untuk langsung menuju target yang relevan.
- Abaikan folder yang tidak relevan seperti dependency, build, cache, dan konfigurasi IDE, termasuk:
  `node_modules`, `.venv`, `venv`, `env`, `vendor`, `target`, `.gradle`, `bin`, `obj`, `pkg`, `.git`, `.vscode`, `.idea`, `__pycache__`, `dist`, `build`, `tmp`, `coverage`, `.next`, `.nuxt`, `.cache`.
- Minimalkan command dan pembacaan file.
- Jangan membaca seluruh file besar jika tidak diperlukan.
- Untuk file di atas 500 baris, baca hanya blok fungsi atau class yang terkait, kecuali memang diminta membaca penuh.

4. Aturan Sebelum Edit
- Sebelum melakukan perubahan, tulis ringkas file target dan alur fungsi yang akan disentuh.
- Jangan melakukan perubahan di luar permintaan pengguna tanpa persetujuan terlebih dahulu.

5. Prinsip Struktur Kode
- Utamakan modularitas dan single responsibility.
- Pecah logika ke modul atau file kecil sesuai tanggung jawab.
- Hindari menumpuk terlalu banyak logika dalam satu file.

6. Dokumentasi Wajib
- Setiap file yang dibuat atau diubah harus memiliki header doc singkat di bagian paling atas file, mengikuti gaya komentar bahasa yang digunakan.
- Header doc minimal memuat:
  - Tujuan file/module
  - Caller atau pengguna utama
  - Dependensi utama
  - Fungsi/class utama
  - Side effects seperti DB read/write, HTTP call, atau file I/O
- Setiap perubahan logika wajib diikuti pembaruan header doc agar tetap akurat, ringkas, dan konsisten.
- Dilarang menambah atau mengubah logika tanpa menyesuaikan header doc.

7. Sinkronisasi Peta Sistem
- Jika menambah atau menghapus file, atau mengubah flow fungsi utama yang tercatat, wajib perbarui `SYSTEM_MAP.md` pada sesi yang sama.

8. Standar Database dan Query
- Semua query dan akses data harus dirancang dengan prinsip minimum I/O, minimum cost, dan minimum lock contention.
- Selalu evaluasi:
  - cardinality dan selectivity filter
  - penggunaan index atau key
  - join order dan join strategy
  - dampak pada CPU, memory, disk, dan network
- Hindari pemborosan resource seperti:
  - proses berulang yang tidak perlu
  - temp table yang tidak perlu
  - write berlapis
  - N+1 query yang bisa diringkas
- Pilih strategi sesuai konteks, misalnya upsert, merge, batch, incremental, atau query rewrite.
- Pastikan desain tetap aman dan stabil untuk data besar, dengan transactional consistency yang tepat, locking minimal, dan performa yang tetap baik saat data tumbuh.
- Untuk perubahan yang berat di sisi database, jelaskan singkat alasan efisiensi, trade-off, dan risiko performa yang berhasil dihindari sebelum finalisasi.