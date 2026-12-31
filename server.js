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
//   FOLLOW_NAME  the game's social handle, e.g. @mostlikely.gh (end screen and share cards)
//   FOLLOW_TIKTOK, FOLLOW_SNAPCHAT, FOLLOW_INSTAGRAM
//                the profile link on each, e.g. https://www.tiktok.com/@mostlikely.gh; one button each, only for those set
//   FOLLOW_URL   one link for a single Follow button, used only when none of the three above is set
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
// light tracking: GoatCounter (page views, no cookies) when GOATCOUNTER is set, and a private /stats page when STATS_KEY is
const GOATCOUNTER = (v => (/^[a-z0-9-]{1,63}$/i.test(v) ? 'https://' + v.toLowerCase() + '.goatcounter.com/count' : /^https:\/\/[^\s"'<>]+\/count$/.test(v) ? v : ''))(String(process.env.GOATCOUNTER || '').trim());
const STATS_KEY = String(process.env.STATS_KEY || '').trim();
// the game's own social accounts for the end screen: FOLLOW_NAME is the handle; a button per platform whose link is set,
// in this order (each link must be https and on that platform's site); FOLLOW_URL alone gives the old single Follow button
const FOLLOW_SITES = [['tiktok', 'TikTok', 'tiktok.com'], ['snapchat', 'Snapchat', 'snapchat.com'], ['instagram', 'Instagram', 'instagram.com']];
const followLink = (v, host) => { try { const u = new URL(String(v || '').trim()); return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith('.' + host)) && !/["'<>\s]/.test(u.href) ? u.href : ''; } catch (e) { return ''; } };
const FOLLOW_BAD = FOLLOW_SITES.map(([k, , host]) => 'FOLLOW_' + k.toUpperCase()).filter((v, i) => process.env[v] && !followLink(process.env[v], FOLLOW_SITES[i][2]));
const FOLLOW = (() => {
  const name = String(process.env.FOLLOW_NAME || '').trim().slice(0, 40);
  const links = FOLLOW_SITES.map(([k, label, host]) => ({ k, label, url: followLink(process.env['FOLLOW_' + k.toUpperCase()], host) })).filter(l => l.url);
  const url = /^https:\/\/[^\s"'<>]+$/.test(process.env.FOLLOW_URL || '') ? process.env.FOLLOW_URL : '';
  return name && (links.length || url) ? { name, url, links } : null;
})();
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1024 * 1024;
const MAX_FRIENDS = 60, MAX_QUESTIONS = 300, MAX_GUESSES = 1500;
// a player whose phone has not checked in for this long stops holding up the group
const AWAY_MS = (Number(process.env.AWAY_SECONDS) || 60) * 1000; // AWAY_SECONDS: for testing
// how long a verdict stays up in the finale before the next guess
const VERDICT_MS = 5000;
// the game moves through these together: everyone votes, sees the result, then the next question;
// after the last one come the guesses about each other, then the scores
// icebreaker games add 'intro' (each player in turn says hi to the group) and 'first' (everyone writes a first
// impression of one person) before the questions, and 'now' (what they think of that person now) after them
const PHASES = ['intro', 'first', 'vote', 'reveal', 'now', 'finale', 'end'];
// what players guess about each other while they wait ("g": the friend says right or wrong),
// and shoutouts ("s": nice things the friend reads and answers with a short reply); the page has the wording
const PROMPTS = {
  bday: 'g', color: 'g', food: 'g', drink: 'g', snack: 'g', movie: 'g', song: 'g', trip: 'g', kid: 'g', fear: 'g', sign: 'g', app: 'g', best: 's', words: 's', memory: 's',
  course: 'g', home: 'g', shs: 'g', chop: 'g', artiste: 'g', talent: 'g', night: 'g', hall: 'g', vibe: 'g', first: 's', study: 's'
};
// two kinds of game: friends who know each other, and an icebreaker for people who just met; each has its own prompts
const MODES = {
  friends: ['bday', 'color', 'food', 'drink', 'snack', 'movie', 'song', 'trip', 'kid', 'fear', 'sign', 'app', 'best', 'words', 'memory'],
  ice: ['course', 'home', 'shs', 'chop', 'artiste', 'talent', 'night', 'hall', 'study']
};
const modeOf = m => (m === 'ice' ? 'ice' : 'friends');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2'
};

// ---------- small helpers ----------
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const okPhoto = p => typeof p === 'string' && p.length < 400000 && PHOTO.test(p);
const SHARE = ['all', 'safe', 'off']; // share card settings
// sound: on or off for the whole game; music: the loop that plays under it (public/sound.js: whistle is a track, the others are made in the browser)
const SOUND = ['on', 'off'], MUSIC = ['whistle', 'amapiano', 'gameshow', 'off'];
// who plays it: every phone, or one (the host's phone, or the big screen when it's open) when phones clash in one room
const ROOM = ['all', 'one'];
// a big screen that is playing the sound checks in every few seconds; the host's phone stays quiet while it does
// a player's name and nickname, set when joining or in Edit me: at most 20 characters (players who joined before keep theirs, up to 40)
const NAME_MAX = 20;
const SCREEN_MS = 10000;
// where a game came from: the ?ref= tag on the last tagged link its host opened, e.g. poster-hall or tiktok1
const refOf = v => (typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,31}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');
const MASCOTS = ['pink', 'blue', 'orange', 'purple', ''];
const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const newToken = () => crypto.randomBytes(18).toString('base64url');
const newId = p => p + crypto.randomBytes(4).toString('hex');
// a vote for nobody: the question fits no one here (ids are a letter plus hex, so this cannot clash with a player)
const NOBODY = 'none';
// codes leave out 0, O, 1 and I so they are easy to read out loud
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
// a question as stored: no "Who is most likely to" in front, no "?" at the end
const qtext = v => str(v, 200).replace(/^who('s| is)? most likely to\s*/i, '').replace(/\?+$/, '').trim().slice(0, 120);

// starter questions offered to every new host, from seed.json: "questions" for friends, "icebreaker" for people who just met.
// Either list can be plain questions, or categories ({name, emoji, about, questions}) the host deals a random mix from.
// A category with "always": true is not dealt from: its questions ("pins") go into every game, at random places.
function readStarter() {
  const tidy = list => (Array.isArray(list) ? list : []).map(q => qtext(typeof q === 'string' ? q : q && q.text)).filter(Boolean).slice(0, MAX_QUESTIONS);
  const read = list => {
    if (!Array.isArray(list) || !list.some(c => c && Array.isArray(c.questions))) return { list: tidy(list), cats: [], pins: [] };
    const all = list.filter(c => c && Array.isArray(c.questions)).slice(0, 30)
      .map(c => ({ name: str(c.name, 60) || 'Questions', emoji: str(c.emoji, 16), about: str(c.about, 160), always: c.always === true, ...(c.spicy === true ? { spicy: true } : {}), questions: [...new Set(tidy(c.questions))] }));
    const pinned = new Set();
    const pins = all.filter(c => c.always).map(c => ({ ...c, questions: c.questions.filter(q => !pinned.has(q) && pinned.add(q)).slice(0, 20) })).filter(c => c.questions.length);
    const cats = all.filter(c => !c.always).map(c => ({ ...c, questions: c.questions.filter(q => !pinned.has(q)) })).filter(c => c.questions.length);
    for (const c of pins.concat(cats)) delete c.always;
    return { list: [...new Set(pins.concat(cats).flatMap(c => c.questions))].slice(0, MAX_QUESTIONS), cats, pins };
  };
  try {
    const s = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
    return { friends: read(s.questions || (s.state && s.state.questions)), ice: read(s.icebreaker) };
  } catch (e) { console.error('Could not read seed.json:', e.message); return { friends: { list: [], cats: [], pins: [] }, ice: { list: [], cats: [], pins: [] } }; }
}
const STARTER = readStarter();

// ---------- where games are kept: one file per game, or an Upstash Redis database ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fileOf = code => path.join(GROUPS_DIR, code + '.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');
const INBOX_FILE = path.join(DATA_DIR, 'inbox.json');
const INBOX_MAX = 500; // the oldest messages drop off after this many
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
  async readStats() {
    try { const o = JSON.parse(await fs.promises.readFile(STATS_FILE, 'utf8')); return o && typeof o === 'object' ? o : {}; }
    catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  },
  async addStats(add) {
    const o = await this.readStats();
    for (const k in add) o[k] = (Number(o[k]) || 0) + add[k];
    await fs.promises.writeFile(STATS_FILE + '.tmp', JSON.stringify(o));
    await fs.promises.rename(STATS_FILE + '.tmp', STATS_FILE);
  },
  // the inbox: a list of messages, newest first. Changes wait for the one before, so two at once don't lose either
  async readInbox() {
    try { const a = JSON.parse(await fs.promises.readFile(INBOX_FILE, 'utf8')); return Array.isArray(a) ? a : []; }
    catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  },
  inboxTurn: Promise.resolve(),
  changeInbox(fn) {
    const p = this.inboxTurn.then(async () => {
      await fs.promises.writeFile(INBOX_FILE + '.tmp', JSON.stringify(fn(await this.readInbox())));
      await fs.promises.rename(INBOX_FILE + '.tmp', INBOX_FILE);
    });
    this.inboxTurn = p.catch(() => {});
    return p;
  },
  addInbox(body) { return this.changeInbox(a => [body, ...a].slice(0, INBOX_MAX)); },
  removeInbox(body) { return this.changeInbox(a => a.filter(x => x !== body)); },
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
// several commands in one request
async function redisPipeline(cmds) {
  let r;
  try {
    r = await fetch(REDIS_URL + '/pipeline', {
      method: 'POST', body: JSON.stringify(cmds),
      headers: { Authorization: 'Bearer ' + REDIS_TOKEN, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
  } catch (e) { throw Object.assign(new Error('database_unreachable'), { code: 503, detail: e.message }); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(d)) throw Object.assign(new Error('database_error'), { code: 503, detail: (d && d.error) || 'HTTP ' + r.status });
  const bad = d.find(x => x && x.error);
  if (bad) throw Object.assign(new Error('database_error'), { code: 503, detail: bad.error });
  return d.map(x => x.result);
}
const KEY = code => 'mlt:game:' + code;
// players' photos have their own key, written only when one changes: a game is saved up to once a second while people
// play, and sending every photo along each time would use up the data the free plans allow
const PHOTOS = code => 'mlt:photos:' + code;
const photoSaved = new Map(); // code → hash of the photos last stored
const STATS_HASH = 'mlt:stats', INBOX_LIST = 'mlt:inbox';
const redisStore = {
  name: 'Upstash Redis at ' + REDIS_URL.replace(/^https?:\/\//, ''),
  saveDelay: 1000, // gather a burst of votes into one write: the free plan counts commands
  async init() { await redis('PING'); },
  async load(code) {
    const [body, pics] = await redis('MGET', KEY(code), PHOTOS(code));
    if (!body || !pics) return body;
    photoSaved.set(code, hash(pics));
    // games saved before photos had their own key still carry them inside; those win
    const g = JSON.parse(body), p = JSON.parse(pics);
    for (const f of g.friends || []) if (!f.photo && p[f.id]) f.photo = p[f.id];
    return JSON.stringify(g);
  },
  // every game expires on its own EXPIRE_DAYS after it was last saved or opened
  async save(code, body) {
    const g = JSON.parse(body), p = {};
    for (const f of g.friends) if (f.photo) { p[f.id] = f.photo; f.photo = ''; }
    const game = ['SET', KEY(code), JSON.stringify(g), 'EX', TTL_SECONDS], pics = JSON.stringify(p), sig = hash(pics);
    if (sig === (photoSaved.get(code) || hash('{}'))) return redis(...game);
    // the photos go first, so a save that fails halfway never leaves a game without them
    await redisPipeline([['SET', PHOTOS(code), pics, 'EX', TTL_SECONDS], game]);
    photoSaved.set(code, sig);
  },
  async remove(code) { await redis('DEL', KEY(code), PHOTOS(code)); photoSaved.delete(code); },
  exists: async code => (await redis('EXISTS', KEY(code))) === 1,
  keepAlive: code => redisPipeline([['EXPIRE', KEY(code), TTL_SECONDS], ['EXPIRE', PHOTOS(code), TTL_SECONDS]]),
  count: () => redis('DBSIZE'),
  async readStats() {
    const a = (await redis('HGETALL', STATS_HASH)) || [], o = {};
    for (let i = 0; i + 1 < a.length; i += 2) o[a[i]] = Number(a[i + 1]) || 0;
    return o;
  },
  addStats: add => redisPipeline(Object.entries(add).map(([k, n]) => ['HINCRBY', STATS_HASH, k, n])),
  readInbox: async () => (await redis('LRANGE', INBOX_LIST, 0, INBOX_MAX - 1)) || [],
  addInbox: body => redisPipeline([['LPUSH', INBOX_LIST, body], ['LTRIM', INBOX_LIST, 0, INBOX_MAX - 1]]),
  removeInbox: body => redis('LREM', INBOX_LIST, 1, body),
  sweep() {}
};
const store = REDIS_URL && REDIS_TOKEN ? redisStore : fileStore;

// ---------- counters ----------
// one number per day, event and ref tag ("2026-12-12|created|poster-hall"); no names, codes or addresses.
// They gather in memory and go to the store every 5 minutes and on shutdown, so a busy party costs a few writes, not hundreds
const EVENTS = {
  visit: 'Visits to the home page', invite: 'Invite links opened by new phones',
  created: 'Games created', created_ice: '… of them Icebreakers', started: 'Games started',
  finished: 'Games played to the end', again: 'Play again', joined: 'Players joined',
  converted: 'Players who then hosted a game', card: 'Share cards made', card_out: 'Share cards shared or saved',
  card_view: 'Card viewers opened at the end', card_wrap: 'Wrap cards made',
  screen: 'Big screens opened',
  follow_tiktok: 'Follow taps: TikTok', follow_snapchat: 'Follow taps: Snapchat', follow_instagram: 'Follow taps: Instagram',
  follow: 'Follow taps: the single link (FOLLOW_URL)',
  feedback: 'Messages sent to the inbox',
  about: 'About page opened'
};
let pending = {}, flushing = null;
function bump(event, ref) {
  if (!EVENTS[event]) return;
  const k = new Date().toISOString().slice(0, 10) + '|' + event + '|' + (ref || '-');
  pending[k] = (pending[k] || 0) + 1;
}
function flushStats() {
  if (flushing || !Object.keys(pending).length) return flushing || Promise.resolve();
  const add = pending; pending = {};
  flushing = store.addStats(add).catch(err => {
    console.error('Could not save the counters:', err.detail || err.message);
    for (const k in add) pending[k] = (pending[k] || 0) + add[k]; // try again next time
  }).finally(() => { flushing = null; });
  return flushing;
}
setInterval(flushStats, (Number(process.env.STATS_SECONDS) || 300) * 1000).unref(); // STATS_SECONDS: for testing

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
      handle: str(f.handle, 40), // icebreaker: an @handle or two, so people can link up after
      // whether their photo may go on share cards; unset means the game's default (yes in Friends, no in Icebreaker)
      photoCard: typeof f.photoCard === 'boolean' ? f.photoCard : null,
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
    for (const voter in v) if (ids.has(voter) && (ids.has(v[voter]) || v[voter] === NOBODY)) (votes[q.id] = votes[q.id] || {})[voter] = v[voter];
  }
  // guesses about each other; a skipped prompt is kept too, so it is not offered again
  const gids = new Set();
  const guesses = (Array.isArray(s.guesses) ? s.guesses : []).slice(0, MAX_GUESSES).map(x => {
    x = x && typeof x === 'object' ? x : {};
    const out = { id: str(x.id, 40) || newId('g'), by: str(x.by, 40), about: str(x.about, 40), k: str(x.k, 12) };
    if (x.skip) out.skip = true;
    else {
      out.a = str(x.a, 80); out.ok = typeof x.ok === 'boolean' ? x.ok : null;
      const r = str(x.r, 120); if (r) out.r = r; // the friend's reply to a shoutout
    }
    return out;
  }).filter(x => ids.has(x.by) && ids.has(x.about) && x.by !== x.about && PROMPTS[x.k] && (x.skip || x.a) && !gids.has(x.id) && gids.add(x.id));
  // first impressions in icebreaker games: by writes about about, before (a) and after (b) the questions
  const pairs = (Array.isArray(s.pairs) ? s.pairs : []).slice(0, MAX_FRIENDS).map(x => {
    x = x && typeof x === 'object' ? x : {};
    return { id: str(x.id, 40) || newId('p'), by: str(x.by, 40), about: str(x.about, 40), a: str(x.a, 80), b: str(x.b, 80), ok: typeof x.ok === 'boolean' ? x.ok : null };
  }).filter(x => ids.has(x.by) && ids.has(x.about) && x.by !== x.about && !gids.has(x.id) && gids.add(x.id));
  const showable = new Set(guesses.filter(x => !x.skip).map(x => x.id).concat(pairs.filter(x => x.a && x.b).map(x => x.id)));
  const order = (Array.isArray(s.order) ? s.order : []).filter(id => showable.delete(id));
  let phase = PHASES.includes(s.phase) ? s.phase : 'vote';
  let cur = questions.some(q => q.id === s.cur) ? s.cur : '';
  if (!cur && (phase === 'vote' || phase === 'reveal')) {
    // games from before everyone voted together: carry on from the first question not everyone has answered
    const q = questions.find(q => Object.keys(votes[q.id] || {}).length < friends.length) || questions[0];
    cur = q ? q.id : ''; phase = 'vote';
  }
  // icebreaker introductions: the players in the order they say hi, and whose turn it is
  const intros = (Array.isArray(s.intros) ? s.intros : []).filter(id => ids.has(id)).slice(0, MAX_FRIENDS);
  if (phase === 'intro' && !intros.length) phase = 'vote';
  const ready = {};
  if (s.ready && typeof s.ready === 'object') for (const id in s.ready) if (ids.has(id)) ready[id] = true;
  return {
    code: str(s.code, 6), rev: Number(s.rev) || 1, created: Number(s.created) || Date.now(),
    host: typeof s.host === 'string' && /^[a-f0-9]{64}$/.test(s.host) ? s.host : '',
    group: str(s.group, 40), friends, questions, votes, seen: 0, used: Date.now(),
    // a new game waits in its waiting room until the host starts it; games saved before there was one count as started
    started: s.started !== false,
    mode: modeOf(s.mode), ref: refOf(s.ref),
    // share cards: all questions, all but the spicy ones, or off; Friends games start on all, Icebreakers on safe
    share: SHARE.includes(s.share) ? s.share : modeOf(s.mode) === 'ice' ? 'safe' : 'all',
    sound: SOUND.includes(s.sound) ? s.sound : 'on', music: MUSIC.includes(s.music) ? s.music : 'whistle', room: ROOM.includes(s.room) ? s.room : 'all',
    phase, cur, ready, guesses, order, pairs, intros,
    introAt: Math.min(Math.max(0, Math.floor(Number(s.introAt) || 0)), intros.length),
    // starter questions this game has already played, so Play again deals new ones
    played: (Array.isArray(s.played) ? s.played : []).map(t => str(t, 120)).filter(Boolean).slice(-1000),
    fin: Math.min(Math.max(0, Math.floor(Number(s.fin) || 0)), order.length),
    finAt: Number(s.finAt) || 0,
    // when each player's phone last checked in (not saved); until then, count from when the game was loaded
    live: new Map(), loadedAt: Date.now(),
    // when a big screen playing the sound last checked in (not saved)
    scrAt: 0,
    // the phase when last saved (not saved): a game counts as finished when it moves into the end screen
    was: phase
  };
}
const serialize = g => JSON.stringify({
  code: g.code, rev: g.rev, created: g.created, host: g.host, group: g.group, started: g.started, mode: g.mode, share: g.share, sound: g.sound, music: g.music, room: g.room, ref: g.ref,
  friends: g.friends, questions: g.questions, votes: g.votes,
  phase: g.phase, cur: g.cur, ready: g.ready, guesses: g.guesses, pairs: g.pairs, order: g.order, fin: g.fin, finAt: g.finAt,
  intros: g.intros, introAt: g.introAt, played: g.played
});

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
// ---------- playing together ----------
// a player counts as here while their phone keeps checking in; a locked phone stops doing so
const isHere = (g, f, now = Date.now()) => !!f.tok && now - (g.live.get(f.id) || g.loadedAt) < AWAY_MS;
const players = g => g.friends.filter(f => f.tok);
const awayIds = g => { const now = Date.now(); return players(g).filter(f => !isHere(g, f, now)).map(f => f.id); };
// everyone still here has done it (and at least one person has): the group may move on
function allDone(g, did) {
  const now = Date.now(), ps = players(g);
  return ps.some(f => did(f)) && ps.every(f => did(f) || !isHere(g, f, now));
}
const itemOf = (g, id) => g.guesses.find(x => x.id === id) || g.pairs.find(x => x.id === id) || null;
function finaleItem(g) { const id = g.order[g.fin]; return id ? itemOf(g, id) : null; }
const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; };
// after the last question: the before-and-after first impressions come first, then the guesses not shown yet,
// shuffled so one friend is not judged twice in a row
function toFinale(g) {
  let last = (itemOf(g, g.order[g.order.length - 1]) || {}).about;
  for (const fresh of [shuffle(g.pairs.filter(x => x.a && x.b && !g.order.includes(x.id))), shuffle(g.guesses.filter(x => !x.skip && !g.order.includes(x.id)))]) {
    while (fresh.length) {
      let i = fresh.findIndex(x => x.about !== last);
      if (i < 0) i = 0;
      const [x] = fresh.splice(i, 1);
      g.order.push(x.id); last = x.about;
    }
  }
  g.ready = {}; g.finAt = 0;
  g.phase = g.fin < g.order.length ? 'finale' : 'end';
}
const pairBy = (g, id) => g.pairs.find(x => x.by === id);
// icebreaker: each player gets one person to write a first impression of, in a shuffled ring so everyone is covered
function startFirsts(g) {
  const ps = shuffle(players(g));
  g.pairs = ps.length < 2 ? [] : ps.map((f, i) => ({ id: newId('p'), by: f.id, about: ps[(i + 1) % ps.length].id, a: '', b: '', ok: null }));
  if (g.pairs.length) g.phase = 'first';
}
// icebreaker: before anything else, each player in turn says hi to the group (in the order they joined)
function startIntros(g) {
  const ps = players(g);
  g.intros = ps.length < 2 ? [] : ps.map(f => f.id); g.introAt = 0;
  if (g.intros.length) g.phase = 'intro';
}
// after the introductions: first impressions if there are any to write, else straight to the questions
function endIntros(g) { g.introAt = g.intros.length; g.phase = g.pairs.length ? 'first' : 'vote'; }
function nextQuestion(g) {
  const i = g.questions.findIndex(q => q.id === g.cur), next = g.questions[i + 1];
  g.ready = {};
  if (next) { g.cur = next.id; g.phase = 'vote'; }
  // icebreaker: one last thing before the reveal, what they think of their person now
  else if (g.pairs.some(x => x.a && !x.b)) g.phase = 'now';
  else toFinale(g);
}
// move the game on when the group is ready; runs on every request, so a verdict's timer and players
// who drift away are noticed by whoever checks in next
function tick(g) {
  if (!g.started) return;
  let moved = false;
  for (let guard = 0; guard < 50; guard++) {
    const now = Date.now();
    if (g.phase === 'intro') {
      // whoever is up has left the game: on to the next person. A phone that locks while its owner talks
      // (or listens) does not count: the person taps Done, or the host taps Next person
      if (g.introAt >= g.intros.length) endIntros(g);
      else if (!g.friends.some(x => x.id === g.intros[g.introAt] && x.tok)) g.introAt++;
      else break;
    } else if (g.phase === 'first') {
      if (!allDone(g, f => { const p = pairBy(g, f.id); return !p || !!p.a; })) break;
      g.phase = 'vote';
    } else if (g.phase === 'now') {
      if (!allDone(g, f => { const p = pairBy(g, f.id); return !p || !p.a || !!p.b; })) break;
      toFinale(g);
    } else if (g.phase === 'vote') {
      const v = g.votes[g.cur] || {};
      if (!g.cur || !allDone(g, f => v[f.id])) break;
      g.phase = 'reveal'; g.ready = {};
    } else if (g.phase === 'reveal') {
      if (!allDone(g, f => g.ready[f.id])) break;
      nextQuestion(g);
    } else if (g.phase === 'finale') {
      const it = finaleItem(g);
      if (!it) g.phase = 'end';
      else if (it.ok !== null ? now - g.finAt >= VERDICT_MS : !g.friends.some(f => f.id === it.about && isHere(g, f, now))) { g.fin++; g.finAt = 0; }
      else break;
    } else break;
    moved = true;
  }
  if (moved) changed(g);
}
// a tiny string hash, to mix up which prompt each player gets
const mix = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
// the next thing this player is asked about a friend: friends they have guessed about least come first,
// with about one shoutout in four; nothing once the guessing is over
function promptFor(g, me) {
  if (g.phase === 'finale' || g.phase === 'end') return null;
  const mine = g.guesses.filter(x => x.by === me.id);
  if (mine.length >= 80 || mine.filter(x => !x.skip).length >= 30 || g.guesses.length >= MAX_GUESSES) return null;
  const wantShout = mine.length % 4 === 3;
  let best = null, bestScore = Infinity;
  for (const f of players(g)) {
    if (f.id === me.id) continue;
    const onF = mine.filter(x => x.about === f.id);
    const aboutF = g.guesses.filter(x => x.about === f.id && !x.skip).length;
    const shouted = onF.some(x => PROMPTS[x.k] === 's');
    for (const k of MODES[g.mode]) {
      const shout = PROMPTS[k] === 's';
      if (onF.some(x => x.k === k) || (shout && shouted)) continue;
      const score = onF.length * 1000 + (shout !== wantShout ? 500 : 0) + aboutF * 10 + mix(me.id + f.id + k + mine.length) % 10;
      if (score < bestScore) { bestScore = score; best = { about: f.id, k }; }
    }
  }
  return best;
}

// a player's photo travels as a link, so each phone downloads it once and keeps it; the picture itself would otherwise
// go to every phone again with every vote. The tag changes with the photo.
const photoTags = new WeakMap();
function photoLink(g, f) {
  if (!f.photo) return '';
  let t = photoTags.get(f);
  if (!t || t.photo !== f.photo) photoTags.set(f, t = { photo: f.photo, tag: hash(f.photo).slice(0, 12) });
  return '/api/g/' + g.code + '/photo/' + encodeURIComponent(f.id) + '?v=' + t.tag;
}
// what everyone may see: tokens are left out, "claimed" says whether someone has taken that player.
// The picks on the open question stay hidden until the reveal, and the guesses until the finale shows them.
function publicState(g) {
  const st = {
    group: g.group,
    friends: g.friends.map(f => ({ id: f.id, name: f.name, nick: f.nick, mascot: f.mascot, photo: photoLink(g, f), handle: f.handle, photoCard: typeof f.photoCard === 'boolean' ? f.photoCard : g.mode !== 'ice', claimed: !!f.tok })),
    questions: g.questions, votes: g.votes, started: g.started, mode: g.mode, share: g.share, sound: g.sound, music: g.music, room: g.room,
    phase: g.phase, cur: g.cur, ready: Object.keys(g.ready),
    guessCount: g.guesses.filter(x => !x.skip).length,
    firstCount: g.pairs.filter(x => x.a).length
  };
  if (g.phase === 'intro') { st.intros = g.intros; st.introAt = g.introAt; }
  // who has written their first impression (or what they think now); players without one count as done
  if (g.phase === 'first') st.pairDone = players(g).filter(f => { const p = pairBy(g, f.id); return !p || p.a; }).map(f => f.id);
  if (g.phase === 'now') st.pairDone = players(g).filter(f => { const p = pairBy(g, f.id); return !p || !p.a || p.b; }).map(f => f.id);
  if (g.phase === 'vote') {
    st.votes = { ...g.votes }; delete st.votes[g.cur];
    st.voted = Object.keys(g.votes[g.cur] || {});
  }
  // the starter questions already played, so the host's Next round screen can show what is left
  if (g.phase === 'end') st.played = g.played || [];
  if (g.phase === 'finale' || g.phase === 'end') {
    const upTo = g.phase === 'end' ? g.order.length : g.fin + 1;
    st.finale = g.order.slice(0, upTo).map(id => itemOf(g, id)).filter(Boolean)
      .map(x => (x.k ? { id: x.id, by: x.by, about: x.about, k: x.k, a: x.a, ok: x.ok, r: x.r || '' } : { id: x.id, by: x.by, about: x.about, k: 'pair', a: x.a, b: x.b, ok: x.ok }));
    st.fin = g.fin; st.finTotal = g.order.length;
  }
  return st;
}
// the game plus who the caller is; the state is left out when the caller already has this revision
function reply(g, req, since, m = memberOf(g, req)) {
  const out = { rev: g.rev, me: m ? m.id : null, host: isHostOf(g, req), away: awayIds(g), screen: Date.now() - g.scrAt < SCREEN_MS };
  if (m && g.phase === 'vote') out.myPick = (g.votes[g.cur] || {})[m.id] || null;
  if (since !== g.rev) {
    out.state = publicState(g);
    // the host's panel shows how many questions each category still has
    if (out.host) out.catLeft = catLeft(g);
    if (m) {
      out.prompt = promptFor(g, m); out.myGuesses = g.guesses.filter(x => x.by === m.id && !x.skip).length;
      const p = pairBy(g, m.id);
      out.myPair = p ? { about: p.about, a: p.a, b: p.b } : null;
    }
  }
  return out;
}
function changed(g) {
  if (g.phase === 'end' && g.was !== 'end') bump('finished', g.ref);
  g.was = g.phase;
  g.rev++; persist(g);
}
function dropFriend(g, id) {
  g.friends = g.friends.filter(f => f.id !== id);
  for (const q in g.votes) { const v = g.votes[q]; delete v[id]; for (const k in v) if (v[k] === id) delete v[k]; }
  delete g.ready[id]; g.live.delete(id);
  const at = g.intros.indexOf(id);
  if (at >= 0) { g.intros.splice(at, 1); if (at < g.introAt) g.introAt--; }
  // their guesses go too; the finale keeps its place
  const gone = new Set(g.guesses.concat(g.pairs).filter(x => x.by === id || x.about === id).map(x => x.id));
  if (!gone.size) return;
  g.pairs = g.pairs.filter(x => !gone.has(x.id));
  const before = g.order.slice(0, g.fin).filter(x => !gone.has(x)).length;
  if (gone.has(g.order[g.fin])) g.finAt = 0;
  g.guesses = g.guesses.filter(x => !gone.has(x.id));
  g.order = g.order.filter(x => !gone.has(x));
  g.fin = before;
}
// back to the waiting room with a clean slate: same players and questions
// starter questions not in the game now and not played earlier, per category
function catPool(g) {
  const pack = STARTER[g.mode === 'ice' ? 'ice' : 'friends'], key = t => String(t).toLowerCase();
  const seen = new Set((g.played || []).concat(g.questions.map(q => key(q.text))));
  return pack.cats.map(c => c.questions.filter(q => !seen.has(key(q))));
}
const catLeft = g => catPool(g).map(l => l.length);
// the Host panel's question picker: how many from each category. Only the questions still to come change: a started
// game keeps the ones it has played and the one everyone is on. New ones are questions this game has never had.
// fresh swaps every category question still to come for new ones, keeping the numbers.
function setCats(g, counts, fresh) {
  const pack = STARTER[g.mode === 'ice' ? 'ice' : 'friends'], cats = pack.cats, key = t => String(t).toLowerCase();
  if (!Array.isArray(counts) || counts.length !== cats.length) return 'bad_counts';
  const catOf = t => cats.findIndex(c => c.questions.some(q => key(q) === key(t)));
  let li = !g.started ? -1 : g.phase === 'end' ? g.questions.length - 1 : g.questions.findIndex(q => q.id === g.cur);
  if (g.started && li < 0) li = g.questions.length - 1;
  const locked = g.questions.slice(0, li + 1), open = g.questions.slice(li + 1), pool = catPool(g).map(shuffle);
  const keep = new Set(), add = [];
  cats.forEach((c, i) => {
    const mine = shuffle(open.filter(q => catOf(q.text) === i)), lockN = locked.filter(q => catOf(q.text) === i).length;
    const want = Math.max(0, Math.min(Math.floor(Number(counts[i]) || 0) - lockN, mine.length + pool[i].length));
    const take = fresh ? Math.min(want, pool[i].length) : Math.max(0, want - mine.length);
    // a shuffle with too few new ones left keeps some of the old ones
    mine.slice(0, want - take).forEach(q => keep.add(q.id));
    pool[i].slice(0, take).forEach(t => add.push({ id: newId('q'), text: t }));
  });
  const tail = open.filter(q => catOf(q.text) < 0 || keep.has(q.id));
  if (locked.length + tail.length + add.length > MAX_QUESTIONS) return 'too_many_questions';
  // new ones land at random places among the questions still to come
  for (const q of add) tail.splice(crypto.randomInt(tail.length + 1), 0, q);
  for (const q of open) if (!tail.includes(q)) delete g.votes[q.id];
  g.questions = locked.concat(tail);
  if (!g.started) g.cur = (g.questions[0] || {}).id || '';
  // a game that ran out of questions, or finished, carries on with the next one
  else if ((!g.cur || g.phase === 'end') && tail.length) { g.cur = tail[0].id; g.phase = 'vote'; g.ready = {}; }
  return '';
}
function resetGame(g) {
  Object.assign(g, { votes: {}, guesses: [], pairs: [], order: [], fin: 0, finAt: 0, ready: {}, intros: [], introAt: 0, phase: 'vote', cur: (g.questions[0] || {}).id || '', started: false });
}
// Play again: the same number from each category, but questions the game has not played yet (once a category
// runs out it starts over). The host's own questions and the always-in ones stay, and an always-in one never
// lands where it was last game.
// The host can change the round first (opt, from the Play again screen): counts, a number per category;
// keepOwn false drops their own questions (the always-in ones stay); add, new questions of their own.
function redeal(g, opt = {}) {
  const pack = STARTER[g.mode === 'ice' ? 'ice' : 'friends'], key = t => String(t).toLowerCase();
  const catOf = t => pack.cats.findIndex(c => c.questions.some(q => key(q) === key(t)));
  const pinKeys = new Set(pack.pins.flatMap(c => c.questions).map(key));
  let counts = pack.cats.map(() => 0), keep = [];
  for (const q of g.questions) { const c = catOf(q.text); if (c >= 0) counts[c]++; else keep.push(q); }
  const custom = Array.isArray(opt.counts) || opt.keepOwn === false || Array.isArray(opt.add);
  // the always-in questions are for the first game only; without a plan from the host, their places go to fresh ones
  const pinsOut = keep.filter(q => pinKeys.has(key(q.text))).length;
  keep = keep.filter(q => !pinKeys.has(key(q.text)));
  if (!custom && !counts.some(Boolean) && !pinsOut) return false;
  if (Array.isArray(opt.counts) && opt.counts.length === pack.cats.length)
    counts = opt.counts.map((n, i) => Math.min(Math.max(0, Math.floor(Number(n) || 0)), pack.cats[i].questions.length));
  if (opt.keepOwn === false) keep = [];
  if (Array.isArray(opt.add)) {
    const have = new Set(keep.map(q => key(q.text)));
    for (const t of opt.add.slice(0, MAX_QUESTIONS).map(qtext).filter(Boolean)) if (!have.has(key(t))) { have.add(key(t)); keep.push({ id: newId('q'), text: t }); }
  }
  const was = g.questions.map(q => key(q.text));
  // a starter question this game has played never comes back
  const played = new Set((g.played || []).concat(was));
  const left = pack.cats.map(c => shuffle(c.questions.filter(q => !played.has(key(q))))), picked = pack.cats.map(() => []);
  let short = custom ? 0 : pinsOut;
  pack.cats.forEach((c, i) => { picked[i] = left[i].splice(0, counts[i]); short += counts[i] - picked[i].length; });
  // a category that ran out: make up the number from the others, the ones in use first, evenly
  while (short > 0) {
    const open = pack.cats.map((_, j) => j).filter(j => left[j].length); if (!open.length) break;
    const used = open.filter(j => counts[j] > 0), pool = used.length ? used : open, lo = Math.min(...pool.map(j => picked[j].length));
    const j = pool.find(k => picked[k].length === lo); picked[j].push(left[j].shift()); short--;
  }
  const fresh = picked.flat().map(text => ({ id: newId('q'), text }));
  const out = shuffle(keep.concat(fresh)).slice(0, MAX_QUESTIONS);
  g.played = [...played].concat(fresh.map(q => key(q.text))).slice(-1000);
  g.questions = out;
  return true;
}
function applyProfile(f, b) {
  const name = str(b.name, NAME_MAX);
  if (name) f.name = name;
  if (typeof b.nick === 'string') f.nick = str(b.nick, NAME_MAX);
  if (MASCOTS.includes(b.mascot)) f.mascot = b.mascot;
  if (typeof b.handle === 'string') f.handle = str(b.handle, 40);
  if (b.photo === '') f.photo = '';
  else if (okPhoto(b.photo)) f.photo = b.photo;
  if (typeof b.photoCard === 'boolean') f.photoCard = b.photoCard;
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
function originOf(req) {
  const host = String(req.headers.host || '').replace(/[^A-Za-z0-9.:\-\[\]]/g, '') || 'localhost';
  return (req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http') + '://' + host;
}
// the About page shows the game's accounts that are set; the line of any that isn't comes out
const ownLinks = html => FOLLOW_SITES.reduce((h, [k, , host]) => {
  const url = FOLLOW && ((FOLLOW.links.find(l => l.k === k) || {}).url || (!FOLLOW.links.length && followLink(FOLLOW.url, host)));
  return url ? h.replace(`%${k.toUpperCase()}%`, () => escHtml(url)) : h.replace(new RegExp(`^.*%${k.toUpperCase()}%.*\\r?\\n`, 'm'), '');
}, html);
function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/about') p = '/about.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    // link previews need full addresses: the public one when known, else the one this request came in on
    if (ext === '.html') data = Buffer.from(ownLinks(data.toString('utf8')).replace(/%ORIGIN%/g, PUBLIC_URL || originOf(req)));
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

// ---------- the private stats page: /stats?key=STATS_KEY ----------
// compares hashes so the check takes the same time however much of the key is right
const keyOk = k => typeof k === 'string' && STATS_KEY.length >= 8 && crypto.timingSafeEqual(Buffer.from(hash(k)), Buffer.from(hash(STATS_KEY)));
const escHtml = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayStr = back => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
// ---------- the inbox: question ideas, feedback and problems sent from the site, read on the stats page ----------
const FEEDBACK = { question: 'Question idea', feedback: 'Feedback', broken: "Something's broken" };
const FROM = { home: 'home page', end: 'end screen' };
// "iPhone, Safari": enough to look into a problem, without keeping the browser's whole description
function phoneOf(ua) {
  ua = String(ua || '');
  const d = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac or iPad' : /Linux/.test(ua) ? 'Linux' : 'unknown device';
  const b = /Instagram/.test(ua) ? 'inside Instagram' : /Snapchat/.test(ua) ? 'inside Snapchat' : /TikTok|musical_ly|BytedanceWebview/i.test(ua) ? 'inside TikTok' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return d + (b ? ', ' + b : '');
}
// what people type, without control characters (line breaks are fine) or text-direction tricks
const plain = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
async function takeFeedback(req, res) {
  const b = await readJSON(req);
  if (STATS_KEY.length < 8) return send(res, 404, { error: 'not_found' }); // nowhere to read it
  const text = plain(b.text, 300), kind = Object.hasOwn(FEEDBACK, b.kind) ? b.kind : 'feedback';
  if (!text) return send(res, 400, { error: 'need_text' });
  // a whole room can share one Wi-Fi address, so this leaves space for a group while stopping a flood
  if (tooMany(req, 'feedback', 20)) return send(res, 429, { error: 'too_many_messages' });
  const msg = { id: crypto.randomBytes(6).toString('hex'), t: Date.now(), kind, text, by: plain(b.by, 40).replace(/\n/g, ' '), from: Object.hasOwn(FROM, b.from) ? b.from : 'home' };
  if (modeOf(b.mode) === b.mode) msg.mode = b.mode;
  if (kind === 'broken') msg.phone = phoneOf(req.headers['user-agent']);
  await store.addInbox(JSON.stringify(msg));
  bump('feedback');
  return send(res, 201, { ok: true });
}
async function inboxItems() {
  return (await store.readInbox()).map(raw => { try { const m = JSON.parse(raw); return m && m.id && m.text ? { ...m, raw } : null; } catch (e) { return null; } }).filter(Boolean);
}
const when = t => new Date(t).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function inboxHtml(items, key, show) {
  const kinds = Object.keys(FEEDBACK), n = k => items.filter(m => m.kind === k).length;
  if (!kinds.includes(show)) show = '';
  const tab = (k, label, c) => (show === k ? `<b>${label} (${c})</b>` : `<a href="/stats?key=${key}${k ? '&amp;in=' + k : ''}#inbox">${label} (${c})</a>`);
  const list = items.filter(m => !show || m.kind === show), row = m => `<li><div class="mt"><span class="k ${m.kind}">${escHtml(FEEDBACK[m.kind] || 'Feedback')}</span> ${escHtml([when(m.t), FROM[m.from], m.mode === 'ice' ? 'Icebreaker' : m.mode === 'friends' ? 'Friends game' : '', m.phone].filter(Boolean).join(' · '))}</div>
<p class="tx">${m.kind === 'question' ? '<i>Who’s most likely to…</i> ' : ''}${escHtml(m.text)}</p>
<div class="ft"><span>${m.by ? 'From ' + escHtml(m.by) : 'No name left'}</span><form method="post" action="/stats?key=${key}${show ? '&amp;in=' + show : ''}" onsubmit="return confirm('Delete this message?')"><input type="hidden" name="del" value="${escHtml(m.id)}"><button>Delete</button></form></div></li>`;
  const first = list.slice(0, 5).map(row).join(''), rest = list.slice(5);
  return `<h2 id="inbox">Inbox</h2>
<div class="tabs">${tab('', 'All', items.length)} ${tab('question', 'Question ideas', n('question'))} ${tab('feedback', 'Feedback', n('feedback'))} ${tab('broken', 'Broken', n('broken'))}</div>
${list.length ? `<ul class="inbox">${first}</ul>${rest.length ? `<details><summary>Show ${rest.length} older</summary><ul class="inbox">${rest.map(row).join('')}</ul></details>` : ''}` : '<p>No messages yet.</p>'}
<p>Newest first, times in UTC. The last ${INBOX_MAX} messages are kept until you delete them.</p>`;
}
// the Delete buttons on the inbox: a plain form, back to the page afterwards
async function statsPost(req, res, url) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 2000) { res.writeHead(413); return res.end(); } chunks.push(c); }
  const id = new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('del');
  const m = id && (await inboxItems()).find(x => x.id === id);
  if (m) await store.removeInbox(m.raw);
  const show = url.searchParams.get('in');
  res.writeHead(303, { Location: '/stats?key=' + encodeURIComponent(url.searchParams.get('key')) + (Object.hasOwn(FEEDBACK, show || '') ? '&in=' + show : '') + '#inbox', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.end();
}

async function statsPage(req, res, url) {
  if (!['GET', 'HEAD', 'POST'].includes(req.method)) { res.writeHead(405); return res.end(); }
  // no key set, or the wrong one: the page doesn't exist
  const right = keyOk(url.searchParams.get('key')); // only wrong keys count, so clearing the inbox can't lock you out
  if (tooMany(req, 'stats', 30, !right) || !right) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  if (req.method === 'POST') return statsPost(req, res, url);
  const [saved, inbox] = await Promise.all([store.readStats(), inboxItems()]), counts = { ...saved };
  for (const k in pending) counts[k] = (Number(counts[k]) || 0) + pending[k];
  const rows = [];
  for (const k in counts) { const [day, ev, ref] = k.split('|'); if (EVENTS[ev]) rows.push({ day, ev, ref: ref || '-', n: Number(counts[k]) || 0 }); }
  const span = ['7', '30', 'all'].includes(url.searchParams.get('days')) ? url.searchParams.get('days') : '30';
  const from = span === 'all' ? '' : dayStr(Number(span) - 1);
  const sum = (ev, since = '', ref) => rows.reduce((t, r) => t + (r.ev === ev && r.day >= since && (ref === undefined || r.ref === ref) ? r.n : 0), 0);
  const key = encodeURIComponent(url.searchParams.get('key'));
  const nf = n => n.toLocaleString('en-GB');
  const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
  const per = (a, b) => (b ? (a / b).toFixed(1) : '–');

  // games with a phone checking in during the last two minutes
  let liveGames = 0, livePlayers = 0;
  const now = Date.now();
  for (const g of games.values()) {
    const n = [...g.live.values()].filter(t => now - t < 12e4).length;
    if (n) { liveGames++; livePlayers += n; }
  }

  const totals = Object.keys(EVENTS).map(ev => `<tr><th>${escHtml(EVENTS[ev])}</th><td>${nf(sum(ev, dayStr(0)))}</td><td>${nf(sum(ev, dayStr(6)))}</td><td>${nf(sum(ev, dayStr(29)))}</td><td>${nf(sum(ev))}</td></tr>`).join('');
  const s = ev => sum(ev, from);
  const health = [
    ['Players per game', per(s('joined'), s('created'))],
    ['Games started, of those created', pct(s('started'), s('created'))],
    ['Games played to the end, of those started', pct(s('finished'), s('started'))],
    ['Play again, per game played to the end', per(s('again'), s('finished'))],
    ['Games hosted by someone who first played', pct(s('converted'), s('created'))],
    ['Share cards sent, of cards made and viewers opened', pct(s('card_out'), s('card') + s('card_view') + s('card_wrap'))]
  ].map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('');

  const COLS = ['visit', 'created', 'started', 'finished', 'joined', 'converted'];
  const refs = [...new Set(rows.filter(r => r.day >= from).map(r => r.ref))]
    .map(ref => ({ ref, c: COLS.map(ev => sum(ev, from, ref)) }))
    .filter(x => x.c.some(Boolean))
    .sort((a, b) => b.c[1] - a.c[1] || b.c[0] - a.c[0] || a.ref.localeCompare(b.ref));
  const byRef = refs.map(x => `<tr><th>${x.ref === '-' ? '<i>no tag</i>' : escHtml(x.ref)}</th>${x.c.map(n => `<td>${nf(n)}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${COLS.length + 1}">Nothing yet.</td></tr>`;

  const DAILY = ['visit', 'invite', 'created', 'finished', 'joined', 'card_out'];
  let daily = '';
  for (let i = 0; i < 14; i++) { const d = dayStr(i); daily += `<tr><th>${d}</th>${DAILY.map(ev => `<td>${nf(rows.reduce((t, r) => t + (r.ev === ev && r.day === d ? r.n : 0), 0))}</td>`).join('')}</tr>`; }

  const short = { visit: 'Visits', invite: 'Invites opened', created: 'Games', started: 'Started', finished: 'Finished', joined: 'Players', converted: 'Player → host', card_out: 'Cards sent' };
  const tab = (v, label) => (span === v ? `<b>${label}</b>` : `<a href="/stats?key=${key}&amp;days=${v}">${label}</a>`);
  const gcDash = GOATCOUNTER ? GOATCOUNTER.replace(/\/count$/, '') : '';
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Stats · Most Likely To</title>
<style>
body{margin:0;background:#FFF6E9;color:#1B0F2E;font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;padding:20px}
main{max-width:760px;margin:0 auto}h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px}
p{margin:6px 0;color:#4a3d5c}.live{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}
.live div{background:#fff;border:3px solid #1B0F2E;border-radius:14px;padding:10px 16px;box-shadow:4px 4px 0 #1B0F2E}.live b{display:block;font-size:28px}
.wrap{overflow-x:auto;background:#fff;border:3px solid #1B0F2E;border-radius:14px}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{padding:8px 12px;border-bottom:1px solid #eadfcd;text-align:right;white-space:nowrap}
th:first-child{text-align:left;font-weight:600}thead th{background:#1B0F2E;color:#fff;font-weight:700}tr:last-child>*{border-bottom:0}
.tabs{display:flex;gap:6px 14px;flex-wrap:wrap;margin:8px 0}a{color:#c2185b}
.inbox{list-style:none;margin:10px 0;padding:0;display:grid;gap:10px}.inbox li{background:#fff;border:3px solid #1B0F2E;border-radius:14px;padding:12px 14px;min-width:0}
.mt,.ft{font-size:14px;color:#4a3d5c}.k{display:inline-block;padding:2px 9px;margin-right:4px;border-radius:99px;font-weight:700;color:#1B0F2E;background:#FFD23F}.k.feedback{background:#BFE3FF}.k.broken{background:#FFB3C7}
.tx{margin:8px 0;color:#1B0F2E;font-size:17px;white-space:pre-line;overflow-wrap:anywhere}.tx i{color:#4a3d5c}.ft{display:flex;justify-content:space-between;align-items:center;gap:12px;overflow-wrap:anywhere}
.ft button{font:inherit;font-weight:700;padding:10px 14px;background:none;border:0;color:#c2185b;text-decoration:underline;cursor:pointer}summary{padding:10px 0;font-weight:700;cursor:pointer}
</style></head><body><main>
<h1>Most Likely To · stats</h1>
<p>The counters keep no names, game codes or addresses. Days are UTC. Counters are saved every 5 minutes; this page includes the unsaved ones.</p>
<div class="live"><div><b>${liveGames}</b>games being played now</div><div><b>${livePlayers}</b>phones in them</div></div>
${inboxHtml(inbox, key, url.searchParams.get('in'))}
<h2>Totals</h2>
<div class="wrap"><table><thead><tr><th></th><th>Today</th><th>7 days</th><th>30 days</th><th>All time</th></tr></thead><tbody>${totals}</tbody></table></div>
<div class="tabs">Showing below: ${tab('7', 'Last 7 days')} ${tab('30', 'Last 30 days')} ${tab('all', 'All time')}</div>
<h2>How games go</h2>
<div class="wrap"><table><tbody>${health}</tbody></table></div>
<h2>By link tag (?ref=)</h2>
<p>Games and their players count under the last tagged link their host opened in the 30 days before. Visits count under the tag they came in on.</p>
<div class="wrap"><table><thead><tr><th>Tag</th>${COLS.map(ev => `<th>${short[ev]}</th>`).join('')}</tr></thead><tbody>${byRef}</tbody></table></div>
<h2>Last 14 days</h2>
<div class="wrap"><table><thead><tr><th>Day</th>${DAILY.map(ev => `<th>${short[ev]}</th>`).join('')}</tr></thead><tbody>${daily}</tbody></table></div>
${gcDash ? `<p style="margin-top:20px">Devices, countries and where visitors came from: <a href="${escHtml(gcDash)}" rel="noreferrer">GoatCounter</a>.</p>` : ''}
</main></body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : html);
}

// ---------- routes ----------
const GAME_ROUTE = /^\/api\/g\/([A-Za-z0-9]{6})(?:\/(join|me|leave|vote|ready|guess|impression|judge|intro|host))?$/;
const PHOTO_ROUTE = /^\/api\/g\/([A-Za-z0-9]{6})\/photo\/([\w%.-]{1,120})$/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // for uptime pingers (e.g. cron-job.org every 14 minutes) that keep a free Render server awake
    if (p === '/ping') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('ok'); }
    if (p === '/api/info' && req.method === 'GET') {
      // the page says where it was opened (health checks don't), at most 30 counted per address per 10 minutes
      const at = url.searchParams.get('at');
      if ((at === 'home' || at === 'invite') && !tooMany(req, 'visit', 30)) bump(at === 'home' ? 'visit' : 'invite', refOf(url.searchParams.get('ref')));
      return send(res, 200, { gc: GOATCOUNTER || null, pinRequired: !!HOST_PIN, starter: STARTER.friends.list, starterIce: STARTER.ice.list, cats: { friends: STARTER.friends.cats, ice: STARTER.ice.cats }, pins: { friends: STARTER.friends.pins, ice: STARTER.ice.pins }, public: PUBLIC_URL || null, lan: isLocalReq(req) ? lanUrl() : null, follow: FOLLOW, inbox: STATS_KEY.length >= 8 });
    }

    // the page reports a share card made or sent, a big screen opened, or a tap on a Follow button
    if (p === '/api/hit' && req.method === 'POST') {
      const b = await readJSON(req);
      if (['card', 'card_out', 'card_view', 'card_wrap', 'screen', 'follow', 'follow_tiktok', 'follow_snapchat', 'follow_instagram', 'about'].includes(b.e) && !tooMany(req, 'hit', 60)) bump(b.e);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/feedback' && req.method === 'POST') return await takeFeedback(req, res);
    if (p === '/stats') return await statsPage(req, res, url);

    // host a new game
    if (p === '/api/groups' && req.method === 'POST') {
      const b = await readJSON(req);
      if (tooMany(req, 'create', 10)) return send(res, 429, { error: 'rate_limited' });
      if (!pinMatches(b.pin)) return send(res, 401, { error: 'wrong_pin' });
      if ((await store.count()) >= MAX_GAMES) return send(res, 503, { error: 'server_full' });
      const token = newToken();
      const g = clean({ group: str(b.group, 40) || 'Our crew', mode: modeOf(b.mode), questions: (Array.isArray(b.questions) ? b.questions : []).map(t => ({ text: qtext(t) })) });
      Object.assign(g, { code: await newCode(), rev: 1, host: hash(token), created: Date.now(), seen: Date.now(), started: false, ref: refOf(b.ref) });
      games.set(g.code, g); persist(g);
      bump('created', g.ref); if (g.mode === 'ice') bump('created_ice', g.ref);
      // this phone played in someone else's game before hosting its own
      if (b.wasPlayer === true) bump('converted', g.ref);
      return send(res, 201, { code: g.code, hostToken: token, ...reply(g, req), host: true });
    }

    const pic = p.match(PHOTO_ROUTE);
    if (pic) {
      if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
      if (tooMany(req, 'miss', 40, false)) return send(res, 429, { error: 'rate_limited' });
      const g = await getGame(pic[1]);
      if (!g) { tooMany(req, 'miss', 40); return send(res, 404, { error: 'no_game' }); }
      const f = g.friends.find(x => encodeURIComponent(x.id) === pic[2]);
      if (!f || !f.photo) return send(res, 404, { error: 'no_photo' });
      const [, type, data] = f.photo.match(/^data:(image\/\w+);base64,(.*)$/);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      return res.end(Buffer.from(data, 'base64'));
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
      const me = memberOf(g, req);
      if (me) g.live.set(me.id, Date.now());
      tick(g);
      if (!action) {
        if (url.searchParams.get('scr') === '1') g.scrAt = Date.now();
        return send(res, 200, reply(g, req, Number(url.searchParams.get('rev'))));
      }

      if (action === 'join') {
        if (me) return send(res, 200, reply(g, req)); // this device is already in
        // a whole event can share one Wi-Fi address: room for two full games in 10 minutes
        if (tooMany(req, 'join', 150)) return send(res, 429, { error: 'rate_limited' });
        let f;
        if (b.claim) {
          // take over a player that nobody has claimed yet (players moved over from the old single game)
          f = g.friends.find(x => x.id === b.claim);
          if (!f || f.tok) return send(res, 409, { error: 'already_claimed', ...reply(g, req) });
        } else {
          if (g.friends.length >= MAX_FRIENDS) return send(res, 409, { error: 'game_full' });
          if (!str(b.name, NAME_MAX)) return send(res, 400, { error: 'name_required' });
          f = { id: newId('f'), name: '', nick: '', mascot: '', photo: '', handle: '', photoCard: null, tok: '' };
          applyProfile(f, b);
          g.friends.push(f);
          // joined during the introductions: they get a turn at the end
          if (g.phase === 'intro') g.intros.push(f.id);
          bump('joined', g.ref);
        }
        const token = newToken();
        f.tok = hash(token);
        g.live.set(f.id, Date.now());
        changed(g);
        return send(res, 200, { memberToken: token, ...reply(g, req, undefined, f) });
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
            const nq = { id: newId('q'), text: t };
            g.questions.push(nq);
            // a game that ran out of questions, or finished, carries on with the new one
            if (!g.cur || g.phase === 'end') { g.cur = nq.id; g.phase = 'vote'; g.ready = {}; }
            break;
          }
          case 'cats': {
            const err = setCats(g, b.counts, !!b.fresh);
            if (err) return send(res, err === 'bad_counts' ? 400 : 409, { error: err, ...reply(g, req) });
            break;
          }
          case 'editq': { const t = qtext(b.text); if (q && t) q.text = t; break; }
          case 'delq': {
            const i = g.questions.findIndex(x => x.id === b.id);
            if (i < 0) break;
            g.questions.splice(i, 1); delete g.votes[b.id];
            // the question everyone is on was removed: move to the one after it
            if (g.cur === b.id) {
              const next = g.questions[i];
              g.ready = {};
              if (next) { g.cur = next.id; g.phase = 'vote'; }
              else { g.cur = ''; if (g.started && (g.phase === 'vote' || g.phase === 'reveal')) toFinale(g); }
            }
            break;
          }
          case 'share': if (SHARE.includes(b.v)) g.share = b.v; break;
          case 'sound': if (SOUND.includes(b.v)) g.sound = b.v; break;
          case 'music': if (MUSIC.includes(b.v)) g.music = b.v; break;
          case 'room': if (ROOM.includes(b.v)) g.room = b.v; break;
          case 'kick': dropFriend(g, String(b.id)); break;
          case 'reset': resetGame(g); break;
          case 'again': {
            const before = g.questions, played = g.played;
            redeal(g, b.round && typeof b.round === 'object' ? b.round : {});
            if (!g.questions.length) { g.questions = before; g.played = played; return send(res, 400, { error: 'no_questions', ...reply(g, req) }); }
            resetGame(g); bump('again', g.ref); break;
          }
          case 'start':
            if (g.started) return send(res, 200, reply(g, req));
            Object.assign(g, { started: true, phase: 'vote', cur: (g.questions[0] || {}).id || '', ready: {}, pairs: [], intros: [], introAt: 0 });
            if (g.mode === 'ice') { startFirsts(g); startIntros(g); }
            bump('started', g.ref);
            break;
          // the host can move the group on without waiting for everyone
          case 'reveal':
            if (g.phase !== 'vote') return send(res, 200, reply(g, req));
            if (!Object.keys(g.votes[g.cur] || {}).length) return send(res, 409, { error: 'no_votes', ...reply(g, req) });
            g.phase = 'reveal'; g.ready = {};
            break;
          case 'next':
            if (g.phase === 'reveal') nextQuestion(g);
            else if (g.phase === 'intro') g.introAt++;
            else if (g.phase === 'first') g.phase = 'vote';
            else if (g.phase === 'now') toFinale(g);
            else return send(res, 200, reply(g, req));
            break;
          case 'skipintros':
            if (g.phase !== 'intro') return send(res, 200, reply(g, req));
            endIntros(g);
            break;
          case 'skipguess':
            if (g.phase !== 'finale' || (b.id && b.id !== g.order[g.fin])) return send(res, 200, reply(g, req));
            g.fin++; g.finAt = 0;
            break;
          // the guesses not shown yet are dropped from the show, so they do not come back later
          case 'scores': if (g.phase !== 'finale') return send(res, 200, reply(g, req)); g.fin = g.order.length; g.finAt = 0; g.phase = 'end'; break;
          case 'delete': removeGame(g); return send(res, 200, { deleted: true });
          default: return send(res, 400, { error: 'unknown_op' });
        }
        changed(g); tick(g);
        return send(res, 200, reply(g, req));
      }

      if (!me) return send(res, 401, { error: 'not_member', ...reply(g, req) });
      if (action === 'me') { applyProfile(me, b); changed(g); return send(res, 200, reply(g, req)); }
      if (action === 'leave') { dropFriend(g, me.id); changed(g); tick(g); return send(res, 200, reply(g, req)); }
      if (action === 'vote') {
        if (!g.started) return send(res, 409, { error: 'not_started', ...reply(g, req) });
        if (!g.questions.some(x => x.id === b.qid) || (b.pick !== NOBODY && !g.friends.some(x => x.id === b.pick))) {
          return send(res, 400, { error: 'unknown_question_or_friend', ...reply(g, req) });
        }
        // only the question everyone is on, and only until the reveal
        if (g.phase !== 'vote' || b.qid !== g.cur) return send(res, 409, { error: 'too_late', ...reply(g, req) });
        (g.votes[b.qid] = g.votes[b.qid] || {})[me.id] = b.pick;
        changed(g); tick(g);
        return send(res, 200, reply(g, req));
      }
      if (action === 'ready') {
        if (g.phase !== 'reveal' || b.qid !== g.cur) return send(res, 200, reply(g, req));
        g.ready[me.id] = true;
        changed(g); tick(g);
        return send(res, 200, reply(g, req));
      }
      if (action === 'guess') {
        // a guess finished as the finale begins still counts: it joins the end of the show
        if (g.phase === 'end') return send(res, 409, { error: 'too_late', ...reply(g, req) });
        const about = g.friends.find(f => f.id === b.about && f.tok && f.id !== me.id);
        if (!about || !MODES[g.mode].includes(b.k)) return send(res, 400, { error: 'unknown_question_or_friend', ...reply(g, req) });
        // the same prompt sent twice (a double tap) counts once
        if (g.guesses.some(x => x.by === me.id && x.about === about.id && x.k === b.k)) return send(res, 200, reply(g, req));
        const mine = g.guesses.filter(x => x.by === me.id);
        if (g.guesses.length >= MAX_GUESSES || mine.length >= 80 || (!b.skip && mine.filter(x => !x.skip).length >= 30)) {
          return send(res, 409, { error: 'too_many_guesses', ...reply(g, req) });
        }
        if (b.skip) g.guesses.push({ id: newId('g'), by: me.id, about: about.id, k: b.k, skip: true });
        else {
          const a = str(b.a, 80);
          if (!a) return send(res, 400, { error: 'empty_guess', ...reply(g, req) });
          const x = { id: newId('g'), by: me.id, about: about.id, k: b.k, a, ok: null };
          g.guesses.push(x);
          if (g.phase === 'finale') g.order.push(x.id);
        }
        changed(g);
        return send(res, 200, reply(g, req));
      }
      if (action === 'impression') {
        // the first impression, which can still come in late; or, after the questions, what they think now
        const p = pairBy(g, me.id), t = str(b.text, 80);
        if (!p) return send(res, 409, { error: 'too_late', ...reply(g, req) });
        if (!t) return send(res, 400, { error: 'empty_guess', ...reply(g, req) });
        if (g.phase === 'now' && p.a) p.b = t;
        else if (['first', 'vote', 'reveal'].includes(g.phase)) p.a = t;
        else return send(res, 409, { error: 'too_late', ...reply(g, req) });
        changed(g); tick(g);
        return send(res, 200, reply(g, req));
      }
      if (action === 'intro') {
        // the person saying hi is done: on to the next one (at says whose turn they were on, so a double tap counts once)
        if (g.phase !== 'intro' || g.intros[g.introAt] !== me.id || Number(b.at) !== g.introAt) return send(res, 200, reply(g, req));
        g.introAt++;
        changed(g); tick(g);
        return send(res, 200, reply(g, req));
      }
      if (action === 'judge') {
        // only the friend a guess is about says whether it is right, once, while it is on screen;
        // a shoutout is answered with a short reply instead
        const it = g.phase === 'finale' ? finaleItem(g) : null;
        if (!it || it.id !== b.id || it.about !== me.id || it.ok !== null) return send(res, 409, { error: 'too_late', ...reply(g, req) });
        it.ok = !!b.ok; g.finAt = Date.now();
        if (it.k && PROMPTS[it.k] === 's') { it.ok = true; const r = str(b.reply, 120); if (r) it.r = r; }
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
    for (const v of FOLLOW_BAD) console.log(`${v} is left out: it must be an https link to that platform's site.`);
    if (!FOLLOW && (process.env.FOLLOW_TIKTOK || process.env.FOLLOW_SNAPCHAT || process.env.FOLLOW_INSTAGRAM || process.env.FOLLOW_URL)) console.log('The Follow buttons need FOLLOW_NAME too (your handle, e.g. @mostlikely.gh).');
  });

  // Render stops free servers when they go quiet and on every deploy: save what is pending first
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      server.close();
      setTimeout(() => process.exit(1), 8000).unref();
      Promise.all([flushAll(), flushStats()]).finally(() => process.exit(0));
    });
  }
})();
