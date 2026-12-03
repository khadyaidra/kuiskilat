// KuisKilat – server Node.js tanpa dependensi (http, fs, crypto saja)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000, PUB = path.join(__dirname, 'public');
const DB_FILE = path.join(__dirname, 'data', 'db.json');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

// ---------- Database (file JSON) ----------
let db = { users: [], quizzes: [], results: [] };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
const saveDb = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1));
const uid = () => crypto.randomBytes(6).toString('hex');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function addUser(username, password, name, role) {
  const salt = crypto.randomBytes(8).toString('hex');
  const u = { id: uid(), username: username.toLowerCase(), name, role, salt, hash: hashPw(password, salt), active: true, created: Date.now() };
  db.users.push(u); saveDb(); return u;
}
if (!db.users.length) {
  addUser('admin', 'admin123', 'Administrator', 'admin');
  const g = addUser('guru', 'guru123', 'Guru Demo', 'teacher');
  db.quizzes.push({ id: uid(), ownerId: g.id, title: 'AI dalam Asesmen Digital', timer: 20, created: Date.now(), questions: [
    { q: 'Apa tujuan "Pernyataan Pemanfaatan AI" pada asesmen?', o: ['Melarang semua AI', 'Menjelaskan apa yang boleh dan wajib dilaporkan terkait AI', 'Menambah nilai', 'Mengganti guru'], a: 1, e: 'Aturan AI menjadi transparan bagi siswa.' },
    { q: 'Tools yang cocok untuk kuis interaktif:', o: ['Quizizz', 'Notepad', 'Paint', 'Calculator'], a: 0, e: 'Quizizz, Google Forms, H5P, Moodle Quiz.' },
    { q: 'Menyalin jawaban AI tanpa melaporkan melanggar…', o: ['Efisiensi', 'Integritas akademik', 'Format file', 'Kecepatan internet'], a: 1, e: '' },
    { q: 'Langkah menjaga integritas akademik di asesmen digital:', o: ['Soal diacak & waktu dibatasi', 'Soal dibagikan dulu', 'Tanpa batas waktu', 'Jawaban dibagikan'], a: 0, e: '' },
    { q: 'LEVEL AIAS menggambarkan…', o: ['Kecepatan komputer', 'Tingkat izin penggunaan AI', 'Jumlah soal', 'Jenis font'], a: 1, e: 'AI Assessment Scale.' }] });
  saveDb();
  console.log('Akun awal dibuat -> admin/admin123 dan guru/guru123 (SEGERA ganti password!)');
}
const sessions = new Map(); // token -> userId
const pub = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active, created: u.created });

// ---------- Permainan live ----------
const games = new Map();
const rank = g => [...g.players.values()].sort((a, b) => b.score - a.score);
const qTimer = (g, q) => q.timer || g.quiz.timer;
const dist = g => { const q = g.quiz.questions[g.idx], d = q.o.map(() => 0); g.players.forEach(p => { if (p.cur && p.cur.choice >= 0) d[p.cur.choice]++; }); return d; };
function hView(g) {
  const q = g.quiz.questions[g.idx], v = { pin: g.pin, state: g.state, title: g.quiz.title, idx: g.idx, total: g.quiz.questions.length,
    players: [...g.players.values()].map(p => p.nick), answered: [...g.players.values()].filter(p => p.cur).length, count: g.players.size };
  if (g.state === 'question' || g.state === 'reveal') { v.q = { text: q.q, o: q.o }; v.left = Math.max(0, g.endsAt - Date.now()); v.timer = qTimer(g, q); }
  if (g.state === 'reveal') { v.correct = q.a; v.expl = q.e || ''; v.dist = dist(g); }
  if (g.state !== 'lobby') v.board = rank(g).slice(0, 8).map(p => ({ nick: p.nick, score: p.score }));
  return v;
}
function pView(g, p) {
  const q = g.quiz.questions[g.idx], v = { state: g.state, title: g.quiz.title, idx: g.idx, total: g.quiz.questions.length,
    nick: p.nick, score: p.score, rank: rank(g).findIndex(x => x.id === p.id) + 1, count: g.players.size };
  if (g.state === 'question') { v.q = { text: q.q, o: q.o }; v.left = Math.max(0, g.endsAt - Date.now()); v.timer = qTimer(g, q); v.answered = !!p.cur; }
  if (g.state === 'reveal') { v.q = { text: q.q, o: q.o }; v.correct = q.a; v.expl = q.e || ''; v.dist = dist(g); v.streak = p.streak;
    v.last = p.cur || { choice: -1, gained: 0, ok: false }; }
  if (g.state === 'finished') v.board = rank(g).slice(0, 10).map(x => ({ nick: x.nick, score: x.score }));
  return v;
}
const push = (res, v) => res.write('data: ' + JSON.stringify(v) + '\n\n');
function broadcast(g) {
  g.host.forEach(r => push(r, hView(g)));
  g.clients.forEach((r, pid) => { const p = g.players.get(pid); if (p) push(r, pView(g, p)); });
}
function nextQuestion(g) {
  clearTimeout(g.timer); g.idx++;
  if (g.idx >= g.quiz.questions.length) return finish(g);
  const q = g.quiz.questions[g.idx];
  g.players.forEach(p => p.cur = null);
  g.state = 'question'; g.qStart = Date.now(); g.endsAt = g.qStart + qTimer(g, q) * 1000;
  g.timer = setTimeout(() => reveal(g), qTimer(g, q) * 1000 + 300);
  broadcast(g);
}
function reveal(g) {
  if (g.state !== 'question') return; clearTimeout(g.timer);
  g.players.forEach(p => { if (!p.cur) p.streak = 0; });
  g.state = 'reveal'; broadcast(g);
}
function finish(g) {
  if (g.state === 'finished') return; clearTimeout(g.timer);
  g.state = 'finished';
  db.results.push({ id: uid(), pin: g.pin, date: Date.now(), quizTitle: g.quiz.title, hostId: g.hostId, total: g.quiz.questions.length,
    players: rank(g).map(p => ({ nick: p.nick, userId: p.userId, score: p.score, correct: p.correct })) });
  saveDb(); broadcast(g);
  setTimeout(() => games.delete(g.pin), 30 * 60 * 1000);
}

// ---------- Router ----------
const err = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
const SSE = Symbol('sse'), routes = [];
const R = (m, p, roles, fn) => routes.push({ m, roles, fn, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$') });
const clean = (s, n = 60) => String(s ?? '').trim().slice(0, n);

R('POST', '/api/register', null, ({ b }) => {
  const un = clean(b.username, 24).toLowerCase(), name = clean(b.name, 40) || un;
  if (!/^[a-z0-9_.]{3,24}$/.test(un)) throw err(400, 'Username 3-24 karakter (huruf kecil, angka, _ .)');
  if (String(b.password || '').length < 6) throw err(400, 'Password minimal 6 karakter');
  if (db.users.some(u => u.username === un)) throw err(409, 'Username sudah dipakai');
  return pub(addUser(un, b.password, name, 'player'));
});
R('POST', '/api/login', null, ({ b }) => {
  const u = db.users.find(x => x.username === clean(b.username, 24).toLowerCase());
  if (!u || u.hash !== hashPw(String(b.password || ''), u.salt)) throw err(401, 'Username atau password salah');
  if (!u.active) throw err(403, 'Akun dinonaktifkan. Hubungi admin.');
  const token = crypto.randomBytes(24).toString('hex'); sessions.set(token, u.id);
  return { token, user: pub(u) };
});
R('POST', '/api/logout', ['*'], ({ token }) => { sessions.delete(token); return { ok: 1 }; });
R('GET', '/api/me', ['*'], ({ u }) => pub(u));

// Admin: pengguna
R('GET', '/api/users', ['admin'], () => db.users.map(pub));
R('POST', '/api/users', ['admin'], ({ b }) => {
  const un = clean(b.username, 24).toLowerCase();
  if (!/^[a-z0-9_.]{3,24}$/.test(un) || String(b.password || '').length < 6) throw err(400, 'Username/password tidak valid');
  if (!['admin', 'teacher', 'player'].includes(b.role)) throw err(400, 'Peran tidak valid');
  if (db.users.some(u => u.username === un)) throw err(409, 'Username sudah dipakai');
  return pub(addUser(un, b.password, clean(b.name, 40) || un, b.role));
});
R('PATCH', '/api/users/:id', ['admin'], ({ p, b, u }) => {
  const t = db.users.find(x => x.id === p.id); if (!t) throw err(404, 'Pengguna tidak ditemukan');
  if (t.id === u.id && (b.role || b.active === false)) throw err(400, 'Tidak bisa mengubah peran/status akun sendiri');
  if (b.role) { if (!['admin', 'teacher', 'player'].includes(b.role)) throw err(400, 'Peran tidak valid'); t.role = b.role; }
  if (typeof b.active === 'boolean') t.active = b.active;
  if (b.password) { if (String(b.password).length < 6) throw err(400, 'Password minimal 6 karakter'); t.salt = crypto.randomBytes(8).toString('hex'); t.hash = hashPw(b.password, t.salt); }
  saveDb(); return pub(t);
});
R('DELETE', '/api/users/:id', ['admin'], ({ p, u }) => {
  if (p.id === u.id) throw err(400, 'Tidak bisa menghapus akun sendiri');
  db.users = db.users.filter(x => x.id !== p.id); saveDb(); return { ok: 1 };
});
R('GET', '/api/stats', ['admin'], () => ({ admins: db.users.filter(u => u.role === 'admin').length, teachers: db.users.filter(u => u.role === 'teacher').length,
  players: db.users.filter(u => u.role === 'player').length, quizzes: db.quizzes.length, games: db.results.length, live: games.size }));

// Kuis
function checkQuiz(b) {
  const title = clean(b.title, 80), timer = Math.min(120, Math.max(5, +b.timer || 20));
  if (!title) throw err(400, 'Judul wajib diisi');
  if (!Array.isArray(b.questions) || !b.questions.length || b.questions.length > 100) throw err(400, 'Kuis butuh 1-100 soal');
  const questions = b.questions.map((q, i) => {
    const o = (q.o || []).map(x => clean(x, 120)).filter(Boolean);
    if (!clean(q.q, 300) || o.length < 2 || o.length > 4) throw err(400, `Soal ${i + 1}: isi pertanyaan dan 2-4 pilihan`);
    if (!Number.isInteger(q.a) || q.a < 0 || q.a >= o.length) throw err(400, `Soal ${i + 1}: jawaban benar tidak valid`);
    return { q: clean(q.q, 300), o, a: q.a, e: clean(q.e, 200), timer: q.timer ? Math.min(120, Math.max(5, +q.timer)) : undefined };
  });
  return { title, timer, questions };
}
const ownQuiz = (u, id) => { const z = db.quizzes.find(x => x.id === id); if (!z) throw err(404, 'Kuis tidak ditemukan'); if (u.role !== 'admin' && z.ownerId !== u.id) throw err(403, 'Bukan kuis milikmu'); return z; };
R('GET', '/api/quizzes', ['teacher', 'admin'], ({ u }) => db.quizzes.filter(z => u.role === 'admin' || z.ownerId === u.id)
  .map(z => ({ ...z, owner: (db.users.find(x => x.id === z.ownerId) || {}).name })));
R('POST', '/api/quizzes', ['teacher', 'admin'], ({ u, b }) => { const z = { id: uid(), ownerId: u.id, created: Date.now(), ...checkQuiz(b) }; db.quizzes.push(z); saveDb(); return z; });
R('PUT', '/api/quizzes/:id', ['teacher', 'admin'], ({ u, p, b }) => { const z = ownQuiz(u, p.id); Object.assign(z, checkQuiz(b)); saveDb(); return z; });
R('DELETE', '/api/quizzes/:id', ['teacher', 'admin'], ({ u, p }) => { const z = ownQuiz(u, p.id); db.quizzes = db.quizzes.filter(x => x !== z); saveDb(); return { ok: 1 }; });

// Riwayat / laporan
R('GET', '/api/history', ['*'], ({ u }) => {
  if (u.role === 'player') return db.results.filter(r => r.players.some(p => p.userId === u.id)).map(r => ({ id: r.id, date: r.date, quizTitle: r.quizTitle, total: r.total,
    me: r.players.find(p => p.userId === u.id), rank: r.players.findIndex(p => p.userId === u.id) + 1, count: r.players.length })).reverse();
  return db.results.filter(r => u.role === 'admin' || r.hostId === u.id).slice().reverse();
});

// Game: guru
const hostGame = (u, pin) => { const g = games.get(pin); if (!g) throw err(404, 'Game tidak ditemukan / sudah berakhir'); if (g.hostId !== u.id && u.role !== 'admin') throw err(403, 'Bukan game-mu'); return g; };
R('POST', '/api/games', ['teacher', 'admin'], ({ u, b }) => {
  const z = ownQuiz(u, b.quizId); let pin; do { pin = String(100000 + crypto.randomInt(900000)); } while (games.has(pin));
  const g = { pin, hostId: u.id, quiz: JSON.parse(JSON.stringify(z)), state: 'lobby', idx: -1, players: new Map(), host: new Set(), clients: new Map() };
  games.set(pin, g); return { pin };
});
R('GET', '/api/games/:pin/events', ['teacher', 'admin'], ({ u, p, req, res }) => {
  const g = hostGame(u, p.pin); sseOpen(res); push(res, hView(g)); g.host.add(res);
  const ka = setInterval(() => res.write(': ping\n\n'), 20000);
  res.on('close', () => { clearInterval(ka); g.host.delete(res); }); return SSE;
});
R('POST', '/api/games/:pin/action', ['teacher', 'admin'], ({ u, p, b }) => {
  const g = hostGame(u, p.pin);
  if (b.action === 'start' && g.state === 'lobby') { if (!g.players.size) throw err(400, 'Belum ada pemain'); nextQuestion(g); }
  else if (b.action === 'reveal') reveal(g);
  else if (b.action === 'next' && g.state === 'reveal') nextQuestion(g);
  else if (b.action === 'end') finish(g);
  else throw err(400, 'Aksi tidak valid');
  return { ok: 1 };
});
R('POST', '/api/games/:pin/kick', ['teacher', 'admin'], ({ u, p, b }) => {
  const g = hostGame(u, p.pin); for (const [id, pl] of g.players) if (pl.nick === b.nick && g.state === 'lobby') { g.players.delete(id); const r = g.clients.get(id); if (r) r.end(); g.clients.delete(id); }
  broadcast(g); return { ok: 1 };
});

// Game: pemain (tamu boleh)
R('POST', '/api/join', null, ({ b, u }) => {
  const g = games.get(clean(b.pin, 6)); if (!g) throw err(404, 'PIN tidak ditemukan');
  if (g.state !== 'lobby') throw err(400, 'Permainan sudah dimulai');
  const nick = clean(b.nickname, 20) || (u && u.name); if (!nick) throw err(400, 'Isi nama panggilan');
  if ([...g.players.values()].some(x => x.nick.toLowerCase() === nick.toLowerCase())) throw err(409, 'Nama panggilan sudah dipakai');
  const pl = { id: uid(), nick, userId: u ? u.id : null, score: 0, streak: 0, correct: 0, cur: null };
  g.players.set(pl.id, pl); broadcast(g); return { pid: pl.id };
});
const findP = (pin, pid) => { const g = games.get(pin), p = g && g.players.get(pid); if (!p) throw err(404, 'Sesi tidak ditemukan'); return [g, p]; };
R('GET', '/api/play/:pin/events', null, ({ p, q, req, res }) => {
  const [g, pl] = findP(p.pin, q.pid); sseOpen(res); push(res, pView(g, pl)); g.clients.set(pl.id, res);
  const ka = setInterval(() => res.write(': ping\n\n'), 20000);
  res.on('close', () => { clearInterval(ka); if (g.clients.get(pl.id) === res) g.clients.delete(pl.id); }); return SSE;
});
R('POST', '/api/play/:pin/answer', null, ({ p, b }) => {
  const [g, pl] = findP(p.pin, b.pid), q = g.quiz.questions[g.idx];
  if (g.state !== 'question' || pl.cur) throw err(400, 'Tidak bisa menjawab sekarang');
  const ch = Number.isInteger(b.choice) && b.choice >= 0 && b.choice < q.o.length ? b.choice : -1;
  const T = qTimer(g, q), el = (Date.now() - g.qStart) / 1000, ok = ch === q.a; let gained = 0;
  if (ok) { pl.streak++; pl.correct++; gained = Math.round(600 + 400 * Math.max(0, 1 - el / T)) + Math.min(pl.streak - 1, 4) * 50; pl.score += gained; } else pl.streak = 0;
  pl.cur = { choice: ch, ok, gained };
  if ([...g.players.values()].every(x => x.cur)) reveal(g); else broadcast(g);
  return { ok: 1 };
});

function sseOpen(res) { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write('retry: 2000\n\n'); }

// ---------- Server HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), q = Object.fromEntries(url.searchParams);
  if (!url.pathname.startsWith('/api/')) {
    let f = path.join(PUB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(res);
  }
  let raw = ''; req.on('data', c => { raw += c; if (raw.length > 1e6) req.destroy(); });
  req.on('end', () => {
    const out = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    try {
      const route = routes.map(r => r.m === req.method && { r, m: url.pathname.match(r.re) }).find(x => x && x.m);
      if (!route) throw err(404, 'Endpoint tidak ada');
      const token = (req.headers.authorization || '').replace('Bearer ', '') || q.token, uidv = sessions.get(token);
      const u = db.users.find(x => x.id === uidv && x.active);
      const roles = route.r.roles;
      if (roles && !u) throw err(401, 'Silakan masuk dulu');
      if (roles && !roles.includes('*') && !roles.includes(u.role)) throw err(403, 'Peran tidak diizinkan');
      let b = {}; try { b = raw ? JSON.parse(raw) : {}; } catch (e) { throw err(400, 'JSON tidak valid'); }
      const r = route.r.fn({ req, res, u, token, q, b, p: route.m.groups || {} });
      if (r !== SSE) out(200, r);
    } catch (e) { if (!res.headersSent) out(e.code || 500, { error: e.code ? e.message : 'Kesalahan server' }); if (!e.code) console.error(e); }
  });
}).listen(PORT, () => console.log(`KuisKilat berjalan di http://localhost:${PORT}`));
