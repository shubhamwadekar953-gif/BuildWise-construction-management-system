// Serves the production build on http://localhost:4300 with the API behind it, using the security
// headers of deploy/nginx.conf. The service worker, and so the installed app, only exists in this build.
// Usage: npm run build && npm run preview   (database and API must be running)
const http = require('http'), fs = require('fs'), net = require('net'), path = require('path');
const root = path.join(__dirname, '..'), dist = path.join(root, 'dist', 'build-wise');
const port = Number(process.env.PORT) || 4300, api = Number(process.env.API_PORT) || 3000;
const csp = /Content-Security-Policy "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'deploy', 'nginx.conf'), 'utf8'))[1];
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('No build found. Run "npm run build" first.'); process.exit(1); }

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (/^\/(api|socket\.io)\//.test(url)) {
    const up = http.request({ host: '127.0.0.1', port: api, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(up);
    return;
  }
  let file = dist;
  try { file = path.join(dist, decodeURIComponent(url)); } catch { /* malformed address: fall through to the start page */ }
  const inside = file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
  // A missing file must be a 404: the service worker would otherwise store the start page in its place.
  if (!inside && path.extname(url)) { res.writeHead(404); res.end(); return; }
  if (!inside) file = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Security-Policy': csp, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
});
server.on('upgrade', (req, client, head) => {
  const up = net.connect(api, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    up.write(head); up.pipe(client); client.pipe(up);
  });
  up.on('error', () => client.destroy()); client.on('error', () => up.destroy());
});
server.listen(port, '127.0.0.1', () => console.log(`BuildWise preview: http://localhost:${port}`));
