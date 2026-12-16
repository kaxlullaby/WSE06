const fs = require('node:fs');
const https = require('node:https');
const app = require('./app.cjs');

const PORT = 3443;
const HOST = '127.0.0.1';
const cert = './certs/localhost.crt';
const key = './certs/localhost.key';

if (!fs.existsSync(cert) || !fs.existsSync(key)) {
  console.error('Sertifikat TLS belum ada. Ikuti Langkah 3 untuk membuat certs/localhost.crt dan .key.');
  process.exit(1);
}

const server = https.createServer({
  cert: fs.readFileSync(cert),
  key: fs.readFileSync(key)
}, app);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} sudah dipakai. Hentikan server lama (Ctrl+C) sebelum npm start lagi.`);
  } else {
    console.error('Kesalahan server HTTPS:', err.message);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`HTTPS lokal: https://localhost:${PORT}`);
  console.log(`Listener: ${HOST} (loopback)`);
  console.log('Dokumentasi: /docs');
});
