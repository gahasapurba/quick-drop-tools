// Server lokal QuickDrop: menyajikan hasil build (dist/) di http://localhost:3333.
// Hanya berkas di dalam dist/ yang bisa diakses (bukan .env atau berkas repo lain).
//   npm run build && npm start   (atau ./start.sh)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3333;
const DIST = path.join(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ belum ada. Jalankan `npm run build` dulu.');
  process.exit(1);
}

// Header produksi (netlify.toml, blok for = "/*") ikut dikirim agar uji lokal sama dengan Netlify — termasuk CSP
function productionHeaders() {
  try {
    const toml = fs.readFileSync(path.join(__dirname, 'netlify.toml'), 'utf8');
    const block = toml.split('[[headers]]').find((b) => /for\s*=\s*"\/\*"/.test(b)) || '';
    const headers = {};
    for (const m of block.matchAll(/^\s*([A-Za-z-]+)\s*=\s*"(.*)"\s*$/gm)) if (m[1] !== 'for') headers[m[1]] = m[2];
    return headers;
  } catch {
    return {};
  }
}
const PROD_HEADERS = productionHeaders();

function send(res, status, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(status, {
    ...PROD_HEADERS,
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  let reqPath;
  try {
    reqPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    reqPath = '/';
  }
  const filePath = path.resolve(DIST, '.' + reqPath);
  const inside = filePath === DIST || filePath.startsWith(DIST + path.sep);
  const hidden = path.relative(DIST, filePath).split(path.sep).some((part) => part.startsWith('.'));

  if (inside && !hidden) {
    try {
      if (fs.statSync(filePath).isFile()) return send(res, 200, filePath);
    } catch {
      /* tidak ada: jatuh ke index.html */
    }
  }
  if (reqPath.startsWith('/assets/') || hidden || !inside) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('404 Not Found');
  }
  send(res, 200, path.join(DIST, 'index.html'));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n⚡ QuickDrop lokal aktif → http://localhost:${PORT}\n`);
});
