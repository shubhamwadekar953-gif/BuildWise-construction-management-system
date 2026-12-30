// Tells the Vercel configuration where the API runs. The address is public, not a secret.
//   node scripts/api-address.js https://your-api-host     writes it to vercel.json
//   node scripts/api-address.js check                     fails while no address is set (used by the Vercel build)
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'vercel.json');
const text = fs.readFileSync(file, 'utf8');
const current = /"destination": "(https:\/\/[^/"]+)\/api\//.exec(text)[1];
const wanted = process.argv[2];
const stop = (message) => { console.error(message); process.exit(1); };

if (wanted === 'check') {
  if (current.endsWith('.invalid')) stop('vercel.json does not know the API yet. Run "node scripts/api-address.js https://your-api-host", commit vercel.json and deploy again.');
  console.log(`API address: ${current}`);
} else {
  let url;
  try { url = new URL(wanted); } catch { stop('Usage: node scripts/api-address.js https://your-api-host'); }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.username) stop('Give the https address of the API host only, for example https://buildwise-api-1234.onrender.com');
  fs.writeFileSync(file, text.split(current).join(url.origin).split(current.replace('https:', 'wss:')).join(url.origin.replace('https:', 'wss:')));
  console.log(`vercel.json now sends /api to ${url.origin}`);
}
