// 15 pengujian ancaman API (Langkah 10 modul), hanya terhadap server localhost sendiri.
// Jalankan: npm run testthreat   (= node --env-file=.env test-ancaman.cjs)
// Skenario 429 (rate limit) dijalankan TERAKHIR agar tidak mengganggu pengujian login lain.
const BASE = 'https://localhost:3443';
const API_KEY = process.env.API_KEY;
const results = [];

async function send(method, path, body, headers = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Accept: 'application/json',
      ...headers,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    signal: AbortSignal.timeout(5000)
  });
  const raw = await response.text();
  let payload = null;
  if (raw) { try { payload = JSON.parse(raw); } catch {} }
  return { status: response.status, payload, raw, contentType: response.headers.get('content-type') };
}

function login(username, password, apiKey = API_KEY) {
  return send('POST', '/auth/login', { username, password }, { 'x-api-key': apiKey });
}

function check(no, skenario, req, expected, actual, actualCode) {
  const pass = actual === expected.status &&
    (expected.code === undefined || actualCode === expected.code);
  results.push({ no, skenario, req, expected: expected.label, actual: `${actual}${actualCode ? ' ' + actualCode : ''}`, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} #${no} ${skenario}: ${actual}${actualCode ? ' ' + actualCode : ''} (harapan ${expected.label})`);
}

async function main() {
  // Pastikan docs sudah digenerate
  let s;
  let code;

  // 01 GET /api/buku tanpa Authorization -> 401 TOKEN_REQUIRED
  s = await send('GET', '/api/buku');
  check(1, 'GET /api/buku tanpa Authorization', 'GET /api/buku',
    { status: 401, code: 'TOKEN_REQUIRED', label: '401 TOKEN_REQUIRED' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 02 Login dengan x-api-key salah -> 401 INVALID_API_KEY
  s = await send('POST', '/auth/login',
    { username: 'admin', password: process.env.ADMIN_PASSWORD },
    { 'x-api-key': 'salah-bukan-api-key' });
  check(2, 'Login dengan x-api-key salah', 'POST /auth/login (x-api-key salah)',
    { status: 401, code: 'INVALID_API_KEY', label: '401 INVALID_API_KEY' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 03 Login dengan password salah -> 401 INVALID_CREDENTIALS
  s = await login('admin', 'password-salah-tentu-saja');
  check(3, 'Login dengan password salah', 'POST /auth/login (password salah)',
    { status: 401, code: 'INVALID_CREDENTIALS', label: '401 INVALID_CREDENTIALS' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // Siapkan token untuk skenario berikut
  const reader = await login('pembaca', process.env.READER_PASSWORD);
  if (reader.status !== 200) throw new Error('Login pembaca gagal, periksa .env');
  const rtok = { Authorization: `Bearer ${reader.payload.data.access_token}` };

  // 05 Reader POST /api/buku -> 403 FORBIDDEN
  s = await send('POST', '/api/buku', { judul: 'Ditolak', tersedia: true }, rtok);
  check(5, 'Reader POST /api/buku', 'POST /api/buku (token reader)',
    { status: 403, code: 'FORBIDDEN', label: '403 FORBIDDEN' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  const admin = await login('admin', process.env.ADMIN_PASSWORD);
  if (admin.status !== 200) throw new Error('Login admin gagal, periksa .env');
  const atok = { Authorization: `Bearer ${admin.payload.data.access_token}` };

  // 06 Admin POST dengan tersedia berupa string -> 400 INVALID_BOOK
  s = await send('POST', '/api/buku', { judul: 'API Tidak Valid', tersedia: 'true' }, atok);
  check(6, 'Admin POST tersedia string', 'POST /api/buku (tersedia: "true")',
    { status: 400, code: 'INVALID_BOOK', label: '400 INVALID_BOOK' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 07 GET /api/buku/abc dengan token -> 400 INVALID_ID
  s = await send('GET', '/api/buku/abc', undefined, atok);
  check(7, 'GET /api/buku/abc dengan token', 'GET /api/buku/abc',
    { status: 400, code: 'INVALID_ID', label: '400 INVALID_ID' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 08 GET /api/buku/999 dengan token -> 404 BOOK_NOT_FOUND
  s = await send('GET', '/api/buku/999', undefined, atok);
  check(8, 'GET /api/buku/999 dengan token', 'GET /api/buku/999',
    { status: 404, code: 'BOOK_NOT_FOUND', label: '404 BOOK_NOT_FOUND' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 09 Token acak (64 hex valid format, bukan token terdaftar) -> 401 INVALID_TOKEN
  s = await send('GET', '/api/buku', undefined,
    { Authorization: `Bearer ${'a1'.repeat(32)}` });
  check(9, 'Token acak atau kedaluwarsa', 'GET /api/buku (token acak 64 hex)',
    { status: 401, code: 'INVALID_TOKEN', label: '401 INVALID_TOKEN' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 10 Token setelah logout -> 401 INVALID_TOKEN
  const admin2 = await login('admin', process.env.ADMIN_PASSWORD);
  const a2 = { Authorization: `Bearer ${admin2.payload.data.access_token}` };
  await send('POST', '/auth/logout', undefined, a2);
  s = await send('GET', '/api/buku', undefined, a2);
  check(10, 'Token setelah logout', 'GET /api/buku (token sudah logout)',
    { status: 401, code: 'INVALID_TOKEN', label: '401 INVALID_TOKEN' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // Token segar untuk skenario #11-#12: token pada #10 sudah dicabut, dan
  // middleware autentikasi berjalan SEBELUM validasi content-type, sehingga
  // token mati membuat 415 tidak pernah teruji (didahului 401).
  const admin3 = await login('admin', process.env.ADMIN_PASSWORD);
  if (admin3.status !== 200) throw new Error('Login admin token segar gagal, periksa .env');
  const a3 = { Authorization: `Bearer ${admin3.payload.data.access_token}` };

  // 11 Content-Type text/plain saat POST admin -> 415 UNSUPPORTED_MEDIA_TYPE
  s = await fetch(BASE + '/api/buku', {
    method: 'POST',
    headers: { Accept: 'application/json', Authorization: a3.Authorization, 'Content-Type': 'text/plain' },
    body: 'judul=ditolak&tersedia=true',
    signal: AbortSignal.timeout(5000)
  }).then(async (r) => {
    const raw = await r.text();
    let payload = null;
    if (raw) { try { payload = JSON.parse(raw); } catch {} }
    return { status: r.status, payload };
  });
  check(11, 'Content-Type text/plain saat POST admin', 'POST /api/buku (Content-Type: text/plain)',
    { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', label: '415 UNSUPPORTED_MEDIA_TYPE' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 12 Body lebih dari 10 KB -> 413 PAYLOAD_TOO_LARGE
  s = await send('POST', '/api/buku',
    { judul: 'x'.repeat(11 * 1024), tersedia: true }, atok);
  check(12, 'Body lebih dari 10 KB', 'POST /api/buku (body ~11KB)',
    { status: 413, code: 'PAYLOAD_TOO_LARGE', label: '413 PAYLOAD_TOO_LARGE' },
    s.status, s.payload && s.payload.error && s.payload.error.code);

  // 13 GET /health -> 200
  s = await send('GET', '/health');
  check(13, 'GET /health', 'GET /health', { status: 200, label: '200' }, s.status);

  // 14 GET /openapi.json -> 200
  s = await send('GET', '/openapi.json');
  check(14, 'GET /openapi.json', 'GET /openapi.json', { status: 200, label: '200' }, s.status);

  // 15 GET /docs/ -> 200 HTML
  s = await send('GET', '/docs/');
  const isHtml = (s.contentType || '').includes('text/html') || (s.raw || '').includes('swagger');
  check(15, 'GET /docs/ (200 HTML)', 'GET /docs/',
    { status: 200, label: isHtml ? '200 HTML' : '200 HTML' }, s.status);

  // 04 Enam login gagal dalam 60 detik dari IP sama -> 429 (TERAKHIR)
  let lastStatus = null;
  let lastCode = null;
  for (let i = 1; i <= 5; i++) {
    const f = await login('admin', `percobaan-gagal-${i}-xx`);
    lastStatus = f.status;
    lastCode = f.payload && f.payload.error && f.payload.error.code;
    if (f.status !== 401) break;
  }
  const sixth = await login('admin', 'percobaan-gagal-keenam-xx');
  check(4, 'Enam login gagal dalam 60 detik (percobaan ke-6)', 'POST /auth/login x6 (password salah)',
    { status: 429, code: 'TOO_MANY_ATTEMPTS', label: '429 TOO_MANY_ATTEMPTS' },
    sixth.status, sixth.payload && sixth.payload.error && sixth.payload.error.code);
  console.log(`  (catatan: percobaan 1-5: status terakhir ${lastStatus} ${lastCode || ''})`);

  // Ringkasan
  console.log('');
  console.log('Matriks pengujian ancaman API:');
  console.log('No | Skenario | Expected | Actual | Status');
  for (const r of results) {
    console.log(`${String(r.no).padStart(2)} | ${r.skenario} | ${r.expected} | ${r.actual} | ${r.pass ? 'PASS' : 'FAIL'}`);
  }
  const passed = results.filter((r) => r.pass).length;
  console.log(`HASIL: ${passed}/${results.length} LULUS`);
  if (results.some((r) => !r.pass)) process.exitCode = 1;
}

main().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exitCode = 1;
});
