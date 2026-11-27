# STAR — Student Transportation & Assisted Rides (Lazuardi)

**Transportasi dan Pendampingan Siswa** · *Safe Rides, Brighter Futures.*  
Dikelola oleh **Lazuardi General Affairs** · Target domain produksi: `star.lazuardi.sch.id`.

---

## Ringkasan Analisis & Desain Arsitektur Sistem

1. **Pemetaan Struktur Excel Operasional (`RESOURCES DATA ANTARA JEMPUT.xlsx`)**  
   - Kolom `A`–`M`: Nomor urut, ID Siswa (`school_student_id`), Nama Siswa, Jenjang, Kelas, Nama Panggilan, Alamat, Telepon/HP (dipertahankan sebagai string agar angka `0` di depan tidak hilang), Tanggal Mulai, Jenis Layanan (`BP`/`B`/`P`/`B+`/`P+`), Pengemudi, Kode Mobil, dan Tarif.  
   - Kolom `N`–`BW`: Pasangan harian **Berangkat (`B`)** dan **Pulang (`P`)** untuk tanggal `1` s.d. `31` dengan baris header gabungan (`merged cells`) — hanya hari kalender valid pada bulan terkait yang dihitung (Februari `28`/`29`, November `30`, dsb.).  
   - Kolom `BX`–`CE`: Total B, Total P, Total Perjalanan, Kondisi (`BP`/`B`/`P`), Total Tagihan Siswa, Kolom Check/Persentase, Fee Lazuardi, dan Keterangan.
2. **Penanganan Anomali & Data Tidak Lengkap**  
   - Baris `Total` / `Subtotal` / header grup dan baris kosong otomatis dipisahkan agar tidak masuk sebagai data siswa.  
   - Sel error Excel (`#REF!`, `#VALUE!`, `#NAME?`, `#DIV/0!`) ditandai dengan peringatan verifikasi saat pratinjau import.  
   - ID siswa kosong atau bernilai `New` otomatis diberikan `Temporary ID` (`TMP-YYYY-XXXX`) dan ditandai `needs_id_verification = true`.  
   - Kode kendaraan seperti `K1 OFF` dipisahkan menjadi kode kendaraan bersih (`K1`) dan status kendaraan (`Off`).
3. **Pencegahan Duplikasi & Resolusi Konflik**  
   - Pencocokan siswa memprioritaskan `school_student_id` unik; nama yang identik/mirip ditandai untuk konfirmasi manual (`keep_old`, `use_new`, `merge_by_name`, `skip`) dan tidak pernah digabung otomatis tanpa konfirmasi.
4. **Temuan Formula & Aturan Billing Fleksibel (Tanpa Hardcoding)**  
   - Pola formula seperti `75%`, `60%`, `30%`, serta kode `B+`/`P+` bersifat **konfigurabel** di modul **Aturan & Simulasi Tarif (`BILLING_RULES` & `FEE_RULES`)**. Admin Finance dapat menyimulasikan dan mengonfirmasi aturan sebelum mengunci tagihan (`Draft` → `Final`).
5. **Arsitektur Database Google Sheets API v4 (36 Worksheet Inti)**  
   - `USERS`, `ROLE_PERMISSIONS`, `STUDENTS`, `GUARDIANS`, `DRIVERS`, `ASSISTANTS`, `VEHICLES`, `AREAS`, `ROUTES`, `SERVICE_TYPES`, `TARIFFS`, `ASSIGNMENTS`, `OPERATIONAL_CALENDAR`, `DAILY_TRIPS`, `DAILY_ATTENDANCE`, `STUDENT_RIDE_EVENTS`, `STUDENT_HANDOVERS`, `SAFETY_CHECKLIST_TEMPLATES`, `SAFETY_CHECKLIST_RESULTS`, `VEHICLE_INSPECTIONS`, `MAINTENANCE`, `VEHICLE_REPLACEMENTS`, `SERVICE_CHANGES`, `BILLING_RULES`, `INVOICES`, `INVOICE_ITEMS`, `FEE_RULES`, `LAZUARDI_FEES`, `PAYMENTS`, `INCIDENTS`, `EMERGENCY_CONTACTS`, `NOTIFICATIONS`, `IMPORT_LOGS`, `AUDIT_LOGS`, `WRITE_OPERATIONS`, `SETTINGS`.
6. **Alur Kerja Berbasis 6 Role (RBAC + Record-Level Scoping)**  
   - `super_admin`: Kendali penuh sistem, user, hak akses, database, backup/restore, dan rollover.  
   - `admin_ga`: Pengelolaan master data, penempatan siswa B/P terpisah, monitoring harian, STAR Care, dan ekspor laporan.  
   - `pengemudi` & `pendamping`: Tampilan mobile-first khusus armada/siswa yang ditugaskan saja (tanpa data tarif/tagihan).  
   - `finance`: Aturan tarif, simulasi, tagihan bulanan (dengan kunci `Final`), Fee Lazuardi, rekap pengemudi/mitra, dan pembayaran.  
   - `manajemen`: Akses baca (*read-only*) ke seluruh dashboard, executive KPI, monitoring, dan laporan.

---

## Panduan Setup & Deployment (17 Langkah Operasional)

### 1. Menjalankan Aplikasi Secara Lokal (Mode Sandbox atau Produksi)
```bash
npm install
cp .env.example .env
npm run dev
```
Aplikasi berjalan pada `http://localhost:3000`. Jika kredensial Google Sheets belum diisi di `.env`, STAR otomatis berjalan dalam **Mode Sandbox** menggunakan data contoh fiktif lokal (`.star-sandbox-db.json`).

### 2. Membuat Project Google Cloud
1. Buka [Google Cloud Console](https://console.cloud.google.com/).
2. Buat project baru, misalnya `star-lazuardi-transport`.

### 3. Mengaktifkan Google Sheets API (dan Google Drive API opsional)
1. Masuk ke menu **APIs & Services → Library**.
2. Cari **Google Sheets API** lalu klik **Enable**.
3. (Opsional) Aktifkan **Google Drive API** jika perlu pencarian metadata file.

### 4. Membuat Service Account & JSON Key
1. Masuk ke **IAM & Admin → Service Accounts → Create Service Account** (misal nama: `star-sheets-service`).
2. Buka tab **Keys → Add Key → Create new key → JSON**.
3. Simpan file JSON dengan aman dan **jangan pernah** di-commit ke GitHub. Catat `client_email` (`GOOGLE_CLIENT_EMAIL`) dan `private_key` (`GOOGLE_PRIVATE_KEY`).

### 5. Membuat Spreadsheet Google Database STAR & Membagikan Akses
1. Buat Google Spreadsheet baru di Google Drive sekolah (misal: `STAR Lazuardi Database`).
2. Salin **Spreadsheet ID** dari URL (`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`).
3. Klik tombol **Share**, tambahkan alamat email Service Account (`client_email`) sebagai **Editor**.

### 6. Mengonfigurasi Google OAuth (`@lazuardi.sch.id`)
1. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **Internal** (jika semua pengguna memakai Google Workspace `@lazuardi.sch.id`) atau **External** dengan pembatasan domain di aplikasi.
   - Isi nama aplikasi `STAR Lazuardi`.
2. Masuk ke **Credentials → Create Credentials → OAuth client ID (Web application)**:
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `https://star.lazuardi.sch.id`
   - **Authorized redirect URIs** (untuk integrasi callback bila dibutuhkan):
     - `http://localhost:3000`
     - `https://star.lazuardi.sch.id`
3. Salin **Client ID** ke `GOOGLE_CLIENT_ID` dan `VITE_GOOGLE_CLIENT_ID` (serta `GOOGLE_CLIENT_SECRET`).

### 7. Mengisi Environment Variables
Salin `.env.example` menjadi `.env` (lokal) atau atur di Vercel Environment Variables:
- `APP_URL=https://star.lazuardi.sch.id`
- `AUTH_URL=https://star.lazuardi.sch.id`
- `AUTH_SECRET=<string-acak-minimal-32-karakter>`
- `ALLOWED_GOOGLE_DOMAIN=lazuardi.sch.id`
- `GOOGLE_CLIENT_ID=...`
- `GOOGLE_CLIENT_SECRET=...`
- `VITE_GOOGLE_CLIENT_ID=...` (harus sama dengan `GOOGLE_CLIENT_ID`)
- `GOOGLE_SPREADSHEET_ID=...`
- `GOOGLE_CLIENT_EMAIL=...`
- `GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"`
- `ADMIN_BOOTSTRAP_SECRET=<rahasia-aktivasi-super-admin-pertama>`

> **Catatan `GOOGLE_PRIVATE_KEY`**: Saat menempel ke `.env` atau Vercel, pastikan karakter baris baru dipertahankan atau ditulis sebagai `\n`. Backend STAR otomatis menormalkan `\n` secara aman.

### 8. Menghubungkan Repository GitHub & Deploy ke Vercel
1. Push kode ke repository GitHub pribadi organisasi Lazuardi.
2. Buka [Vercel](https://vercel.com/) → **Add New Project** → pilih repository STAR.
3. Build command: `npm run build` · Output directory: `dist` (file `vercel.json` sudah mengarahkan `/api/*` ke serverless handler `api/index.ts`).
4. Masukkan seluruh Environment Variables dari langkah 7 ke **Project Settings → Environment Variables**.
5. Klik **Deploy**.

### 9. Menghubungkan Domain `star.lazuardi.sch.id`
1. Di Vercel **Settings → Domains**, tambahkan `star.lazuardi.sch.id`.
2. Tambahkan record DNS (`CNAME` atau `A`) pada panel DNS `lazuardi.sch.id` sesuai instruksi Vercel hingga SSL aktif.

### 10. Mengaktifkan Super Admin Pertama (First-Run Bootstrap)
1. Buka `https://star.lazuardi.sch.id` untuk pertama kalinya.
2. Jika tabel `USERS` masih kosong, halaman login menampilkan formulir **Aktivasi Super Admin Pertama**.
3. Masukkan Nama, Username, Email `@lazuardi.sch.id` (opsional), Password minimal 8 karakter, dan `ADMIN_BOOTSTRAP_SECRET` (jika dikonfigurasi di environment).
4. Setelah akun dibuat, formulir bootstrap otomatis tertutup permanen.

### 11. Inisialisasi 36 Worksheet Google Sheets
1. Login sebagai Super Admin, buka menu **Administration → Pengaturan Sistem**.
2. Klik **Test Connection / Check Schema** untuk memverifikasi Service Account terhubung ke Spreadsheet.
3. Klik **Initialize Missing Worksheets & Headers** agar seluruh 36 worksheet dan header kolom otomatis terbentuk.

### 12. Menambahkan Pengguna Google SSO & Akun Pengemudi/Pendamping
1. Buka **Administration → Manajemen Pengguna**.
2. Untuk Staf GA / Finance / Manajemen: masukkan email resmi `@lazuardi.sch.id` agar dapat masuk memakai tombol **Sign in with Google**.
3. Untuk Pengemudi / Petugas Pendamping: buat akun internal (username + password sementara) dan tautkan ke `driver_id` / `assistant_id` terkait.

### 13. Migrasi Data dari File Excel Operasional
1. Buka **Administration → Import Data Excel**.
2. Unggah file `.xlsx` (atau unduh contoh struktur dengan tombol **Unduh Contoh Struktur Excel**).
3. Pilih worksheet bulan yang diinginkan, periode, mode import, dan strategi konflik, periksa laporan anomali (subtotal, `#REF!`, `New`, `OFF`), lalu klik **Konfirmasi & Import**.

### 14. Verifikasi Aturan Tarif & Fee Lazuardi
1. Buka **Billing & Finance → Aturan & Simulasi Tarif**.
2. Konfigurasikan aturan persentase/bertingkat (termasuk aturan `B+`/`P+` bila digunakan) dan jalankan **Simulasi Tagihan**.
3. Setelah hasil simulasi sesuai, buat Draft Tagihan lalu lakukan **Finalisasi Invoice** (terkunci permanen setelah berstatus `Final`).

### 15. Operasional Harian & STAR Care
- Pengemudi & Petugas Pendamping login dari ponsel untuk mengisi **Checklist Keselamatan Harian**, status trip **Berangkat / Pulang**, **Absensi Siswa**, status **Naik/Turun & Serah Terima**, serta **Laporan Insiden**.
- Admin GA memantau progres real-time melalui **Monitoring Harian**.

### 16. Backup Rutin & Rollover Tahun Ajaran
- Lakukan backup manual berkala melalui **Administration → Backup, Restore & Rollover** (unduh file `.json`).
- Pada pergantian tahun ajaran, gunakan fitur **Rollover Tahun Ajaran Baru** (hanya menyalin tahun ajaran siswa aktif, tanpa menyalin invoice atau absensi historis).

### 17. Troubleshooting Masalah Koneksi Umum
- **Error `PERMISSION_DENIED` dari Google Sheets**: Pastikan email Service Account sudah ditambahkan sebagai **Editor** pada Google Spreadsheet yang benar.
- **Error `INVALID_GRANT` atau kunci privat gagal di-parse**: Periksa ulang `GOOGLE_PRIVATE_KEY` agar diapit tanda kutip dan tidak kehilangan baris `BEGIN/END PRIVATE KEY`.
- **Login Google gagal**: Pastikan email terdaftar di worksheet `USERS` dengan status `Aktif`, berdomain `@lazuardi.sch.id`, dan `VITE_GOOGLE_CLIENT_ID` cocok dengan Origin domain di Google Cloud Console.
- **Data tidak langsung berubah di Google Sheets**: STAR menggunakan cache baca TTL 30 detik yang otomatis dibersihkan setiap penulisan dari aplikasi; klik tombol **Muat Ulang** pada tabel jika Anda mengedit sheet langsung secara manual.
