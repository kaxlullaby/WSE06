// Jalankan dengan: npm run testapi   (= node --env-file=.env client.cjs)
// Untuk sertifikat self-signed lokal, atur NODE_EXTRA_CA_CERTS sebelum proses Node dimulai:
//   set NODE_EXTRA_CA_CERTS=%CD%\certs/localhost.crt   (Windows/cmd)
//   export NODE_EXTRA_CA_CERTS="$PWD/certs/localhost.crt"  (bash)
// Token tidak dicetak agar laporan tidak membocorkan rahasia.
const BASE = 'https://localhost:3443';
const API_KEY = process.env.API_KEY;
const checks = [];

async function send(method, path, body, headers = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Accept: 'application/json',
      ...headers,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000)
  });
  const raw = await response.text();
  let payload = null;
  if (raw) { try { payload = JSON.parse(raw); } catch {} }
  return { status: response.status, payload, location: response.headers.get('location'), raw };
}

function record(label, got, expected) {
  const pass = got === expected;
  checks.push(pass);
  if (pass) {
    console.log(`PASS ${label}: ${got}`);
  } else {
    console.log(`FAIL ${label}: ${got} (harapan ${expected})`);
  }
}

async function login(username, password) {
  return send('POST', '/auth/login', { username, password }, { 'x-api-key': API_KEY });
}

async function main() {
  // 1. Login admin
  const admin = await login('admin', process.env.ADMIN_PASSWORD);
  record('Login admin', admin.status, 200);
  if (admin.status !== 200) throw new Error('Login admin gagal, periksa .env');
  const a = { Authorization: `Bearer ${admin.payload.data.access_token}` };

  // 2. Login pembaca
  const reader = await login('pembaca', process.env.READER_PASSWORD);
  record('Login pembaca', reader.status, 200);
  if (reader.status !== 200) throw new Error('Login pembaca gagal, periksa .env');
  const r = { Authorization: `Bearer ${reader.payload.data.access_token}` };

  // 3. Request tanpa token
  record('Tanpa token', (await send('GET', '/api/buku')).status, 401);

  // 4. API Key salah
  const badKey = await send('POST', '/auth/login',
    { username: 'admin', password: process.env.ADMIN_PASSWORD },
    { 'x-api-key': 'salah-bukan-api-key' });
  record('API key salah', badKey.status, 401);

  // 5. Reader membaca katalog
  record('Reader membaca katalog', (await send('GET', '/api/buku', undefined, r)).status, 200);

  // 6. Reader ditolak saat menulis
  const readerPost = await send('POST', '/api/buku',
    { judul: 'Tidak boleh', tersedia: true }, r);
  record('Reader ditolak saat POST', readerPost.status, 403);

  // 7. Admin berhasil membuat buku
  const created = await send('POST', '/api/buku',
    { judul: 'Keamanan API Dasar', tersedia: true }, a);
  record('Admin membuat buku', created.status, 201);

  // 8. Pemeriksaan header Location
  if (created.status === 201) {
    const id = created.payload.data.id;
    record('Header Location', created.location, `/api/buku/${id}`);

    // 9. Admin menghapus buku
    record('Admin menghapus buku',
      (await send('DELETE', `/api/buku/${id}`, undefined, a)).status, 204);
  } else {
    record('Header Location', created.location, 'tergantung 201');
    record('Admin menghapus buku', 'dilewati', 204);
  }

  // 10. Validasi tipe data
  const invalid = await send('POST', '/api/buku',
    { judul: 'Tidak valid', tersedia: 'true' }, a);
  record('Validasi tipe data', invalid.status, 400);

  // 11. Logout admin
  record('Logout admin', (await send('POST', '/auth/logout', undefined, a)).status, 204);

  // 12. Token yang dicabut ditolak
  record('Token setelah logout', (await send('GET', '/api/buku', undefined, a)).status, 401);

  const passed = checks.filter(Boolean).length;
  console.log(`HASIL: ${passed}/${checks.length} LULUS`);
  if (checks.some((x) => !x)) process.exitCode = 1;
}

main().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exitCode = 1;
});
