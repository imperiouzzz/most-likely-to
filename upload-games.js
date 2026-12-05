// npm run upload: copies the games saved on this computer (data/groups) into the Upstash database,
// so a game started at home carries on online with the same code, players and votes.
// Games that are already in the database are left alone.
//
//   PowerShell:  $env:UPSTASH_REDIS_REST_URL="https://…"; $env:UPSTASH_REDIS_REST_TOKEN="…"; npm run upload
//   Mac/Linux:   UPSTASH_REDIS_REST_URL=https://… UPSTASH_REDIS_REST_TOKEN=… npm run upload

const fs = require('fs');
const path = require('path');

const URL_ = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const DIR = path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data')), 'groups');
const TTL = Math.ceil((Number(process.env.EXPIRE_DAYS) || 30) * 86400);

async function redis(...cmd) {
  const r = await fetch(URL_, { method: 'POST', body: JSON.stringify(cmd), headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || 'HTTP ' + r.status);
  return d.result;
}

(async () => {
  if (!URL_ || !TOKEN) {
    console.error('Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN first (copy them from your database page on upstash.com).');
    process.exit(1);
  }
  const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter(n => /^[A-Z0-9]{6}\.json$/.test(n)) : [];
  if (!files.length) { console.log('No saved games found in ' + DIR); return; }
  let copied = 0;
  for (const name of files) {
    const code = name.slice(0, 6);
    const body = fs.readFileSync(path.join(DIR, name), 'utf8');
    let group = '';
    try { group = JSON.parse(body).group || ''; } catch (e) { console.log(`${code}  skipped: the file is damaged`); continue; }
    try {
      const done = await redis('SET', 'mlt:game:' + code, body, 'NX', 'EX', TTL);
      console.log(done ? `${code}  copied   ${group}` : `${code}  already online, left as it is   ${group}`);
      if (done) copied++;
    } catch (e) { console.error(`${code}  failed: ${e.message}`); process.exitCode = 1; }
  }
  console.log(`\n${copied} game${copied === 1 ? '' : 's'} copied. Their codes, host links and rejoin links work on the online site.`);
})();
