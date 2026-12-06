// Most Likely To: a tiny game server with no dependencies.
// Serves the site from ./public. Every group ("game") gets a 6-character code. Games are saved
// in an Upstash Redis database when its two settings are present, otherwise as files,
// one per game, in data/groups/<CODE>.json.
//
//   PORT         port to listen on (default 3000)
//   HOST_PIN     if set, people need this PIN to host (create) a game
//   UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
//                save games in this Upstash Redis database (free plan is enough); for hosts without a disk, like Render's free plan
//   DATA_DIR     folder for saved games when there is no database (default ./data)
//   EXPIRE_DAYS  a game nobody has opened for this many days is deleted (default 30)
//   MAX_GAMES    most games the server keeps at once (default 5000)
//   PUBLIC_URL   the address friends anywhere can use, e.g. https://abc.trycloudflare.com
//                (npm run online sets it for you); invite links offer it next to the Wi-Fi address
//
// Who may do what: creating a game returns a host token, joining returns a player token.
// The page keeps them on the device and sends them as X-Host and X-Member headers.
// The server stores only their SHA-256 hashes.

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST_PIN = process.env.HOST_PIN || '';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const GROUPS_DIR = path.join(DATA_DIR, 'groups');
const EXPIRE_MS = (Number(process.env.EXPIRE_DAYS) || 30) * 864e5;
const MAX_GAMES = Number(process.env.MAX_GAMES) || 5000;
// Render tells the app its own address in RENDER_EXTERNAL_URL
const PUBLIC_URL = (u => (/^https?:\/\/[^/\s]+$/.test(u) ? u : ''))((process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, ''));
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1024 * 1024;
const MAX_FRIENDS = 60, MAX_QUESTIONS = 300;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

// ---------- small helpers ----------
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const okPhoto = p => typeof p === 'string' && p.length < 400000 && PHOTO.test(p);
const MASCOTS = ['pink', 'blue', 'orange', 'purple', ''];
const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const newToken = () => crypto.randomBytes(18).toString('base64url');
const newId = p => p + crypto.randomBytes(4).toString('hex');
// codes leave out 0, O, 1 and I so they are easy to read out loud
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
// a question as stored: no "Who is most likely to" in front, no "?" at the end
const qtext = v => str(v, 200).replace(/^who('s| is)? most likely to\s*/i, '').replace(/\?+$/, '').trim().slice(0, 120);

// starter questions offered to every new host, from seed.json
function readStarter() {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
    const list = s.questions || (s.state && s.state.questions) || [];
    return list.map(q => qtext(typeof q === 'string' ? q : q && q.text)).filter(Boolean).slice(0, MAX_QUESTIONS);
  } catch (e) { console.error('Could not read seed.json:', e.message); return []; }
}
const STARTER = readStarter();

// ---------- where games are kept: one file per game, or an Upstash Redis database ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fileOf = code => path.join(GROUPS_DIR, code + '.json');
const REDIS_URL = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const REDIS_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const TTL_SECONDS = Math.ceil(EXPIRE_MS / 1000);

const fileStore = {
  name: 'files in ' + GROUPS_DIR,
  saveDelay: 300,
  async init() { fs.mkdirSync(GROUPS_DIR, { recursive: true }); },
  async load(code) {
    try { return await fs.promises.readFile(fileOf(code), 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  },
  async save(code, body) {
    const tmp = fileOf(code) + '.tmp';
    await fs.promises.writeFile(tmp, body);
    await fs.promises.rename(tmp, fileOf(code));
  },
  async remove(code) { await fs.promises.unlink(fileOf(code)).catch(e => { if (e.code !== 'ENOENT') throw e; }); },
  async exists(code) { return fs.existsSync(fileOf(code)); },
  // opening a game keeps it alive: its file's time is what the sweep looks at
  async keepAlive(code) { const t = Date.now() / 1000; await fs.promises.utimes(fileOf(code), t, t).catch(() => {}); },
  async count() { return (await fs.promises.readdir(GROUPS_DIR)).filter(n => /^[A-Z0-9]{6}\.json$/.test(n)).length; },
  // delete games nobody has opened for EXPIRE_DAYS
  sweep() {
    fs.readdir(GROUPS_DIR, (err, names) => {
      if (err) return;
      const now = Date.now();
      for (const name of names) {
        const file = path.join(GROUPS_DIR, name);
        fs.stat(file, (e, st) => {
          if (e || now - st.mtimeMs < EXPIRE_MS) return;
          const g = games.get(name.slice(0, 6));
          if (g && now - g.seen < EXPIRE_MS) return;
          if (g) { g.gone = true; games.delete(g.code); }
          fs.unlink(file, () => {});
        });
      }
    });
  }
};

// Upstash's REST API: each command is a JSON array posted with the database's token, so no client library is needed
async function redis(...cmd) {
  let r;
  try {
    r = await fetch(REDIS_URL, {
      method: 'POST', body: JSON.stringify(cmd),
      headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
  } catch (e) { throw Object.assign(new Error('database_unreachable'), { code: 503, detail: e.message }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw Object.assign(new Error('database_error'), { code: 503, detail: d.error || 'HTTP ' + r.status });
  return d.result;
}
const KEY = code => 'mlt:game:' + code;
const redisStore = {
  name: 'Upstash Redis at ' + REDIS_URL.replace(/^https?:\/\//, ''),
  saveDelay: 1000, // gather a burst of votes into one write: the free plan counts commands
  async init() { await redis('PING'); },
  load: code => redis('GET', KEY(code)),
  // every game expires on its own EXPIRE_DAYS after it was last saved or opened
  save: (code, body) => redis('SET', KEY(code), body, 'EX', TTL_SECONDS),
  remove: code => redis('DEL', KEY(code)),
  exists: async code => (await redis('EXISTS', KEY(code))) === 1,
  keepAlive: code => redis('EXPIRE', KEY(code), TTL_SECONDS),
  count: () => redis('DBSIZE'),
  sweep() {}
};
const store = REDIS_URL && REDIS_TOKEN ? redisStore : fileStore;

// ---------- games in memory ----------
const games = new Map();    // code -> game, loaded on first use
const loading = new Map();  // code -> promise of a load in progress, so two requests share one copy
const deleting = new Set(); // codes being deleted: must not be read back in meanwhile

// keep only the fields the game uses, with sane limits
function clean(s) {
  s = s && typeof s === 'object' ? s : {};
  const ids = new Set();
  const friends = (Array.isArray(s.friends) ? s.friends : []).slice(0, MAX_FRIENDS).map(f => {
    f = f && typeof f === 'object' ? f : {};
    return {
      id: str(f.id, 40) || newId('f'),
      name: str(f.name, 40) || 'Friend',
      nick: str(f.nick, 40),
      mascot: MASCOTS.includes(f.mascot) ? f.mascot : '',
      photo: okPhoto(f.photo) ? f.photo : '',
      tok: typeof f.tok === 'string' && /^[a-f0-9]{64}$/.test(f.tok) ? f.tok : ''
    };
  }).filter(f => !ids.has(f.id) && ids.add(f.id));
  const questions = (Array.isArray(s.questions) ? s.questions : []).slice(0, MAX_QUESTIONS)
    .map(q => ({ id: str(q && q.id, 40) || newId('q'), text: str(q && q.text, 120) }))
    .filter(q => q.text);
  const votes = {};
  for (const q of questions) {
    const v = s.votes && s.votes[q.id];
    if (!v || typeof v !== 'object') continue;
    for (const voter in v) if (ids.has(voter) && ids.has(v[voter])) (votes[q.id] = votes[q.id] || {})[voter] = v[voter];
  }
  return {
    code: str(s.code, 6), rev: Number(s.rev) || 1, created: Number(s.created) || Date.now(),
    host: typeof s.host === 'string' && /^[a-f0-9]{64}$/.test(s.host) ? s.host : '',
    group: str(s.group, 40), friends, questions, votes, seen: 0, used: Date.now(),
    // a new game waits in its waiting room until the host starts it; games saved before there was one count as started
    started: s.started !== false
  };
}
const serialize = g => JSON.stringify({ code: g.code, rev: g.rev, created: g.created, host: g.host, group: g.group, started: g.started, friends: g.friends, questions: g.questions, votes: g.votes });

async function getGame(code) {
  code = String(code || '').toUpperCase();
  if (!CODE_RE.test(code) || deleting.has(code)) return null;
  let g = games.get(code);
  if (!g) {
    if (!loading.has(code)) {
      loading.set(code, store.load(code).then(body => {
        if (!body || deleting.has(code)) return null;
        const loaded = clean(JSON.parse(body));
        loaded.code = code; games.set(code, loaded);
        return loaded;
      }).finally(() => loading.delete(code)));
    }
    g = await loading.get(code);
    if (!g || g.gone) return null;
  }
  g.used = Date.now();
  keepAlive(g);
  return g;
}
// opening a game pushes back its expiry, at most once an hour
function keepAlive(g) {
  const now = Date.now();
  if (now - g.seen < 36e5) return;
  g.seen = now;
  store.keepAlive(g.code).catch(err => console.error('Could not refresh game ' + g.code + ':', err.detail || err.message));
}
// save soon: changes that land close together go out as one write; failed writes are retried
function persist(g) {
  g.dirty = true;
  if (g.saving) return;
  g.saving = (async () => {
    await sleep(store.saveDelay);
    let failures = 0;
    while (g.dirty && !g.gone) {
      g.dirty = false;
      try { await store.save(g.code, serialize(g)); failures = 0; }
      catch (err) {
        console.error('Could not save game ' + g.code + ':', err.detail || err.message);
        g.dirty = true;
        if (++failures >= 12) { console.error('Giving up on saving game ' + g.code + ' for now.'); break; }
        await sleep(5000);
      }
    }
  })().finally(() => { g.saving = null; if (g.dirty && !g.gone) persist(g); });
}
function removeGame(g) {
  g.gone = true; games.delete(g.code); deleting.add(g.code);
  Promise.resolve(g.saving).catch(() => {})
    .then(() => store.remove(g.code))
    .catch(err => console.error('Could not delete game ' + g.code + ':', err.detail || err.message))
    .finally(() => deleting.delete(g.code));
}
async function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 6; i++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (!games.has(c) && !deleting.has(c) && !loading.has(c) && !(await store.exists(c))) return c;
  }
}
// games are saved as they change, so memory only needs the ones in use: forget the rest after an hour
setInterval(() => {
  const cutoff = Date.now() - 36e5;
  for (const [code, g] of games) if (g.used < cutoff && !g.saving && !g.dirty) games.delete(code);
}, 10 * 6e4).unref();
// before the server stops (Render puts free servers to sleep), write out anything not yet saved
async function flushAll() { await Promise.all([...games.values()].map(g => g.saving).filter(Boolean)); }

// the server used to hold a single game in data/state.json: turn it into the first coded game
async function migrateOldState() {
  const old = path.join(DATA_DIR, 'state.json');
  if (!fs.existsSync(old)) return;
  try {
    const saved = JSON.parse(fs.readFileSync(old, 'utf8'));
    const token = newToken();
    const g = clean(saved.state || saved);
    Object.assign(g, { code: await newCode(), rev: 1, host: hash(token), group: g.group || 'The Flock' });
    await store.save(g.code, serialize(g));
    fs.renameSync(old, old + '.migrated');
    console.log(`Moved your existing game "${g.group}" over. Its code is ${g.code}.`);
    console.log(`Host link (keep it private): http://localhost:${PORT}/?join=${g.code}#host=${token}`);
  } catch (e) { console.error('Could not move the old game over:', e.detail || e.message); }
}

// ---------- who is asking ----------
function memberOf(g, req) {
  const t = req.headers['x-member'];
  if (typeof t !== 'string' || !t) return null;
  const h = hash(t);
  return g.friends.find(f => f.tok && f.tok === h) || null;
}
function isHostOf(g, req) {
  const t = req.headers['x-host'];
  return typeof t === 'string' && !!t && !!g.host && hash(t) === g.host;
}
function pinMatches(pin) {
  if (!HOST_PIN) return true;
  const a = crypto.createHash('sha256').update(String(pin || '')).digest();
  const b = crypto.createHash('sha256').update(HOST_PIN).digest();
  return crypto.timingSafeEqual(a, b);
}
// what everyone may see: tokens are left out, "claimed" says whether someone has taken that player
function publicState(g) {
  return {
    group: g.group,
    friends: g.friends.map(f => ({ id: f.id, name: f.name, nick: f.nick, mascot: f.mascot, photo: f.photo, claimed: !!f.tok })),
    questions: g.questions, votes: g.votes, started: g.started
  };
}
// the game plus who the caller is; the state is left out when the caller already has this revision
function reply(g, req, since) {
  const m = memberOf(g, req);
  const out = { rev: g.rev, me: m ? m.id : null, host: isHostOf(g, req) };
  if (since !== g.rev) out.state = publicState(g);
  return out;
}
function changed(g) { g.rev++; persist(g); }
function dropFriend(g, id) {
  g.friends = g.friends.filter(f => f.id !== id);
  for (const q in g.votes) { const v = g.votes[q]; delete v[id]; for (const k in v) if (v[k] === id) delete v[k]; }
}
function applyProfile(f, b) {
  const name = str(b.name, 40);
  if (name) f.name = name;
  if (typeof b.nick === 'string') f.nick = str(b.nick, 40);
  if (MASCOTS.includes(b.mascot)) f.mascot = b.mascot;
  if (b.photo === '') f.photo = '';
  else if (okPhoto(b.photo)) f.photo = b.photo;
}

// ---------- rate limits (per address, 10-minute windows) ----------
const hits = new Map();
// private addresses: this computer, the home network, or a hosting platform's own proxy
const isPrivateIp = ip => /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip || '');
// behind a tunnel or a host's proxy every request arrives from that proxy, so use the address it passes on;
// the header is only trusted when the request really comes from a proxy on a private address
const ipOf = req => {
  const direct = req.socket.remoteAddress || '?';
  if (!isPrivateIp(direct)) return direct;
  const cf = req.headers['cf-connecting-ip'], x = req.headers['x-forwarded-for'];
  return (typeof cf === 'string' && cf.trim()) || (typeof x === 'string' && x.split(',')[0].trim()) || direct;
};
function tooMany(req, kind, max, count = true) {
  const k = kind + ' ' + ipOf(req), now = Date.now();
  let h = hits.get(k);
  if (!h || h.until < now) { h = { n: 0, until: now + 6e5 }; hits.set(k, h); }
  if (count) h.n++;
  return h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.until < now) hits.delete(k); }, 6e4).unref();

// the address phones on the same Wi-Fi can use, for invite links made on localhost
// Wi-Fi first, then other real adapters; virtual ones (VirtualBox, WSL, Docker) last
function lanUrl() {
  const wifi = /wi-?fi|wlan|wireless|^wl|^en0$/i;
  const virtual = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|docker|vbox|virbr|veth|^br-|Loopback|utun|tailscale|zerotier/i;
  let best = null, bestScore = 0;
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || a.address.startsWith('169.254.')) continue;
      // 192.168.56.x is VirtualBox's host-only network, whatever the adapter is called
      const score = wifi.test(name) ? 3 : virtual.test(name) || a.address.startsWith('192.168.56.') ? 1 : 2;
      if (score > bestScore) { best = `http://${a.address}:${PORT}`; bestScore = score; }
    }
  }
  return best;
}
// the page was opened on this computer or the home network (not through the public address)
const isLocalReq = req => {
  const h = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return h === 'localhost' || /\.local$/i.test(h) || isPrivateIp(h);
};

// ---------- http helpers ----------
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readJSON(req) {
  return new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks = [];
    // past the limit: throw the rest away and answer "too large" once it has arrived, so the page sees the answer;
    // only cut the connection for something absurdly big
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY * 10) { req.destroy(); return; }
      if (size > MAX_BODY) { over = true; chunks.length = 0; } else chunks.push(c);
    });
    req.on('end', () => {
      if (over) return reject(Object.assign(new Error('too_large'), { code: 413 }));
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(v && typeof v === 'object' ? v : {}); }
      catch (e) { reject(Object.assign(new Error('bad_json'), { code: 400 })); }
    });
    req.on('error', reject);
  });
}
function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

// ---------- routes ----------
const GAME_ROUTE = /^\/api\/g\/([A-Za-z0-9]{6})(?:\/(join|me|leave|vote|host))?$/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/info' && req.method === 'GET') {
      return send(res, 200, { pinRequired: !!HOST_PIN, starter: STARTER, public: PUBLIC_URL || null, lan: isLocalReq(req) ? lanUrl() : null });
    }

    // host a new game
    if (p === '/api/groups' && req.method === 'POST') {
      const b = await readJSON(req);
      if (tooMany(req, 'create', 10)) return send(res, 429, { error: 'rate_limited' });
      if (!pinMatches(b.pin)) return send(res, 401, { error: 'wrong_pin' });
      if ((await store.count()) >= MAX_GAMES) return send(res, 503, { error: 'server_full' });
      const token = newToken();
      const g = clean({ group: str(b.group, 40) || 'Our crew', questions: (Array.isArray(b.questions) ? b.questions : []).map(t => ({ text: qtext(t) })) });
      Object.assign(g, { code: await newCode(), rev: 1, host: hash(token), created: Date.now(), seen: Date.now(), started: false });
      games.set(g.code, g); persist(g);
      return send(res, 201, { code: g.code, hostToken: token, ...reply(g, req), host: true });
    }

    const m = p.match(GAME_ROUTE);
    if (m) {
      const action = m[2] || '';
      if ((action && req.method !== 'POST') || (!action && req.method !== 'GET')) return send(res, 405, { error: 'method_not_allowed' });
      const b = action ? await readJSON(req) : {};
      // too many wrong codes from one address: stop answering for a while, so codes cannot be guessed
      if (tooMany(req, 'miss', 40, false)) return send(res, 429, { error: 'rate_limited' });
      const g = await getGame(m[1]);
      if (!g) { tooMany(req, 'miss', 40); return send(res, 404, { error: 'no_game' }); }
      if (!action) return send(res, 200, reply(g, req, Number(url.searchParams.get('rev'))));

      const me = memberOf(g, req);
      if (action === 'join') {
        if (me) return send(res, 200, reply(g, req)); // this device is already in
        if (tooMany(req, 'join', 30)) return send(res, 429, { error: 'rate_limited' });
        let f;
        if (b.claim) {
          // take over a player that nobody has claimed yet (players moved over from the old single game)
          f = g.friends.find(x => x.id === b.claim);
          if (!f || f.tok) return send(res, 409, { error: 'already_claimed', ...reply(g, req) });
        } else {
          if (g.friends.length >= MAX_FRIENDS) return send(res, 409, { error: 'game_full' });
          if (!str(b.name, 40)) return send(res, 400, { error: 'name_required' });
          f = { id: newId('f'), name: '', nick: '', mascot: '', photo: '', tok: '' };
          applyProfile(f, b);
          g.friends.push(f);
        }
        const token = newToken();
        f.tok = hash(token);
        changed(g);
        return send(res, 200, { memberToken: token, ...reply(g, req), me: f.id });
      }

      if (action === 'host') {
        if (!isHostOf(g, req)) return send(res, 401, { error: 'not_host', ...reply(g, req) });
        const q = g.questions.find(x => x.id === b.id);
        switch (b.op) {
          case 'name': g.group = str(b.group, 40) || g.group; break;
          case 'addq': {
            const t = qtext(b.text);
            if (!t) return send(res, 400, { error: 'empty_question' });
            if (g.questions.length >= MAX_QUESTIONS) return send(res, 409, { error: 'too_many_questions' });
            g.questions.push({ id: newId('q'), text: t });
            break;
          }
          case 'editq': { const t = qtext(b.text); if (q && t) q.text = t; break; }
          case 'delq': g.questions = g.questions.filter(x => x.id !== b.id); if (q) delete g.votes[q.id]; break;
          case 'kick': dropFriend(g, String(b.id)); break;
          case 'reset': g.votes = {}; break;
          case 'start': if (g.started) return send(res, 200, reply(g, req)); g.started = true; break;
          case 'delete': removeGame(g); return send(res, 200, { deleted: true });
          default: return send(res, 400, { error: 'unknown_op' });
        }
        changed(g);
        return send(res, 200, reply(g, req));
      }

      if (!me) return send(res, 401, { error: 'not_member', ...reply(g, req) });
      if (action === 'me') { applyProfile(me, b); changed(g); return send(res, 200, reply(g, req)); }
      if (action === 'leave') { dropFriend(g, me.id); changed(g); return send(res, 200, reply(g, req)); }
      if (action === 'vote') {
        if (!g.started) return send(res, 409, { error: 'not_started', ...reply(g, req) });
        if (!g.questions.some(x => x.id === b.qid) || !g.friends.some(x => x.id === b.pick)) {
          return send(res, 400, { error: 'unknown_question_or_friend', ...reply(g, req) });
        }
        (g.votes[b.qid] = g.votes[b.qid] || {})[me.id] = b.pick;
        changed(g);
        return send(res, 200, reply(g, req));
      }
    }

    if (p.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res);
  } catch (e) {
    if (e.code === 503) console.error('Database trouble:', e.detail || e.message);
    else if (!e.code) console.error('Unexpected error on', req.method, p + ':', e);
    return send(res, typeof e.code === 'number' ? e.code : 500, { error: typeof e.code === 'number' ? e.message : 'server_error' });
  }
});

(async () => {
  try { await store.init(); }
  catch (e) { console.error('Could not reach the database (' + store.name + '):', e.detail || e.message); process.exit(1); }
  if (process.env.RENDER && store === fileStore) {
    console.warn('WARNING: no database settings found. Games are saved to files, and Render deletes those on every restart or deploy.');
    console.warn('Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN under Environment to keep games.');
  }
  await migrateOldState();
  store.sweep();
  setInterval(() => store.sweep(), 6 * 36e5).unref();

  server.listen(PORT, () => {
    console.log(`Most Likely To is running on http://localhost:${PORT}`);
    console.log(`Games are saved in ${store.name}.`);
    const lan = process.env.RENDER ? null : lanUrl();
    if (lan) console.log(`Phones on the same Wi-Fi can open ${lan}`);
    if (PUBLIC_URL) console.log(`Friends anywhere can open ${PUBLIC_URL}`);
    console.log(HOST_PIN ? 'Hosting a new game needs HOST_PIN.' : 'No HOST_PIN set: anyone who can open the site can host a game.');
  });

  // Render stops free servers when they go quiet and on every deploy: save what is pending first
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      server.close();
      setTimeout(() => process.exit(1), 8000).unref();
      flushAll().finally(() => process.exit(0));
    });
  }
})();
