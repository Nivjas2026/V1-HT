/* Habit Quest - a tiny game-style habit tracker. No build step, data lives in localStorage. */
(() => {
  'use strict';

  const KEY = 'habitquest.v1';
  const MILES = [7, 30, 100];
  const MILE_BONUS = { 7: 50, 30: 200, 100: 500 };
  const COLORS = ['#ffb938', '#ff6f9c', '#7fd18b', '#7ec8ff', '#b99cff', '#ff9a6b'];
  const EMOJIS = ['⭐', '💧', '📚', '🏃', '🧘', '🥗', '😴', '🎸', '✍️', '🚫'];

  /* ---------- tiny helpers ---------- */
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
  const todayStr = () => dstr(new Date());
  const weekStart = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dstr(d); };
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const uid = () => Math.random().toString(36).slice(2, 9);

  function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return e;
  }
  const bar = (frac) => el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%` }));

  /* ---------- state ---------- */
  const defaults = () => ({
    v: 1, theme: 'light', shield: true,
    habits: [
      { id: 'wake', name: 'Wake early', emoji: '🌅', color: '#ffb938', strict: false, target: '06:00', status: 'active' },
      { id: 'sugar', name: 'No sugar day', emoji: '🍬', color: '#ff6f9c', strict: true, target: '', status: 'active' },
    ],
    logs: {},
  });
  function load() {
    try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && Array.isArray(r.habits)) return r; } catch (e) { /* ignore */ }
    return defaults();
  }
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };

  const active = () => S.habits.filter((h) => h.status === 'active');
  const logOf = (h, d) => (S.logs[h.id] || {})[d];

  function setLog(h, d, patch) {
    const L = (S.logs[h.id] = S.logs[h.id] || {});
    const n = { ...(L[d] || {}), ...patch };
    if (!n.done && !n.slipped && !n.note && !n.time) delete L[d]; else L[d] = n;
  }

  /* ---------- streaks, XP, badges ---------- */
  function streaks(h) {
    const t = todayStr();
    const keys = Object.keys(S.logs[h.id] || {}).sort();
    let cur = 0, best = 0, done = 0;
    const used = new Set(), shielded = new Set();
    for (let d = keys[0] || t; d <= t; d = addDays(d, 1)) {
      const l = logOf(h, d);
      if (l && l.done) { cur++; done++; best = Math.max(best, cur); }
      else if (l && l.slipped) cur = 0;
      else if (d === t) { /* today still open */ }
      else {
        const wk = weekStart(d);
        if (S.shield && cur > 0 && !used.has(wk)) { used.add(wk); shielded.add(d); } else cur = 0;
      }
    }
    return { cur, best, done, shielded };
  }

  function stats() {
    let xp = 0, bestAll = 0, doneAll = 0;
    const per = {};
    for (const h of S.habits) {
      const s = (per[h.id] = streaks(h));
      xp += s.done * 10;
      for (const m of MILES) if (s.best >= m) xp += MILE_BONUS[m];
      bestAll = Math.max(bestAll, s.best);
      doneAll += s.done;
    }
    const level = Math.floor(Math.sqrt(xp / 25)) + 1;
    return { xp, level, lo: 25 * (level - 1) ** 2, hi: 25 * level ** 2, bestAll, doneAll, per };
  }

  const BADGES = [
    { id: 'first', emoji: '👣', name: 'First Step', ok: (s) => s.doneAll >= 1 },
    { id: 'roll', emoji: '🔥', name: 'On a Roll', ok: (s) => s.bestAll >= 3 },
    { id: 'week', emoji: '⭐', name: 'One Week', ok: (s) => s.bestAll >= 7 },
    { id: 'month', emoji: '🏔️', name: 'Month Master', ok: (s) => s.bestAll >= 30 },
    { id: 'hundred', emoji: '👑', name: 'Centurion', ok: (s) => s.bestAll >= 100 },
    { id: 'bird', emoji: '🐦', name: 'Early Bird', ok: (s) => ((s.per.wake || {}).done || 0) >= 7 },
    { id: 'sweet', emoji: '🍃', name: 'Sugar-Free 7', ok: (s) => ((s.per.sugar || {}).best || 0) >= 7 },
    { id: 'lv5', emoji: '🎖️', name: 'Level 5', ok: (s) => s.level >= 5 },
  ];

  /* ---------- UI state ---------- */
  const phone = $('#phone'), scene = $('#scene'), sheet = $('#sheet'), nav = $('#nav'), modal = $('#modal');
  let tab = 'today', selH = null, selD = null, popId = null;

  function toast(msg) {
    const t = el('div', { class: 'toast' }, msg);
    phone.append(t);
    setTimeout(() => t.remove(), 2800);
  }

  /* ---------- actions ---------- */
  function afterChange(before, h) {
    save();
    const after = stats();
    if (after.level > before.level) toast(`Level up! You reached level ${after.level} 🎉`);
    else {
      const got = BADGES.find((b) => b.ok(after) && !b.ok(before));
      if (got) toast(`New badge: ${got.emoji} ${got.name}`);
    }
    render();
  }

  function toggle(h, d) {
    const before = stats();
    const l = logOf(h, d) || {};
    if (l.done) setLog(h, d, { done: false, time: '' });
    else {
      setLog(h, d, { done: true, slipped: false, time: h.target && d === todayStr() ? nowHM() : '' });
      popId = h.id;
    }
    afterChange(before, h);
  }

  function slip(h, d) {
    const before = stats();
    const l = logOf(h, d) || {};
    if (l.slipped) setLog(h, d, { slipped: false });
    else setLog(h, d, { slipped: true, done: false, time: '' });
    afterChange(before, h);
  }

  function setStatus(h, status) { h.status = status; save(); render(); }

  /* ---------- scene (header) ---------- */
  function updateSky() {
    const hr = new Date().getHours();
    let time = hr < 5 ? 'night' : hr < 8 ? 'dawn' : hr < 17 ? 'day' : hr < 20 ? 'dusk' : 'night';
    if (S.theme === 'dark') time = 'night';
    phone.dataset.time = time;
    phone.dataset.theme = S.theme;
  }

  function renderScene() {
    const st = stats();
    const d = new Date();
    const h = d.getHours() + d.getMinutes() / 60;
    let left, top;
    if (phone.dataset.time === 'night') { left = 76; top = 22; }
    else { const p = Math.min(1, Math.max(0, (h - 5) / 15)); left = 8 + p * 72; top = 100 - Math.sin(p * Math.PI) * 78; }
    const hills = `<svg viewBox="0 0 420 90" preserveAspectRatio="none" aria-hidden="true">
      <path style="fill:var(--h1)" d="M0 40 Q70 0 150 34 T300 30 T420 22 V90 H0Z"/>
      <path style="fill:var(--h2)" d="M0 58 Q90 22 190 54 T420 46 V90 H0Z"/>
      <path style="fill:var(--h3)" d="M0 76 Q110 48 230 72 T420 66 V90 H0Z"/></svg>`;
    scene.replaceChildren(
      el('div', { class: 'sun', style: `left:${left}%;top:${top}px` }),
      el('div', { class: 'hills', html: hills }),
      el('div', { class: 'scene-top' },
        el('div', { class: 'mono light' }, d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })),
        el('h1', {}, 'Habit', el('br'), 'Quest')),
      el('div', { class: 'lvl' }, `Lv ${st.level}`, bar((st.xp - st.lo) / (st.hi - st.lo)))
    );
  }

  function renderNav() {
    const items = [['today', '☀️', 'Today'], ['trail', '🗺️', 'Trail'], ['diary', '📖', 'Diary'], ['me', '🦊', 'Me']];
    nav.replaceChildren(...items.map(([id, ic, label]) =>
      el('button', { class: 'nb' + (tab === id ? ' on' : ''), onclick: () => { tab = id; render(); sheet.scrollTop = 0; }, 'aria-label': label },
        el('span', { class: 'bub' }, ic), el('span', { class: 'mono' }, label))));
  }

  /* ---------- Today ---------- */
  function timeRow(h, d, l) {
    const onTime = l.time && h.target && l.time <= h.target;
    return el('div', { class: 'timerow' },
      el('span', { class: 'mono' }, 'At'),
      el('input', { type: 'time', value: l.time || '', onchange: (e) => { setLog(h, d, { time: e.target.value }); save(); render(); } }),
      onTime ? el('span', { class: 'mono' }, 'on time ✨') : el('span', { class: 'mono' }, `goal ${h.target}`));
  }

  function habitCard(h, t, s) {
    const l = logOf(h, t) || {};
    return el('div', { class: 'card habit' + (l.done ? ' done' : '') + (l.slipped ? ' slipped' : ''), 'data-id': h.id, style: `--c:${h.color}` },
      el('div', { class: 'ico' }, h.emoji),
      el('div', { class: 'info' },
        el('div', { class: 'name' }, h.name),
        el('div', { class: 'mono' }, `🔥 ${s.cur} day streak · best ${s.best}`),
        l.done && h.target ? timeRow(h, t, l) : null,
        l.slipped ? el('div', { class: 'mono warn' }, 'Slipped today, streak reset') : null),
      el('div', { class: 'acts' },
        l.slipped ? null : el('button', { class: 'btn' + (l.done ? ' ok' : ''), onclick: () => toggle(h, t) }, l.done ? 'Done ✓' : 'Check in'),
        h.strict && !l.done && !l.slipped ? el('button', { class: 'link', onclick: () => slip(h, t) }, 'I slipped') : null,
        l.slipped ? el('button', { class: 'btn ghost', onclick: () => slip(h, t) }, 'Undo') : null));
  }

  function vToday() {
    const t = todayStr(), act = active(), st = stats();
    const done = act.filter((h) => (logOf(h, t) || {}).done).length;
    const root = el('div');
    root.append(
      el('div', { class: 'row between' },
        el('div', {}, el('div', { class: 'mono' }, "Today's quests"), el('h2', {}, `${done} of ${act.length} done`)),
        el('button', { class: 'round', onclick: openAdd, 'aria-label': 'Add habit' }, '+')),
      bar(act.length ? done / act.length : 0));
    if (!act.length) root.append(el('p', { class: 'empty' }, 'No active habits. Tap + to add one.'));
    act.forEach((h) => root.append(habitCard(h, t, st.per[h.id])));
    if (act.length && done === act.length) root.append(el('p', { class: 'empty' }, 'All quests cleared! See you tomorrow 🌙'));
    return root;
  }

  function sparkle(id) {
    const c = document.querySelector(`.habit[data-id="${id}"]`);
    if (!c) return;
    c.classList.add('pop');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.append(el('span', { class: 'spark', style: `--dx:${Math.cos(a) * 46}px;--dy:${Math.sin(a) * 36}px` }, i % 2 ? '✨' : '⭐'));
    }
    c.append(el('span', { class: 'xp' }, '+10 XP'));
    setTimeout(() => c.querySelectorAll('.spark,.xp').forEach((n) => n.remove()), 1000);
  }

  /* ---------- Trail ---------- */
  function pickHabit(list) {
    if (!list.length) return null;
    if (!list.find((h) => h.id === selH)) selH = list[0].id;
    return list.find((h) => h.id === selH);
  }

  function chips(list) {
    return el('div', { class: 'chips' }, list.map((h) =>
      el('button', { class: 'chip' + (h.id === selH ? ' on' : ''), style: `--c:${h.color}`, onclick: () => { selH = h.id; render(); } }, `${h.emoji} ${h.name}`)));
  }

  function vTrail() {
    const act = active();
    const root = el('div');
    const h = pickHabit(act);
    if (!h) return el('p', { class: 'empty' }, 'Add a habit to start your trail.');
    const s = streaks(h);
    const target = MILES.find((m) => s.cur < m) || 100;
    const n = target <= 30 ? target : 20;
    const prog = (Math.min(s.cur, target) / target) * n;
    const P = (t) => [170 + Math.sin(t * Math.PI * 3) * 105, 405 - t * 370];
    let d = '';
    for (let i = 0; i <= 120; i++) { const [x, y] = P(i / 120); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
    let nodes = '';
    for (let i = 0; i <= n; i++) {
      const [x, y] = P(i / n);
      nodes += `<circle cx="${x}" cy="${y}" r="${i === n ? 0 : 6}" fill="${i <= prog ? h.color : '#fff'}" stroke="#8a5a34" stroke-width="3"/>`;
    }
    const [fx, fy] = P(1), [cx, cy] = P(prog / n), [sx, sy] = P(0);
    const deco = [[28, 70, '🌲'], [305, 120, '🌳'], [36, 230, '🌼'], [296, 300, '🌵'], [30, 370, '🍄'], [300, 40, '⛰️'], [150, 215, '🪨']]
      .map(([x, y, e]) => `<text x="${x}" y="${y}" font-size="26">${e}</text>`).join('');
    const svg = `<svg viewBox="0 0 340 440" role="img" aria-label="Trail progress">
      ${deco}
      <path d="${d}" fill="none" stroke="#8a5a34" stroke-width="24" stroke-linecap="round" stroke-linejoin="round" opacity=".35"/>
      <path d="${d}" fill="none" stroke="#fff6dc" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#8a5a34" stroke-width="2" stroke-dasharray="2 9" stroke-linecap="round"/>
      ${nodes}
      <text x="${sx - 16}" y="${sy + 28}" font-size="11" font-family="IBM Plex Mono" fill="#5e3a1f">START</text>
      <text x="${fx - 14}" y="${fy - 8}" font-size="30">🚩</text>
      <text x="${fx + 14}" y="${fy + 6}" font-size="12" font-family="IBM Plex Mono" fill="#5e3a1f">DAY ${target}</text>
      <g class="bob"><text x="${cx - 15}" y="${cy - 4}" font-size="30">🦊</text></g></svg>`;
    root.append(
      el('div', { class: 'row between' }, el('div', {}, el('div', { class: 'mono' }, 'Your trail'), el('h2', {}, h.name))),
      chips(act),
      el('div', { class: 'card trail', html: svg }),
      el('p', { class: 'mono', style: 'text-align:center;margin:12px 0 0' },
        s.cur >= 100 ? 'You reached the final flag. Legend!' : `${target - s.cur} more day${target - s.cur === 1 ? '' : 's'} to the ${target}-day flag`),
      el('div', { class: 'miles' }, MILES.map((m) =>
        el('div', { class: 'mile ' + (s.best >= m ? 'got' : 'locked') }, s.best >= m ? '🚩 ' : '🔒 ', `${m} days`))));
    return root;
  }

  /* ---------- Diary ---------- */
  function vDiary() {
    const list = S.habits.filter((h) => h.status !== 'archived');
    const h = pickHabit(list);
    if (!h) return el('p', { class: 'empty' }, 'Add a habit to start your diary.');
    const t = todayStr();
    if (!selD) selD = t;
    const s = streaks(h);
    const keys = Object.keys(S.logs[h.id] || {}).sort();
    const first = keys[0] || t;
    const span = Math.min(30, Math.round((parse(t) - parse(first)) / 864e5) + 1);
    let doneRecent = 0;
    for (let i = 0; i < span; i++) if ((logOf(h, addDays(t, -i)) || {}).done) doneRecent++;
    const pct = Math.round((doneRecent / span) * 100);

    const end = addDays(weekStart(t), 6), W = 17, start = addDays(end, -(W * 7 - 1));
    const grid = el('div', { class: 'heat' });
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const l = logOf(h, d);
      const cls = ['cell'];
      if (d > t) cls.push('future');
      else if (l && l.done) cls.push('on');
      else if (l && l.slipped) cls.push('slip');
      else if (s.shielded.has(d)) cls.push('shield');
      if (d === t) cls.push('today');
      if (d === selD) cls.push('sel');
      grid.append(el('button', { class: cls.join(' '), title: d, 'aria-label': d, disabled: d > t, onclick: () => { selD = d; render(); } }));
    }

    const l = logOf(h, selD) || {};
    const editor = el('div', { class: 'editor' },
      el('div', { class: 'mono' }, parse(selD).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
      el('div', { class: 'row' },
        l.slipped ? null : el('button', { class: 'btn' + (l.done ? ' ok' : ''), onclick: () => toggle(h, selD) }, l.done ? 'Done ✓' : 'Mark done'),
        h.strict && !l.done ? el('button', { class: 'btn ghost', onclick: () => slip(h, selD) }, l.slipped ? 'Undo slip' : 'I slipped') : null),
      l.done && h.target ? timeRow(h, selD, l) : null,
      el('textarea', { placeholder: 'Add a note, like "skipped, I was sick"…', 'aria-label': 'Note', oninput: (e) => { setLog(h, selD, { note: e.target.value }); save(); } }, l.note || ''));

    return el('div', {},
      el('div', { class: 'tabs' }, list.map((x) =>
        el('button', { class: 'tab' + (x.id === selH ? ' on' : ''), style: `--c:${x.color}`, onclick: () => { selH = x.id; selD = todayStr(); render(); } }, x.name))),
      el('div', { class: 'card stack', style: `--c:${h.color}` },
        el('div', { class: 'big' }, h.name.toUpperCase()),
        el('div', { class: 'stats' },
          el('div', { class: 'stat' }, el('b', {}, s.cur), el('span', { class: 'mono' }, 'Streak')),
          el('div', { class: 'stat' }, el('b', {}, s.best), el('span', { class: 'mono' }, 'Best')),
          el('div', { class: 'stat' }, el('b', {}, `${pct}%`), el('span', { class: 'mono' }, '30 days'))),
        grid,
        el('div', { class: 'legend mono', style: `--c:${h.color}` },
          el('span', { style: `--k:${h.color}` }, 'Done'), el('span', { style: '--k:#e55' }, 'Slipped'), el('span', { style: '--k:#7ec8ff' }, 'Shield')),
        editor));
  }

  /* ---------- Me ---------- */
  function vMe() {
    const st = stats();
    const root = el('div');
    root.append(
      el('div', { class: 'card levelcard' },
        el('div', { class: 'mono' }, 'Current level'),
        el('div', { class: 'num' }, st.level),
        bar((st.xp - st.lo) / (st.hi - st.lo)),
        el('div', { class: 'mono', style: 'margin-top:6px' }, `${st.xp} XP · ${st.hi - st.xp} to next level`)),
      el('div', { class: 'card' }, el('h3', {}, 'Badges'),
        el('div', { class: 'badges' }, BADGES.map((b) =>
          el('div', { class: 'badge' + (b.ok(st) ? ' got' : '') }, el('div', { class: 'stamp' }, b.emoji), el('span', { class: 'mono' }, b.name))))),
      el('div', { class: 'card' }, el('h3', {}, 'Habits'),
        S.habits.map((h) =>
          el('div', { class: 'mrow' },
            el('span', { class: 'ico' }, h.emoji),
            el('span', { class: 'grow' }, h.name, h.status !== 'active' ? el('span', { class: 'mono' }, ` · ${h.status}`) : null),
            h.status === 'active' ? el('button', { class: 'btn ghost', onclick: () => setStatus(h, 'paused') }, 'Pause') : null,
            h.status === 'paused' ? el('button', { class: 'btn', onclick: () => setStatus(h, 'active') }, 'Resume') : null,
            h.status === 'archived' ? el('button', { class: 'btn', onclick: () => setStatus(h, 'active') }, 'Restore') : el('button', { class: 'btn ghost', onclick: () => setStatus(h, 'archived') }, 'Archive'))),
        el('button', { class: 'btn', style: 'margin-top:10px;width:100%', onclick: openAdd }, '+ New habit')),
      el('div', { class: 'card' }, el('h3', {}, 'Settings'),
        el('div', { class: 'mrow' }, el('span', { class: 'ico' }, '🌙'), el('span', { class: 'grow' }, 'Dark mode'),
          el('button', { class: 'switch' + (S.theme === 'dark' ? ' on' : ''), 'aria-label': 'Dark mode', onclick: () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; save(); render(); } })),
        el('div', { class: 'mrow' }, el('span', { class: 'ico' }, '🛡️'), el('span', { class: 'grow' }, 'Streak shield (1 free miss a week)'),
          el('button', { class: 'switch' + (S.shield ? ' on' : ''), 'aria-label': 'Streak shield', onclick: () => { S.shield = !S.shield; save(); render(); } }))));
    return root;
  }

  /* ---------- add-habit modal ---------- */
  function closeModal() { modal.hidden = true; modal.replaceChildren(); }

  function openAdd() {
    let color = COLORS[0], strict = false;
    const name = el('input', { type: 'text', maxlength: '40', placeholder: 'e.g. Read 20 pages', required: true, 'aria-label': 'Habit name' });
    const emoji = el('input', { type: 'text', maxlength: '4', value: '⭐', style: 'width:70px;text-align:center;font-size:22px', 'aria-label': 'Emoji' });
    const target = el('input', { type: 'time', class: 'tp', 'aria-label': 'Goal time' });
    const sw = COLORS.map((c) => el('button', {
      type: 'button', class: 'sw' + (c === color ? ' on' : ''), style: `--c:${c}`, 'aria-label': `Color ${c}`,
      onclick: (e) => { color = c; sw.forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); },
    }));
    const strictBtn = el('button', { type: 'button', class: 'switch', 'aria-label': 'Strict', onclick: () => { strict = !strict; strictBtn.classList.toggle('on', strict); } });
    const form = el('form', {
      class: 'card sheetm',
      onsubmit: (e) => {
        e.preventDefault();
        const nm = name.value.trim();
        if (!nm) return;
        const h = { id: uid(), name: nm, emoji: emoji.value.trim() || '⭐', color, strict, target: target.value, status: 'active' };
        S.habits.push(h); selH = h.id; save(); closeModal(); render(); toast(`${h.emoji} ${h.name} added!`);
      },
    },
      el('h2', {}, 'New habit'),
      el('div', { class: 'field' }, el('span', { class: 'mono' }, 'Name'), name),
      el('div', { class: 'field' }, el('span', { class: 'mono' }, 'Icon'),
        el('div', { class: 'row' }, emoji, el('div', { class: 'picks' }, EMOJIS.map((x) => el('button', { type: 'button', class: 'pk', onclick: () => { emoji.value = x; } }, x))))),
      el('div', { class: 'field' }, el('span', { class: 'mono' }, 'Color'), el('div', { class: 'swatches' }, sw)),
      el('div', { class: 'field' }, el('span', { class: 'mono' }, 'Goal time (optional)'), target),
      el('div', { class: 'row between' }, el('span', {}, 'Strict (a slip resets the streak)'), strictBtn),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn ghost', style: 'flex:1', onclick: closeModal }, 'Cancel'),
        el('button', { type: 'submit', class: 'btn', style: 'flex:1' }, 'Add habit')));
    modal.replaceChildren(el('div', { class: 'backdrop', onclick: closeModal }), form);
    modal.hidden = false;
    name.focus();
  }

  /* ---------- render ---------- */
  function render() {
    const st = sheet.scrollTop;
    updateSky();
    renderScene();
    renderNav();
    const views = { today: vToday, trail: vTrail, diary: vDiary, me: vMe };
    sheet.replaceChildren(views[tab]());
    sheet.scrollTop = st;
    if (popId) { sparkle(popId); popId = null; }
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  setInterval(() => { if (!document.hidden && modal.hidden) render(); }, 10 * 60 * 1000);
  render();
})();
