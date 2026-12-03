const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE = { admin: 'Admin', teacher: 'Guru', player: 'Pemain' };
const S = { token: localStorage.getItem('kk_token'), user: null, es: null, tick: null, tab: 'quizzes', quizzes: [] };
const fmt = t => new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

async function api(p, m = 'GET', b) {
  const r = await fetch('/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Terjadi kesalahan');
  return j;
}
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
function stopLive() { if (S.es) { S.es.close(); S.es = null; } clearInterval(S.tick); }

function topbar() {
  $('#top').innerHTML = `<div class="logo" id="lg" tabindex="0"><i></i>KuisKilat</div>` + (S.user
    ? `<div class="row"><span>${esc(S.user.name)} <span class="badge">${ROLE[S.user.role]}</span></span><button class="btn alt sm" id="out">Keluar</button></div>` : '');
  $('#lg').onclick = () => { if (!S.es) home(); };
  if (S.user) $('#out').onclick = guard(async () => { try { await api('/logout', 'POST'); } catch (e) {} localStorage.removeItem('kk_token'); S.token = S.user = null; sessionStorage.clear(); home(); });
}

async function boot() {
  if (S.token) { try { S.user = await api('/me'); } catch (e) { S.token = null; localStorage.removeItem('kk_token'); } }
  const pid = sessionStorage.getItem('kk_pid'), pin = sessionStorage.getItem('kk_pin');
  if (pid && pin) return playLive(pin, pid);
  home();
}
function home() {
  stopLive(); topbar();
  if (!S.user) authView(); else if (S.user.role === 'player') playerHome(); else staffHome();
}

// ---------- Gabung / Auth ----------
const joinCard = () => `<div class="card"><h2>Gabung permainan</h2><label for="pin">PIN dari guru</label><input id="pin" inputmode="numeric" maxlength="6" placeholder="6 angka">
  <label for="nick">Nama panggilan</label><input id="nick" maxlength="20" value="${esc(S.user ? S.user.name : '')}"><div style="margin-top:14px"><button class="btn gold" id="join">Gabung</button></div></div>`;
function bindJoin() {
  $('#join').onclick = guard(async () => {
    const pin = $('#pin').value.trim(), r = await api('/join', 'POST', { pin, nickname: $('#nick').value });
    sessionStorage.setItem('kk_pid', r.pid); sessionStorage.setItem('kk_pin', pin); playLive(pin, r.pid);
  });
}
function authView() {
  app.innerHTML = `<h1>Kuis live untuk kelas Informatika.</h1><p class="m">Pemain cukup PIN. Guru dan admin masuk dengan akun.</p>
  <div class="grid2">${joinCard()}
  <div class="card"><div class="tabs"><button class="on" id="t1">Masuk</button><button id="t2">Daftar pemain</button></div>
    <div id="f1"><label for="lu">Username</label><input id="lu" autocomplete="username"><label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password">
      <div style="margin-top:14px"><button class="btn" id="li">Masuk</button></div></div>
    <div id="f2" hidden><label for="rn">Nama lengkap</label><input id="rn"><label for="ru">Username</label><input id="ru"><label for="rp">Password (min. 6)</label><input id="rp" type="password">
      <div style="margin-top:14px"><button class="btn" id="rg">Daftar</button></div></div></div></div>
  <div class="note"><strong>Pernyataan pemanfaatan AI:</strong> aplikasi ini dibuat dengan bantuan AI. Selama kuis, pemain menjawab sendiri tanpa bantuan AI (LEVEL AIAS 1).</div>`;
  bindJoin();
  $('#t1').onclick = () => { $('#f1').hidden = false; $('#f2').hidden = true; $('#t1').className = 'on'; $('#t2').className = ''; };
  $('#t2').onclick = () => { $('#f2').hidden = false; $('#f1').hidden = true; $('#t2').className = 'on'; $('#t1').className = ''; };
  $('#li').onclick = guard(async () => {
    const r = await api('/login', 'POST', { username: $('#lu').value, password: $('#lp').value });
    S.token = r.token; S.user = r.user; localStorage.setItem('kk_token', r.token); home();
  });
  $('#rg').onclick = guard(async () => {
    const b = { name: $('#rn').value, username: $('#ru').value, password: $('#rp').value }; await api('/register', 'POST', b);
    const r = await api('/login', 'POST', b); S.token = r.token; S.user = r.user; localStorage.setItem('kk_token', r.token); home();
  });
}

// ---------- Pemain: beranda & riwayat ----------
async function playerHome() {
  app.innerHTML = `<h1>Halo, ${esc(S.user.name)}</h1><p class="m">Masukkan PIN untuk bergabung.</p>${joinCard()}<div class="card"><h2>Riwayat permainanmu</h2><div id="hist" class="m">Memuat…</div></div>`;
  bindJoin();
  const h = await api('/history').catch(() => []);
  $('#hist').innerHTML = h.length ? `<div class="tw"><table><tr><th>Tanggal</th><th>Kuis</th><th>Skor</th><th>Benar</th><th>Peringkat</th></tr>${h.map(r =>
    `<tr><td>${fmt(r.date)}</td><td>${esc(r.quizTitle)}</td><td>${r.me.score}</td><td>${r.me.correct}/${r.total}</td><td>${r.rank}/${r.count}</td></tr>`).join('')}</table></div>` : 'Belum ada riwayat.';
}

// ---------- Guru & Admin ----------
function staffHome() {
  const tabs = [['quizzes', 'Kuis'], ['reports', 'Laporan']]; if (S.user.role === 'admin') tabs.push(['users', 'Pengguna']);
  app.innerHTML = `<div class="tabs">${tabs.map(t => `<button data-t="${t[0]}" class="${S.tab === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div id="pane"></div>`;
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.tab = b.dataset.t; staffHome(); });
  ({ quizzes: quizzesTab, reports: reportsTab, users: usersTab }[S.tab] || quizzesTab)().catch(e => toast(e.message));
}
async function quizzesTab() {
  S.quizzes = await api('/quizzes');
  $('#pane').innerHTML = `<div class="card"><div class="row sp"><h2>Kuis saya</h2><button class="btn gold sm" id="nw">+ Kuis baru</button></div>
    ${S.quizzes.length ? S.quizzes.map(z => `<div class="item"><div><strong>${esc(z.title)}</strong><br><span class="m">${z.questions.length} soal · ${z.timer} dtk${S.user.role === 'admin' ? ' · oleh ' + esc(z.owner || '-') : ''}</span></div>
      <div class="row"><button class="btn gold sm" data-h="${z.id}">Mulai game</button><button class="btn alt sm" data-e="${z.id}">Ubah</button><button class="btn red sm" data-d="${z.id}">Hapus</button></div></div>`).join('') : '<p class="m">Belum ada kuis. Buat kuis pertamamu.</p>'}</div>`;
  $('#nw').onclick = () => editor(null);
  app.querySelectorAll('[data-e]').forEach(b => b.onclick = () => editor(b.dataset.e));
  app.querySelectorAll('[data-d]').forEach(b => b.onclick = guard(async () => { if (confirm('Hapus kuis ini?')) { await api('/quizzes/' + b.dataset.d, 'DELETE'); quizzesTab(); } }));
  app.querySelectorAll('[data-h]').forEach(b => b.onclick = guard(async () => { const r = await api('/games', 'POST', { quizId: b.dataset.h }); hostLive(r.pin); }));
}
async function reportsTab() {
  const h = await api('/history');
  $('#pane').innerHTML = `<div class="card"><h2>Laporan permainan</h2>${h.length ? h.map(r => `<details class="item" style="display:block"><summary><strong>${esc(r.quizTitle)}</strong> · ${fmt(r.date)} · ${r.players.length} pemain</summary>
    <div class="tw"><table><tr><th>#</th><th>Nama</th><th>Skor</th><th>Benar</th></tr>${r.players.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.nick)}${p.userId ? '' : ' <span class="m">(tamu)</span>'}</td><td>${p.score}</td><td>${p.correct}/${r.total}</td></tr>`).join('')}</table></div></details>`).join('') : '<p class="m">Belum ada game selesai.</p>'}</div>`;
}
async function usersTab() {
  const [st, us] = await Promise.all([api('/stats'), api('/users')]);
  $('#pane').innerHTML = `<div class="stats">${[['Admin', st.admins], ['Guru', st.teachers], ['Pemain', st.players], ['Kuis', st.quizzes], ['Game selesai', st.games], ['Game live', st.live]].map(x => `<div class="stat"><b>${x[1]}</b>${x[0]}</div>`).join('')}</div>
  <div class="card"><h2>Tambah pengguna</h2><div class="row"><input id="nu" placeholder="Username" style="flex:1;min-width:120px"><input id="nn" placeholder="Nama" style="flex:1;min-width:120px"><input id="np" type="password" placeholder="Password" style="flex:1;min-width:120px">
    <select id="nr" style="width:auto"><option value="teacher">Guru</option><option value="player">Pemain</option><option value="admin">Admin</option></select><button class="btn" id="na">Tambah</button></div></div>
  <div class="card tw"><h2>Daftar pengguna</h2><table><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Status</th><th></th></tr>${us.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td>
    <td><select data-r="${u.id}" ${u.id === S.user.id ? 'disabled' : ''} style="width:auto">${['admin', 'teacher', 'player'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select></td>
    <td>${u.active ? 'Aktif' : 'Nonaktif'}</td><td class="row"><button class="btn alt sm" data-pw="${u.id}">Reset PW</button>${u.id === S.user.id ? '' : `<button class="btn alt sm" data-a="${u.id}" data-v="${u.active}">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button><button class="btn red sm" data-x="${u.id}">Hapus</button>`}</td></tr>`).join('')}</table></div>`;
  $('#na').onclick = guard(async () => { await api('/users', 'POST', { username: $('#nu').value, name: $('#nn').value, password: $('#np').value, role: $('#nr').value }); toast('Pengguna ditambahkan'); usersTab(); });
  app.querySelectorAll('[data-r]').forEach(s => s.onchange = guard(async () => { await api('/users/' + s.dataset.r, 'PATCH', { role: s.value }); toast('Peran diubah'); }));
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = guard(async () => { await api('/users/' + b.dataset.a, 'PATCH', { active: b.dataset.v !== 'true' }); usersTab(); }));
  app.querySelectorAll('[data-pw]').forEach(b => b.onclick = guard(async () => { const p = prompt('Password baru (min. 6 karakter):'); if (p) { await api('/users/' + b.dataset.pw, 'PATCH', { password: p }); toast('Password diubah'); } }));
  app.querySelectorAll('[data-x]').forEach(b => b.onclick = guard(async () => { if (confirm('Hapus pengguna ini?')) { await api('/users/' + b.dataset.x, 'DELETE'); usersTab(); } }));
}

// ---------- Editor kuis ----------
function editor(id) {
  const z = id ? JSON.parse(JSON.stringify(S.quizzes.find(x => x.id === id))) : { title: '', timer: 20, questions: [{ q: '', o: ['', '', '', ''], a: 0, e: '' }] };
  const sync = () => { z.title = $('#t').value; z.timer = +$('#tm').value; };
  const draw = () => {
    app.innerHTML = `<h1>${id ? 'Ubah kuis' : 'Kuis baru'}</h1><div class="card"><label for="t">Judul</label><input id="t" value="${esc(z.title)}">
      <label for="tm">Waktu per soal</label><select id="tm">${[10, 15, 20, 30, 45, 60, 90].map(s => `<option ${s === z.timer ? 'selected' : ''} value="${s}">${s} detik</option>`).join('')}</select></div>
      ${z.questions.map((q, n) => { while (q.o.length < 4) q.o.push(''); return `<div class="q-edit"><div class="row sp"><strong>Soal ${n + 1}</strong><button class="btn red sm" data-x="${n}">Hapus</button></div>
        <label>Pertanyaan</label><textarea rows="2" data-f="q" data-n="${n}">${esc(q.q)}</textarea>
        ${q.o.map((t, k) => `<div class="oi"><input type="radio" name="r${n}" data-r="${n}" data-k="${k}" ${q.a === k ? 'checked' : ''} aria-label="Jawaban benar ${'ABCD'[k]}"><input data-f="o" data-n="${n}" data-k="${k}" value="${esc(t)}" placeholder="Pilihan ${'ABCD'[k]}${k > 1 ? ' (opsional)' : ''}"></div>`).join('')}
        <label>Penjelasan (opsional)</label><input data-f="e" data-n="${n}" value="${esc(q.e || '')}"></div>`; }).join('')}
      <div class="row"><button class="btn alt" id="ad">+ Soal</button><button class="btn gold" id="sv">Simpan</button><button class="btn alt" id="cn">Batal</button></div><p class="m">Pilih tombol bulat pada jawaban yang benar. Pilihan C dan D boleh kosong.</p>`;
    app.querySelectorAll('[data-f]').forEach(el => el.oninput = () => { const q = z.questions[+el.dataset.n]; el.dataset.f === 'o' ? q.o[+el.dataset.k] = el.value : q[el.dataset.f] = el.value; });
    app.querySelectorAll('[data-r]').forEach(el => el.onchange = () => z.questions[+el.dataset.r].a = +el.dataset.k);
    app.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { sync(); if (z.questions.length > 1) { z.questions.splice(+b.dataset.x, 1); draw(); } });
    $('#ad').onclick = () => { sync(); z.questions.push({ q: '', o: ['', '', '', ''], a: 0, e: '' }); draw(); };
    $('#cn').onclick = home;
    $('#sv').onclick = guard(async () => {
      sync(); const body = { ...z, questions: z.questions.map(q => { const o = q.o.map(x => x.trim()); const right = o[q.a];
        const kept = o.filter(Boolean); return { ...q, o: kept, a: Math.max(0, kept.indexOf(right)) }; }) };
      await api(id ? '/quizzes/' + id : '/quizzes', id ? 'PUT' : 'POST', body); toast('Kuis tersimpan'); home();
    });
  };
  draw();
}

// ---------- Live: util ----------
function startTick(v) {
  clearInterval(S.tick); if (v.state !== 'question') return;
  const end = Date.now() + v.left, T = v.timer * 1000;
  const upd = () => { const l = Math.max(0, end - Date.now()); const a = $('#tl'), b = $('#bf'); if (a) a.textContent = Math.ceil(l / 1000); if (b) b.style.width = (l / T * 100) + '%'; };
  upd(); S.tick = setInterval(upd, 100);
}
const board = b => `<div class="lb">${b.map((p, i) => `<div><span>${i + 1}. ${esc(p.nick)}</span><span>${p.score}</span></div>`).join('')}</div>`;
const hud = v => `<div class="hud"><span>Soal ${v.idx + 1}/${v.total}</span><span id="tl">${v.state === 'question' ? Math.ceil(v.left / 1000) : ''}</span></div><div class="bar"><div id="bf"></div></div>`;

// ---------- Live: guru ----------
function hostLive(pin) {
  stopLive(); topbar();
  const act = a => guard(() => api(`/games/${pin}/action`, 'POST', { action: a }))();
  const es = S.es = new EventSource(`/api/games/${pin}/events?token=${S.token}`);
  es.onerror = () => { if (es.readyState === 2) { toast('Game berakhir'); home(); } };
  es.onmessage = e => {
    const v = JSON.parse(e.data); startTick(v);
    if (v.state === 'lobby') {
      app.innerHTML = `<div class="card center"><p class="m">Buka <strong>${esc(location.host)}</strong> lalu masukkan PIN</p><div class="pin">${v.pin}</div><h2 style="margin-top:12px">${esc(v.title)}</h2>
        <div class="chips">${v.players.length ? v.players.map(n => `<span class="chip" data-k="${esc(n)}" title="Klik untuk mengeluarkan">${esc(n)}</span>`).join('') : '<span class="m">Menunggu pemain…</span>'}</div>
        <div class="row" style="justify-content:center"><button class="btn gold" id="go" ${v.count ? '' : 'disabled'}>Mulai (${v.count} pemain)</button><button class="btn alt" id="xx">Batalkan</button></div></div>`;
      $('#go').onclick = () => act('start'); $('#xx').onclick = () => { stopLive(); act('end'); home(); };
      app.querySelectorAll('[data-k]').forEach(c => c.onclick = guard(() => api(`/games/${pin}/kick`, 'POST', { nick: c.dataset.k })));
    } else if (v.state === 'question' || v.state === 'reveal') {
      const rv = v.state === 'reveal', last = v.idx + 1 === v.total;
      app.innerHTML = `${hud(v)}<div class="q">${esc(v.q.text)}</div><div class="opts">${v.q.o.map((t, k) => `<div class="opt ${rv ? (k === v.correct ? 'right' : 'dim') : ''}"><b>${'ABCD'[k]}</b>${esc(t)}${rv ? `<em>${v.dist[k]}</em>` : ''}</div>`).join('')}</div>
        <div class="row sp" style="margin-top:16px"><span class="m">${rv ? esc(v.expl) : `Terjawab ${v.answered}/${v.count}`}</span>
        <button class="btn gold" id="nx">${rv ? (last ? 'Lihat hasil akhir' : 'Soal berikutnya') : 'Tampilkan jawaban'}</button></div>${rv ? `<div class="card" style="margin-top:16px"><h2>Papan skor</h2>${board(v.board)}</div>` : ''}`;
      $('#nx').onclick = () => act(rv ? 'next' : 'reveal');
    } else {
      app.innerHTML = `<div class="card"><h1 class="center">Hasil akhir</h1>${board(v.board)}<div class="row" style="justify-content:center;margin-top:16px"><button class="btn" id="bk">Selesai</button></div><p class="m center">Laporan lengkap ada di tab Laporan.</p></div>`;
      $('#bk').onclick = () => { S.tab = 'reports'; home(); };
    }
  };
}

// ---------- Live: pemain ----------
function playLive(pin, pid) {
  stopLive(); topbar();
  const es = S.es = new EventSource(`/api/play/${pin}/events?pid=${pid}`);
  es.onerror = () => { if (es.readyState === 2) { sessionStorage.clear(); toast('Sesi berakhir'); home(); } };
  es.onmessage = e => {
    const v = JSON.parse(e.data); startTick(v);
    if (v.state === 'lobby') app.innerHTML = `<div class="card center"><h1>Kamu sudah masuk!</h1><p class="m">Nama: <strong>${esc(v.nick)}</strong> · ${v.count} pemain di ruang tunggu</p><p>Menunggu guru memulai permainan…</p></div>`;
    else if (v.state === 'question') {
      app.innerHTML = v.answered ? `${hud(v)}<div class="card center"><h1>Jawaban terkirim</h1><p class="m">Menunggu pemain lain…</p></div>`
        : `${hud(v)}<div class="q">${esc(v.q.text)}</div><div class="opts">${v.q.o.map((t, k) => `<button class="opt" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(t)}</button>`).join('')}</div>`;
      app.querySelectorAll('[data-k]').forEach(b => b.onclick = guard(async () => { app.querySelectorAll('[data-k]').forEach(x => x.disabled = true); await api(`/play/${pin}/answer`, 'POST', { pid, choice: +b.dataset.k }); }));
    } else if (v.state === 'reveal') {
      const l = v.last; app.innerHTML = `${hud(v)}<div class="fb ${l.ok ? 'ok' : 'no'}">${l.ok ? 'Benar! +' + l.gained + ' poin' : (l.choice < 0 ? 'Waktu habis' : 'Belum tepat')}${v.streak > 1 ? ` · beruntun ×${v.streak}` : ''}<small>${esc(v.expl)}</small></div>
        <div class="card center"><p class="m">Peringkat sementara</p><div class="big">#${v.rank}</div><p class="m">Skor ${v.score}</p></div>`;
    } else {
      app.innerHTML = `<div class="card center"><p class="m">${esc(v.nick)}, kamu finis di peringkat</p><div class="big">#${v.rank}</div><p>Skor akhir <strong>${v.score}</strong></p></div><div class="card"><h2>Papan skor</h2>${board(v.board)}</div>
        <div class="center"><button class="btn" id="bk">Selesai</button></div>`;
      $('#bk').onclick = () => { sessionStorage.clear(); home(); };
    }
  };
}
boot();
