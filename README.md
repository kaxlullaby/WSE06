# Praktikum 06 - Keamanan Dasar Web Service

Proyek lokal pendidikan, tidak layak dipublikasi tanpa hardening produksi.

| | |
| --- | --- |
| **Nama** | Resdhika rifki julion tieono |
| **NIM** | 240104040134 |
| **Kelas** | TI24A |
| **Mata Kuliah** | Web Service Engineering |
| **Dosen Pengampu** | Muhayat, M.IT |
| **Modul** | Praktikum 06 - Autentikasi, Otorisasi, API Key/Token, Enkripsi, TLS, dan Ancaman API |
| **Studi Kasus** | Layanan Katalog Buku Perpustakaan Kampus |

Laporan lengkap: [`docs/laporan-praktikum06.md`](docs/laporan-praktikum06.md)

## Persiapan

1. Node.js 24.x, npm, OpenSSL, VS Code.
2. `npm ci` atau `npm install express@5.3.0 swagger-ui-express@5.0.1 --save-exact`.
3. Salin `.env.example` menjadi `.env`, lalu isi rahasia sendiri (minimal 12 karakter untuk ketiga nilai).
   API key acak dapat dibuat dengan:
   `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`
4. Buat sertifikat lokal (berlaku 7 hari):

   ```
   openssl req -x509 -newkey rsa:2048 -sha256 -days 7 -nodes -keyout certs/localhost.key -out certs/localhost.crt -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
   ```

5. `npm run docs`, lalu `npm start`.
6. Akses `https://localhost:3443/docs` hanya setelah memasang trust sertifikat **khusus lingkungan lokal**,
   atau gunakan client yang mempercayai sertifikat lokal lewat `NODE_EXTRA_CA_CERTS`.
7. Jalankan pengujian otomatis dari terminal kedua. Atur `NODE_EXTRA_CA_CERTS` terlebih dahulu:
   - Command Prompt: `set NODE_EXTRA_CA_CERTS=%CD%\certs\localhost.crt`
   - Git Bash: `export NODE_EXTRA_CA_CERTS="$PWD/certs/localhost.crt"`

   Lalu jalankan `npm run testapi` (Langkah 9) dan `npm run testthreat` (Langkah 10).

Jangan pernah menonaktifkan verifikasi TLS (`NODE_TLS_REJECT_UNAUTHORIZED=0`).

## Skrip npm

| Perintah | Fungsi |
| --- | --- |
| `npm start` | Menjalankan server HTTPS di `https://localhost:3443` (`node --env-file=.env server.cjs`) |
| `npm run docs` | Membuat `docs/openapi.json` |
| `npm run testapi` | Uji otomatis Langkah 9 (`client.cjs`) |
| `npm run testthreat` | Uji 15 skenario ancaman Langkah 10 (`test-ancaman.cjs`) |

## Endpoint

| Endpoint | Akses | Status berhasil |
| --- | --- | --- |
| `GET /health` | Publik | 200 |
| `POST /auth/login` | `x-api-key` + username/password | 200 + `access_token` |
| `POST /auth/logout` | Bearer token | 204 |
| `GET /api/buku` | reader atau admin | 200 |
| `GET /api/buku/:id` | reader atau admin | 200 |
| `POST /api/buku` | admin | 201 + header `Location` |
| `PUT /api/buku/:id` | admin | 200 |
| `DELETE /api/buku/:id` | admin | 204 |
| `GET /openapi.json`, `GET /docs` | Publik (khusus latihan lokal) | 200 |

## Akun kelas

Username `admin` (role admin) dan `pembaca` (role reader). Password dibaca dari `.env` dan tidak disimpan di kode.
Token opaque berlaku 15 menit dan tersimpan (sebagai hash SHA-256) di memori proses.

## Kontrol keamanan

- Rahasia (`API_KEY`, `ADMIN_PASSWORD`, `READER_PASSWORD`) di `.env`, tidak masuk repository.
- Password di-hash dengan **scrypt** + salt acak 16 byte; pembanding memakai `timingSafeEqual`.
- **API key** (`x-api-key`) wajib pada login; ini identitas aplikasi, bukan identitas pengguna.
- **Bearer token opaque** (32 byte acak, 64 hex), kedaluwarsa 15 menit, dicabut saat logout.
- **RBAC**: reader hanya `GET`; admin boleh `POST`, `PUT`, `DELETE`.
- **Rate limit login**: setelah 5 kegagalan dalam 60 detik dari IP yang sama, percobaan berikutnya memperoleh 429.
- **Validasi input**: ID, query `q`, body hanya `judul` (1-120 karakter) dan `tersedia` (boolean); field lain ditolak.
- Batas body 10 KB (413), wajib `application/json` untuk login/POST/PUT (415).
- Header: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; `X-Powered-By` dimatikan.
- **HTTPS/TLS** lokal dengan sertifikat self-signed, listener hanya di `127.0.0.1`.
- **OpenAPI 3.1.0** dengan security scheme `ClientApiKey` dan `BearerAuth`, dapat dicoba lewat Swagger UI.

## Hasil pengujian

| Suite | Hasil |
| --- | --- |
| `client.cjs` (Langkah 9) | 12/12 lulus |
| `test-ancaman.cjs` (Langkah 10, matriks 15 skenario) | 15/15 lulus |

Output terminal ada di `docs/hasil-pengujian.txt`. Screenshot tiap skenario Langkah 10 ada di
`docs/screenshots/tabel-o-01.png` sampai `tabel-o-15.png`.

## Struktur proyek

```
praktikum06-keamanan-api/
  .env                 (rahasia; jangan dikumpulkan)
  .env.example
  .gitignore
  package.json
  package-lock.json
  app.cjs
  server.cjs
  client.cjs
  test-ancaman.cjs
  README.md
  src/
    errors.cjs
    books.cjs
    security.cjs
  scripts/
    generate-openapi.cjs
    capture-tabel-o.cjs
  docs/
    openapi.json
    hasil-pengujian.txt
    tabel-o-capture.json
    laporan-praktikum06.md
    screenshots/
  samples/
    login-admin.json
    login-pembaca.json
    buku-baru.json
    buku-salah.json
  certs/
    localhost.crt       (lokal; jangan dikumpulkan)
    localhost.key       (private key; jangan dikumpulkan)
```

Saat dikumpulkan, `.env`, `certs/*.key`, `certs/*.crt`, `node_modules`, serta token atau screenshot yang memuat rahasia harus dikecualikan.

## Batas desain

Belum ada database, audit trail formal, secret manager, sesi persisten, rotasi kunci terjadwal, rate limiting
terdistribusi, atau PKI publik. Data buku dan token hilang ketika server restart. Jangan commit `.env` dan private key.
