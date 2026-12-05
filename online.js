// npm run online: starts the game together with a free Cloudflare "quick tunnel", so friends on any
// network (other Wi-Fi, mobile data) can join. Phones on your Wi-Fi can still use the local address.
//
// The tunnel gives a random https://….trycloudflare.com address. It needs no account, but the address
// changes every time you start it: game codes keep working, links shared earlier do not.
// The game keeps running on this computer, so it has to stay on and awake while people play.
//
// Needs cloudflared:  Windows  winget install --id Cloudflare.cloudflared
//                     Mac      brew install cloudflared
//                     Linux    https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
// Set CLOUDFLARED to its full path if it is installed somewhere unusual.

const { spawn, spawnSync } = require('child_process');
const path = require('path');

const PORT = String(Number(process.env.PORT) || 3000);

function findCloudflared() {
  const local = process.env.LOCALAPPDATA;
  const tries = [
    process.env.CLOUDFLARED, 'cloudflared',
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe',
    local && path.join(local, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe')
  ].filter(Boolean);
  for (const t of tries) {
    try { if (spawnSync(t, ['--version'], { stdio: 'ignore' }).status === 0) return t; } catch (e) {}
  }
  return null;
}

const cf = findCloudflared();
if (!cf) {
  console.error([
    'cloudflared is not installed, so friends outside your Wi-Fi cannot reach the game yet.',
    '',
    '  Windows:  winget install --id Cloudflare.cloudflared   (then open a new terminal)',
    '  Mac:      brew install cloudflared',
    '  Linux:    https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/',
    '',
    'Or play on your Wi-Fi only with: npm start'
  ].join('\n'));
  process.exit(1);
}

console.log('Opening a tunnel so friends anywhere can join…');
const tunnel = spawn(cf, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
let server = null, log = '';

function onTunnelOutput(chunk) {
  log = (log + chunk.toString()).slice(-20000);
  if (server) return;
  const m = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  const url = m[0];
  server = spawn(process.execPath, [path.join(__dirname, 'server.js')], { stdio: 'inherit', env: { ...process.env, PORT, PUBLIC_URL: url } });
  server.on('exit', code => { tunnel.kill(); process.exit(code || 0); });
  setTimeout(() => console.log([
    '',
    '  ┌───────────────────────────────────────────────────────────────',
    `  │  Friends anywhere:  ${url}`,
    '  │  It can take up to a minute before the address works.',
    '  │  Keep this window open and this computer awake while you play.',
    '  └───────────────────────────────────────────────────────────────',
    ''
  ].join('\n')), 400);
}
tunnel.stdout.on('data', onTunnelOutput);
tunnel.stderr.on('data', onTunnelOutput);
tunnel.on('exit', code => {
  if (!server) { console.error(`The tunnel could not start (code ${code}). Its last words:\n${log.slice(-1500)}`); process.exit(1); }
  console.error('\nThe tunnel stopped: friends outside your Wi-Fi cannot reach the game until you restart with npm run online.');
  console.error('The game keeps running for phones on your Wi-Fi.');
});

setTimeout(() => {
  if (server) return;
  console.error(`No tunnel address after 60 seconds. Its last words:\n${log.slice(-1500)}`);
  tunnel.kill(); process.exit(1);
}, 60000).unref();

const stop = () => { tunnel.kill(); if (server) server.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
