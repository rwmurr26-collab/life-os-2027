'use strict';
/* 2027 Life OS: a small offline-first planner. All data lives in this device's localStorage. */

const YEAR = 2027;
const APP_VERSION = '2.2';
const BACKUP_EVERY_DAYS = 7;
const KEY = 'lifeos2027';
const AREAS = ['Health', 'Career', 'Money', 'Relationships', 'Growth', 'Fun', 'Other'];
const WORKOUT_TYPES = ['Strength', 'Run', 'Walk', 'Cycle', 'Swim', 'Yoga', 'Sports', 'HIIT', 'Other'];
const AREA_ICONS = { Health: '❤️', Career: '💼', Money: '💰', Relationships: '🤝', Growth: '🌱', Fun: '🎉', Other: '⭐' };
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];   // weeks start on Sunday

// ---------- state ----------
function defaults() {
  return {
    version: 3,
    goals: [],
    habits: [],
    budget: {
      categories: ['Housing', 'Groceries', 'Dining out', 'Transportation', 'Entertainment', 'Shopping', 'Other']
        .map(name => ({ id: uid(), name, limit: 0 })),
      tx: [],
    },
    workouts: [],
    books: [],
    reviews: [],
    journal: [],
    settings: { bookGoal: 24, workoutsPerWeek: 4 },
  };
}
let S = load();
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(Object.assign(defaults(), JSON.parse(raw)));
  } catch (e) { console.warn('load failed', e); }
  return defaults();
}
function migrate(s) {
  // v2: weeks start on Sunday. Move check-ins keyed by a Monday to that week's Sunday.
  if (!Array.isArray(s.journal)) s.journal = [];
  if ((s.version || 1) < 3) {
    const ends = { Q1: '03-31', Q2: '06-30', Q3: '09-30', Q4: '12-31' };
    (s.goals || []).forEach(g => (g.milestones || []).forEach(m => { if (m.quarter && !m.due) m.due = `${YEAR}-${ends[m.quarter]}`; delete m.quarter; }));
  }
  if ((s.version || 1) < 2) {
    s.reviews.forEach(r => { const d = parseKey(r.week); if (d.getDay() === 1) r.week = dkey(addDays(d, -1)); });
    s.version = 2;
  }
  if ((s.version || 1) < 3) {
    s.version = 3;
  }
  return s;
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

// ---------- helpers ----------
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad(n) { return String(n).padStart(2, '0'); }
function dkey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function today() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function weekStart(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x; }   // Sunday
function monthKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function money(n) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n || 0); }
function pct(a, b) { return b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0; }
function bar(p, cls = '') { return `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`; }
function fmtDate(k) { return parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
// Milestones: optional due date. Undated ones sort last.
function msSort(a, b) { return (a.due || '9999').localeCompare(b.due || '9999'); }
function dueLabel(m) {
  if (!m.due) return '';
  const days = Math.round((parseKey(m.due) - today()) / 864e5);
  const txt = `Due ${fmtDate(m.due)}`;
  if (m.done) return `<span class="pill">${txt}</span>`;
  if (days < 0) return `<span class="pill blue">Overdue · ${fmtDate(m.due)}</span>`;
  if (days === 0) return '<span class="pill blue">Due today</span>';
  return `<span class="pill">${txt}</span>`;
}

// ---------- routing ----------
let tab = 'home';
const ui = { habitWeek: weekStart(today()), month: new Date(today().getFullYear(), today().getMonth(), 1), bookFilter: 'reading', calSel: dkey(today()), goalId: null, goalFilter: 'All' };
const TITLES = { home: 'Home', goals: 'Goals', habits: 'Habits', money: 'Money', fitness: 'Fitness', books: 'Books', calendar: 'Calendar', journal: 'Journal', goal: 'Goal', settings: 'Settings' };
const view = document.getElementById('view');

function go(t) {
  tab = t;
  const parent = { goal: 'goals', journal: 'home' }[t] || t;
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === parent));
  render();
  view.scrollTop = 0;
}
function render() {
  document.getElementById('title').textContent = tab === 'home' ? 'Today' : TITLES[tab];
  view.innerHTML = VIEWS[tab]();
}
document.querySelector('.tabbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) go(b.dataset.tab);
});
document.getElementById('settingsBtn').addEventListener('click', () => go('settings'));

// One click handler for everything rendered in the view: elements carry data-act and data-id.
view.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  if (el.tagName === 'A') e.preventDefault();
  const fn = ACTIONS[el.dataset.act]; if (fn) fn(el.dataset.id, el);
});

// ---------- modal forms ----------
const modal = document.getElementById('modal');
let modalSave = null, modalDelete = null;
function openForm({ title, fields, values = {}, onSave, onDelete }) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = fields.map(f => {
    const v = values[f.name] ?? f.value ?? '';
    let input;
    if (f.type === 'select') {
      input = `<select name="${f.name}">${f.options.map(o => {
        const [val, label] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
      }).join('')}</select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea name="${f.name}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>`;
    } else if (f.type === 'choice') {
      input = `<input type="hidden" name="${f.name}" value="${esc(v)}"><div class="scale choice" data-for="${f.name}">${
        f.options.map(([val, label]) => `<button type="button" data-v="${esc(val)}" class="${String(val) === String(v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
    } else if (f.type === 'multi') {
      const sel = String(v || '').split(',').filter(Boolean);
      input = `<input type="hidden" name="${f.name}" value="${esc(sel.join(','))}"><div class="multi" data-for="${f.name}">${
        f.options.length ? f.options.map(([val, label]) => `<button type="button" data-v="${esc(val)}" class="${sel.includes(String(val)) ? 'on' : ''}">${esc(label)}</button>`).join('')
        : `<div class="muted">${esc(f.empty || 'Nothing to pick yet.')}</div>`}</div>`;
    } else if (f.type === 'scale') {
      input = `<input type="hidden" name="${f.name}" value="${esc(v)}"><div class="scale" data-for="${f.name}">${
        Array.from({ length: f.max }, (_, i) => i + 1).map(n => `<button type="button" data-v="${n}" class="${String(n) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    } else {
      input = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}"
        ${f.type === 'number' ? `inputmode="decimal" step="${f.step || 'any'}"` : ''} ${f.required ? 'required' : ''}>`;
    }
    return `<div class="field"><label>${esc(f.label)}</label>${input}</div>`;
  }).join('');
  modalSave = onSave; modalDelete = onDelete;
  document.getElementById('modalDelete').hidden = !onDelete;
  modal.showModal();
  // Don't pop the keyboard: put focus on the sheet's title, not the first text field.
  const t = document.getElementById('modalTitle');
  t.focus({ preventScroll: true });
  if (document.activeElement !== t && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  modal.scrollTop = 0;
}
document.getElementById('modalBody').addEventListener('click', e => {
  const mb = e.target.closest('.multi button');
  if (mb) {
    mb.classList.toggle('on');
    const wrap = mb.parentElement;
    modal.querySelector(`input[name="${wrap.dataset.for}"]`).value = [...wrap.querySelectorAll('button.on')].map(x => x.dataset.v).join(',');
    return;
  }
  const b = e.target.closest('.scale button'); if (!b) return;
  const wrap = b.parentElement;
  wrap.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  modal.querySelector(`input[name="${wrap.dataset.for}"]`).value = b.dataset.v;
});
document.getElementById('modalForm').addEventListener('submit', e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  if (modalSave && modalSave(data) === false) return;
  save(); modal.close(); render();
});
document.getElementById('modalCancel').addEventListener('click', () => modal.close());
document.getElementById('modalClose').addEventListener('click', () => modal.close());
// Tapping the dimmed area above the sheet closes it.
modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
document.getElementById('modalDelete').addEventListener('click', () => {
  if (!confirm('Delete this?')) return;
  modalDelete(); save(); modal.close(); render();
});

// ---------- computed stats ----------
function hasMetric(g) { return g.targetNum !== '' && g.targetNum != null && !isNaN(+g.targetNum) && +g.targetNum !== +(g.startNum || 0); }
function metricPct(g) {
  const s = +(g.startNum || 0), t = +g.targetNum, c = g.current === '' || g.current == null ? s : +g.current;
  return Math.max(0, Math.min(100, Math.round(((c - s) / (t - s)) * 100)));
}
function msPct(g) { const ms = g.milestones || []; return ms.length ? pct(ms.filter(m => m.done).length, ms.length) : null; }
function goalProgress(g) {
  if (g.done) return 100;
  if (hasMetric(g)) return metricPct(g);
  const m = msPct(g); return m === null ? 0 : m;
}
function goalDeadline(g) { return g.deadline || `${YEAR}-12-31`; }
function daysLeft(g) { return Math.round((parseKey(goalDeadline(g)) - today()) / 864e5); }
// Expected progress = share of the time between Jan 1 (or the goal's start) and its deadline that has passed.
function goalStatus(g) {
  const p = goalProgress(g);
  if (g.done || p >= 100) return ['Done', 'green'];
  const start = new Date(YEAR, 0, 1), end = parseKey(goalDeadline(g)), t = today();
  if (t < start) return ['Not started', ''];
  const expected = pct(t - start, end - start);
  if (t > end) return ['Overdue', 'blue'];
  return p + 10 >= expected ? ['On track', 'green'] : ['Behind', 'blue'];
}
function fmtNum(n, unit) {
  const v = (+n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (!unit) return v;
  return unit === '$' ? '$' + v : `${v} ${unit}`;
}
function habitStreak(h) {
  let n = 0, d = today();
  if (!h.days[dkey(d)]) d = addDays(d, -1); // today not done yet doesn't break the streak
  while (h.days[dkey(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function weekCount(h, wkStart) {
  let n = 0; for (let i = 0; i < 7; i++) if (h.days[dkey(addDays(wkStart, i))]) n++; return n;
}
function monthTx(mk) { return S.budget.tx.filter(t => t.date.startsWith(mk)); }
function workoutsInWeek(wk) {
  const a = dkey(wk), b = dkey(addDays(wk, 7));
  return S.workouts.filter(w => w.date >= a && w.date < b);
}
function booksDoneThisYear() {
  return S.books.filter(b => b.status === 'done' && (b.finished || '').startsWith(String(YEAR)));
}
function reviewFor(wk) { return S.reviews.find(r => r.week === dkey(wk)); }

// ---------- backup reminder ----------
function hasData() {
  return S.goals.length || S.habits.length || S.budget.tx.length || S.workouts.length || S.books.length || S.reviews.length || S.journal.length;
}
function daysSince(iso) { return iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 864e5) : null; }
function backupDue() {
  if (!hasData()) return false;
  if (S.settings.backupSnoozeUntil && Date.now() < new Date(S.settings.backupSnoozeUntil).getTime()) return false;
  const d = daysSince(S.settings.lastBackup);
  return d === null || d >= BACKUP_EVERY_DAYS;
}
function lastBackupText() {
  const d = daysSince(S.settings.lastBackup);
  if (d === null) return 'You haven\'t backed up yet.';
  return d === 0 ? 'Last backup: today.' : `Last backup: ${d} day${d === 1 ? '' : 's'} ago.`;
}
function backupReminder() {
  if (!backupDue()) return '';
  return `<div class="card" style="border-color:rgba(255,101,116,.5);background:rgba(255,101,116,.07)">
    <div class="row" style="align-items:flex-start"><span style="font-size:22px">☁️</span><div class="grow">
      <div class="title">Time to back up</div>
      <div class="muted">${lastBackupText()} Your data lives only on this phone. Tap Back up now, then choose “Save to Files” → iCloud Drive.</div></div></div>
    <div class="row" style="margin-top:10px"><button class="primary" style="flex:1" data-act="export">Back up now</button>
    <button class="secondary" data-act="snoozeBackup">Later</button></div></div>`;
}

// ---------- calendar (a log of what you did each day) ----------
function dayLog(k) {
  const habits = S.habits.map(h => ({ h, done: !!h.days[k] }));
  const workouts = S.workouts.filter(x => x.date === k);
  const tx = S.budget.tx.filter(x => x.date === k);
  const books = S.books.filter(b => b.status === 'done' && b.finished === k);
  const review = S.reviews.find(r => r.week === dkey(weekStart(parseKey(k))));
  const journal = journalFor(k);
  const goalsDone = S.goals.filter(g => g.done && g.doneDate === k);
  return { habits, workouts, tx, books, review, journal, goalsDone };
}
function dayLogCard(k) {
  const d = parseKey(k), L = dayLog(k), future = d > today();
  const catName = id => (S.budget.categories.find(c => c.id === id) || {}).name || 'Uncategorized';
  const sec = (title, body) => `<div class="log-sec"><div class="log-title">${title}</div>${body}</div>`;
  let out = '';
  if (L.journal) out += sec('📝 Check-in', `<div class="tap" data-act="journal" data-id="${k}">${journalSummary(L.journal, true)}</div>`);
  else if (!future) out += sec('📝 Check-in', `<button class="secondary add" data-act="journal" data-id="${k}">+ Add a check-in for this day</button>`);
  if (L.habits.length) {
    const n = L.habits.filter(x => x.done).length;
    out += sec(`✅ Habits <span class="muted">${n}/${L.habits.length}</span>`, `<ul class="list">${L.habits.map(({ h, done }) =>
      `<li><button class="check ${done ? 'on' : ''}" data-act="toggleHabitDay" data-id="${h.id}|${k}" ${future ? 'disabled' : ''}>✓</button>
       <div class="grow" style="${done ? '' : 'color:var(--muted)'}">${esc(h.name)}</div></li>`).join('')}</ul>`);
  }
  if (L.workouts.length) out += sec('💪 Workouts', `<ul class="list">${L.workouts.map(w =>
    `<li class="tap" data-act="editWorkout" data-id="${w.id}"><div class="grow"><div class="title">${esc(w.type)}${w.minutes ? ` · ${w.minutes} min` : ''}</div>
     ${w.notes ? `<div class="muted">${esc(w.notes)}</div>` : ''}</div></li>`).join('')}</ul>`);
  if (L.tx.length) {
    const spent = L.tx.filter(x => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
    out += sec(`💵 Money ${spent ? `<span class="muted">${money(spent)} spent</span>` : ''}`, `<ul class="list">${L.tx.map(x =>
      `<li class="tap" data-act="editTx" data-id="${x.id}"><div class="grow">${esc(x.note || (x.type === 'income' ? 'Income' : catName(x.catId)))}
       ${x.type === 'expense' ? `<div class="muted">${esc(catName(x.catId))}</div>` : ''}</div>
       <b style="color:${x.type === 'income' ? 'var(--mist)' : 'var(--text)'}">${x.type === 'income' ? '+' : '−'}${money(x.amount)}</b></li>`).join('')}</ul>`);
  }
  if (L.goalsDone.length) out += sec('🎯 Goal completed', L.goalsDone.map(g => `<div class="tap" style="padding:4px 0" data-act="openGoal" data-id="${g.id}">🎉 ${esc(g.title)}</div>`).join(''));
  if (L.books.length) out += sec('📚 Finished reading', L.books.map(b => `<div style="padding:4px 0">${esc(b.title)}${b.author ? ` <span class="muted">· ${esc(b.author)}</span>` : ''}</div>`).join(''));
  if (L.review && d.getDay() === 0) out += sec('🗓️ Weekly check-in', `<div class="tap" data-act="review" data-id="${L.review.week}">Week scored <b>${L.review.score}/10</b>${L.review.focus ? `<div class="muted">Focus: ${esc(L.review.focus)}</div>` : ''}</div>`);
  if (future && !L.habits.length) out = `<div class="muted" style="margin-top:8px">This day hasn't happened yet.</div>`;
  return `<div class="card"><h3 style="margin:0 0 4px">${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h3>${out}</div>`;
}

// ---------- daily check-in / journal ----------
const MOODS = [[1, '😞'], [2, '😕'], [3, '😐'], [4, '🙂'], [5, '😄']];
const ENERGY = [[1, 'Drained'], [2, 'Low'], [3, 'OK'], [4, 'Good'], [5, 'Great']];
const moodEmoji = n => (MOODS.find(m => m[0] === +n) || [, ''])[1];
const energyLabel = n => (ENERGY.find(m => m[0] === +n) || [, ''])[1];
function journalFor(k) { return S.journal.find(e => e.date === k); }
function journalForm(k) {
  const date = k || dkey(today()), e = journalFor(date);
  openForm({
    title: `Check-in · ${parseKey(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`,
    values: e || {},
    fields: [
      { name: 'mood', label: 'Mood', type: 'choice', options: MOODS },
      { name: 'energy', label: 'Energy', type: 'choice', options: ENERGY },
      { name: 'sleep', label: 'Hours of sleep', type: 'number', step: '0.5', placeholder: '7.5' },
      { name: 'grateful', label: "One thing I'm grateful for", placeholder: 'Coffee with a friend' },
      { name: 'win', label: "Today's win", placeholder: 'Finished the big project' },
      { name: 'text', label: 'Journal', type: 'textarea', placeholder: 'What happened today? How are you feeling?' },
    ],
    onSave(d) {
      d.mood = +d.mood || 0; d.energy = +d.energy || 0; d.sleep = d.sleep === '' ? '' : +d.sleep;
      if (!d.mood && !d.energy && !d.sleep && !d.grateful && !d.win && !d.text) { alert('Add at least one thing to save your check-in.'); return false; }
      if (e) Object.assign(e, d); else S.journal.push({ date, ...d });
    },
    onDelete: e ? () => { S.journal = S.journal.filter(x => x !== e); } : null,
  });
}
function journalSummary(e, full) {
  const meta = [e.mood ? `${moodEmoji(e.mood)}` : '', e.energy ? `⚡ ${energyLabel(e.energy)}` : '', e.sleep !== '' && e.sleep != null && e.sleep !== 0 ? `😴 ${e.sleep}h` : ''].filter(Boolean).join(' · ');
  const text = full ? esc(e.text || '') : esc((e.text || '').slice(0, 140)) + ((e.text || '').length > 140 ? '…' : '');
  return `${meta ? `<div>${meta}</div>` : ''}
    ${e.grateful ? `<div class="muted">🙏 ${esc(e.grateful)}</div>` : ''}${e.win ? `<div class="muted">🏆 ${esc(e.win)}</div>` : ''}
    ${text ? `<div class="journal-text">${text}</div>` : ''}`;
}
function dailyCheckinCard() {
  const tk = dkey(today()), e = journalFor(tk);
  const streak = (() => { let n = 0, d = today(); if (!journalFor(dkey(d))) d = addDays(d, -1); while (journalFor(dkey(d))) { n++; d = addDays(d, -1); } return n; })();
  return `<div class="card"><div class="row between"><h3 style="margin:0">Daily check-in</h3>
      ${streak ? `<span class="pill blue">🔥 ${streak} day${streak === 1 ? '' : 's'}</span>` : ''}</div>
    ${e ? `<div class="tap" data-act="journal" data-id="${tk}" style="margin-top:8px">${journalSummary(e)}</div>`
        : `<div class="muted" style="margin:6px 0 10px">How are you today? Log your mood, energy and a few thoughts.</div>
           <div class="mood-quick">${MOODS.map(([v, em]) => `<button data-act="quickMood" data-id="${v}">${em}</button>`).join('')}</div>`}
    <div class="row between" style="margin-top:10px">
      ${e ? `<button class="secondary" style="flex:1" data-act="journal" data-id="${tk}">Edit today</button>` : `<button class="primary" style="flex:1" data-act="journal" data-id="${tk}">Write today's check-in</button>`}
      ${S.journal.length ? '<button class="secondary" data-act="goto" data-id="journal">All entries</button>' : ''}</div></div>`;
}

// ---------- views ----------
const VIEWS = {
  home() {
    const t = today();
    const start = new Date(YEAR, 0, 1), end = new Date(YEAR + 1, 0, 1);
    const weekNo = Math.floor((t - weekStart(new Date(t.getFullYear(), 0, 1))) / (7 * 864e5)) + 1;
    const dateCard = `<div class="card date-card"><div>
      <div><div class="dow">${t.toLocaleDateString('en-US', { weekday: 'long' })}</div>
      <div class="big">${t.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</div>
      <div class="muted">${t.getFullYear()} · Week ${weekNo}</div></div>
      <div class="mini-week">${DAYS.map((d, i) => { const x = addDays(weekStart(t), i);
        return `<div class="tap ${dkey(x) === dkey(t) ? 'on' : ''}" data-act="calJump" data-id="${dkey(x)}"><span>${d}</span><b>${x.getDate()}</b></div>`; }).join('')}</div></div></div>`;
    let banner;
    if (t < start) {
      const days = Math.round((start - t) / 864e5);
      banner = `<div class="card banner"><div class="muted">Countdown</div><div class="big" style="font-size:22px">${days} day${days === 1 ? '' : 's'} until ${YEAR}</div>
        <div class="muted">Set up your goals, habits and budget now so you're ready on January 1.</div></div>`;
    } else {
      const day = Math.min(365, Math.round((t - start) / 864e5) + 1), p = pct(t - start, end - start);
      banner = `<div class="card banner"><div class="row between"><div><div class="muted">${YEAR} progress</div><div class="big">Day ${day}</div></div>
        <div class="big">${p}%</div></div>${bar(p, 'blue')}</div>`;
    }

    const wk = weekStart(t), rv = reviewFor(wk);
    const recent = [...S.reviews].sort((a, b) => b.week.localeCompare(a.week)).slice(0, 6);
    const review = `<div class="card"><h3>Weekly check-in</h3>${rv
      ? `<div class="row between"><div>This week: <b>${rv.score}/10</b></div><button class="secondary" data-act="review">Edit</button></div>`
      : `<div class="muted" style="margin-bottom:8px">How did this week go? Two minutes to reflect and set next week's focus.</div>
         <button class="primary add" data-act="review">Do this week's check-in</button>`}
      ${recent.length ? `<ul class="list" style="margin-top:8px">${recent.map(r => `<li class="tap" data-act="review" data-id="${r.week}">
        <span class="pill blue">${r.score}/10</span><div class="grow"><div class="muted">Week of ${fmtDate(r.week)}</div>
        ${r.focus ? `<div>Focus: ${esc(r.focus)}</div>` : ''}</div></li>`).join('')}</ul>` : ''}</div>`;

    const tk = dkey(t);
    const habits = `<div class="card"><h3>Today's habits</h3>${S.habits.length ? `<ul class="list">${S.habits.map(h =>
      `<li><button class="check ${h.days[tk] ? 'on' : ''}" data-act="toggleHabit" data-id="${h.id}" aria-label="Toggle">✓</button>
       <div class="grow">${esc(h.name)}</div><span class="pill blue">🔥 ${habitStreak(h)}</span></li>`).join('')}</ul>`
      : `<div class="empty">No habits yet. <a href="#" data-act="goto" data-id="habits">Add one</a></div>`}</div>`;

    const allMs = S.goals.flatMap(g => g.milestones || []);
    const msDone = allMs.filter(m => m.done).length;
    const mk = monthKey(t), tx = monthTx(mk);
    const spent = tx.filter(x => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
    const limit = S.budget.categories.reduce((a, c) => a + (+c.limit || 0), 0);
    const wCount = workoutsInWeek(wk).length, wGoal = +S.settings.workoutsPerWeek || 0;
    const bDone = booksDoneThisYear().length, bGoal = +S.settings.bookGoal || 0;

    const tiles = `<div class="grid2" style="margin-bottom:12px">
      <div class="card tap" data-act="goto" data-id="goals"><h3>Goals</h3><div class="big">${S.goals.length}</div>
        <div class="muted">${msDone}/${allMs.length} milestones</div>${bar(pct(msDone, allMs.length))}</div>
      <div class="card tap" data-act="goto" data-id="money"><h3>Spent</h3><div class="big">${money(spent)}</div>
        <div class="muted">${limit ? `of ${money(limit)} this month` : 'this month'}</div>${limit ? bar(pct(spent, limit), spent > limit ? 'over' : '') : ''}</div>
      <div class="card tap" data-act="goto" data-id="fitness"><h3>Workouts</h3><div class="big">${wCount}/${wGoal}</div>
        <div class="muted">this week</div>${bar(pct(wCount, wGoal))}</div>
      <div class="card tap" data-act="goto" data-id="books"><h3>Books</h3><div class="big">${bDone}/${bGoal}</div>
        <div class="muted">read in ${YEAR}</div>${bar(pct(bDone, bGoal), 'blue')}</div></div>`;

    const focusMs = S.goals.filter(g => !g.done).flatMap(g => (g.milestones || []).filter(m => !m.done).map(m => ({ g, m }))).sort((a, b) => msSort(a.m, b.m));
    const focus = focusMs.length ? `<div class="card"><h3>Next milestones</h3><ul class="list">${focusMs.slice(0, 5).map(({ g, m }) =>
      `<li><button class="check" data-act="toggleMs" data-id="${g.id}|${m.id}">✓</button><div class="grow tap" data-act="openGoal" data-id="${g.id}">${esc(m.title)}
       <div class="muted">${esc(g.title)}</div></div>${dueLabel(m)}</li>`).join('')}</ul></div>` : '';

    return dateCard + backupReminder() + dailyCheckinCard() + banner + habits + tiles + focus + review;
  },

  goals() {
    if (!S.goals.length) return `<div class="card hero"><div class="big" style="font-size:24px">Set your ${YEAR} goals</div>
      <div class="muted" style="margin:6px 0 14px">Pick 3 to 5 goals. Give each a number to hit or a few milestones, and link the habits that will get you there.</div>
      <button class="primary add" data-act="addGoal">Add your first goal</button></div>`;
    const all = S.goals, overall = Math.round(all.reduce((a, g) => a + goalProgress(g), 0) / all.length);
    const statuses = all.map(goalStatus), onTrack = statuses.filter(s => s[0] === 'On track' || s[0] === 'Done').length;
    const behind = statuses.filter(s => s[0] === 'Behind' || s[0] === 'Overdue').length;
    const areas = AREAS.filter(a => all.some(g => g.area === a)), f = ui.goalFilter;
    const shown = f === 'All' ? all : all.filter(g => g.area === f);
    const overview = `<div class="card hero"><div class="row between">
        <div><div class="muted">${YEAR} goals</div><div class="big" style="font-size:40px">${overall}%</div><div class="muted">overall progress</div></div>
        <div class="ring" style="--p:${overall}"><span>${all.length}<small>goal${all.length === 1 ? '' : 's'}</small></span></div></div>
      ${bar(overall)}
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        ${today() < new Date(YEAR, 0, 1) ? `<span class="pill">Tracking starts Jan 1</span>` : `<span class="pill green">✓ ${onTrack} on track</span>${behind ? `<span class="pill blue">⚠︎ ${behind} need attention</span>` : ''}`}</div></div>
      ${areas.length > 1 ? `<div class="chips">${['All', ...areas].map(a => `<button class="${a === f ? 'on' : ''}" data-act="goalFilter" data-id="${a}">${a === 'All' ? 'All' : AREA_ICONS[a] + ' ' + a}</button>`).join('')}</div>` : ''}`;
    const open = shown.filter(g => !g.done), done = shown.filter(g => g.done);
    const sections = AREAS.filter(a => open.some(g => g.area === a)).map(area => {
      const gs = open.filter(g => g.area === area);
      return `<div class="section-head"><span>${AREA_ICONS[area]} ${area}</span><span class="muted">${gs.length}</span></div>` + gs.map(goalCard).join('');
    }).join('');
    const completed = done.length ? `<div class="section-head"><span>✅ Completed</span><span class="muted">${done.length}</span></div>` + done.map(goalCard).join('') : '';
    return overview + sections + completed + `<button class="primary add" style="margin-top:4px" data-act="addGoal">+ Add a goal</button>`;
  },

  goal() {
    const g = findGoal(ui.goalId);
    if (!g) { ui.goalId = null; return VIEWS.goals(); }
    const p = goalProgress(g), [st, stc] = goalStatus(g), dl = daysLeft(g);
    const ms = [...(g.milestones || [])].sort(msSort);
    const linked = (g.habitIds || '').split(',').filter(Boolean).map(id => S.habits.find(h => h.id === id)).filter(Boolean);
    const wk = weekStart(today());
    const log = [...(g.log || [])].sort((a, b) => b.date.localeCompare(a.date));
    return `<button class="back" data-act="goto" data-id="goals">‹ Goals</button>
      <div class="card hero">
        <div class="row between"><span class="pill green">${AREA_ICONS[g.area] || ''} ${esc(g.area)}</span><span class="pill ${stc}">${st}</span></div>
        <div class="goal-title">${esc(g.title)}</div>
        ${g.why ? `<div class="muted">${esc(g.why)}</div>` : ''}${g.target ? `<div class="muted">🎯 ${esc(g.target)}</div>` : ''}
        <div class="row between" style="margin-top:14px;align-items:flex-end">
          <div class="big" style="font-size:40px">${p}%</div>
          <div class="muted" style="text-align:right">${dl >= 0 ? `⏳ ${dl} days left` : `${-dl} days past deadline`}<br>Due ${parseKey(goalDeadline(g)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div></div>
        ${bar(p)}
        <div class="row" style="margin-top:12px;gap:8px">
          ${g.done ? `<button class="secondary" style="flex:1" data-act="toggleGoal" data-id="${g.id}">✓ Completed · Undo</button>`
            : hasMetric(g) ? `<button class="primary" style="flex:1" data-act="logProgress" data-id="${g.id}">Log progress</button>`
            : `<button class="primary" style="flex:1" data-act="toggleGoal" data-id="${g.id}">✓ Mark complete</button>`}
          <button class="secondary" style="flex:1" data-act="editGoal" data-id="${g.id}">Edit goal</button></div>
        ${!g.done && hasMetric(g) ? `<button class="link-btn" data-act="toggleGoal" data-id="${g.id}">Or mark this goal complete</button>` : ''}
        ${g.done && g.doneDate ? `<div class="muted" style="margin-top:8px;text-align:center">🎉 Completed ${parseKey(g.doneDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</div>` : ''}</div>

      ${hasMetric(g) ? `<div class="card"><h3>Progress</h3>
        <div class="stat3"><div><div class="muted">Start</div><b>${fmtNum(g.startNum, g.unit)}</b></div>
          <div><div class="muted">Now</div><b style="color:var(--mist)">${fmtNum(g.current === '' || g.current == null ? g.startNum : g.current, g.unit)}</b></div>
          <div><div class="muted">Target</div><b>${fmtNum(g.targetNum, g.unit)}</b></div></div>
        ${log.length ? `<ul class="list" style="margin-top:8px">${log.slice(0, 12).map(e => `<li class="tap" data-act="editLog" data-id="${g.id}|${e.id}">
          <span class="muted" style="min-width:52px">${fmtDate(e.date)}</span><div class="grow">${esc(e.note || '')}</div><b>${fmtNum(e.value, g.unit)}</b></li>`).join('')}</ul>`
          : '<div class="muted" style="margin-top:8px">Tap Update progress whenever your number changes.</div>'}</div>` : ''}

      <div class="card"><div class="row between"><h3 style="margin:0">Milestones</h3><span class="muted">${ms.filter(m => m.done).length}/${ms.length}</span></div>
        ${ms.length ? `<ul class="list" style="margin-top:6px">${ms.map(m =>
          `<li><button class="check ${m.done ? 'on' : ''}" data-act="toggleMs" data-id="${g.id}|${m.id}">✓</button>
           <div class="grow tap" data-act="editMs" data-id="${g.id}|${m.id}" style="${m.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(m.title)}</div>${dueLabel(m)}</li>`).join('')}</ul>`
          : '<div class="muted" style="margin-top:8px">Optional. Add steps only if this goal has more than one.</div>'}
        <button class="secondary add" style="margin-top:8px" data-act="addMs" data-id="${g.id}">+ Milestone</button></div>

      ${linked.length ? `<div class="card"><h3>Habits that drive this goal</h3>
        ${linked.length ? `<ul class="list">${linked.map(h => { const n = weekCount(h, wk), t = +h.target || 7;
          return `<li><button class="check ${h.days[dkey(today())] ? 'on' : ''}" data-act="toggleHabit" data-id="${h.id}">✓</button>
            <div class="grow"><div>${esc(h.name)}</div>${bar(pct(n, t))}</div><span class="muted" style="min-width:64px;text-align:right">${n}/${t} · 🔥${habitStreak(h)}</span></li>`; }).join('')}</ul>`
          : ''}</div>` : ''}

      ${g.notes ? `<div class="card"><h3>Notes</h3><div class="journal-text">${esc(g.notes)}</div></div>` : ''}`;
  },

  habits() {
    const wk = ui.habitWeek, tk = dkey(today());
    const label = `${addDays(wk, 0).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${addDays(wk, 6).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
    const nav = `<div class="row between" style="margin-bottom:12px"><button class="secondary" data-act="habitWeek" data-id="-1">‹</button>
      <b>${label}</b><button class="secondary" data-act="habitWeek" data-id="1">›</button></div>`;
    if (!S.habits.length) return nav + `<div class="card"><div class="empty">Small daily actions add up. Try things like "Read 20 minutes", "No phone in bed" or "10k steps".</div>
      <button class="primary add" data-act="addHabit">Add a habit</button></div>`;
    return nav + S.habits.map(h => {
      const n = weekCount(h, wk), target = +h.target || 7;
      return `<div class="card"><div class="row between tap" data-act="editHabit" data-id="${h.id}" style="margin-bottom:8px">
        <b>${esc(h.name)}</b><span class="muted">${n}/${target} · 🔥 ${habitStreak(h)}</span></div>
        <div class="week">${DAYS.map((d, i) => { const k = dkey(addDays(wk, i));
          return `<button class="${h.days[k] ? 'on' : ''} ${k === tk ? 'today' : ''}" data-act="toggleHabitDay" data-id="${h.id}|${k}">${d}</button>`; }).join('')}</div>
        ${bar(pct(n, target))}</div>`;
    }).join('') + `<button class="primary add" data-act="addHabit">Add a habit</button>`;
  },

  money() {
    const m = ui.month, mk = monthKey(m), tx = monthTx(mk);
    const inc = tx.filter(x => x.type === 'income').reduce((a, x) => a + x.amount, 0);
    const exp = tx.filter(x => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
    const limit = S.budget.categories.reduce((a, c) => a + (+c.limit || 0), 0);
    const nav = `<div class="row between" style="margin-bottom:12px"><button class="secondary" data-act="month" data-id="-1">‹</button>
      <b>${m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b><button class="secondary" data-act="month" data-id="1">›</button></div>`;
    const summary = `<div class="card"><div class="grid2" style="gap:8px">
      <div><div class="muted">Income</div><div class="big" style="font-size:22px;color:var(--accent)">${money(inc)}</div></div>
      <div><div class="muted">Spent</div><div class="big" style="font-size:22px">${money(exp)}</div></div></div>
      <div class="muted" style="margin-top:8px">${inc ? `Saved ${money(inc - exp)} (${pct(Math.max(0, inc - exp), inc)}% of income)` : ''}
      ${limit ? `${inc ? ' · ' : ''}Budget left ${money(limit - exp)}` : ''}</div>
      <div class="row" style="margin-top:10px"><button class="primary" style="flex:1" data-act="addTx" data-id="expense">+ Expense</button>
      <button class="secondary" style="flex:1" data-act="addTx" data-id="income">+ Income</button></div></div>`;
    const cats = `<div class="card"><h3>Budget by category</h3><ul class="list">${S.budget.categories.map(c => {
      const s = tx.filter(x => x.type === 'expense' && x.catId === c.id).reduce((a, x) => a + x.amount, 0), l = +c.limit || 0;
      return `<li class="tap" data-act="editCat" data-id="${c.id}"><div class="grow"><div class="row between"><span>${esc(c.name)}</span>
        <span class="muted">${money(s)}${l ? ` / ${money(l)}` : ''}</span></div>${l ? bar(pct(s, l), s > l ? 'over' : '') : ''}</div></li>`;
    }).join('')}</ul><button class="secondary add" data-act="addCat">+ Category</button>
      <div class="muted" style="margin-top:8px">Tap a category to set its monthly limit.</div></div>`;
    const sorted = [...tx].sort((a, b) => b.date.localeCompare(a.date));
    const catName = id => (S.budget.categories.find(c => c.id === id) || {}).name || 'Uncategorized';
    const list = `<div class="card"><h3>Transactions</h3>${sorted.length ? `<ul class="list">${sorted.map(x =>
      `<li class="tap" data-act="editTx" data-id="${x.id}"><div class="grow"><div>${esc(x.note || (x.type === 'income' ? 'Income' : catName(x.catId)))}</div>
       <div class="muted">${fmtDate(x.date)}${x.type === 'expense' ? ' · ' + esc(catName(x.catId)) : ''}</div></div>
       <b style="color:${x.type === 'income' ? 'var(--accent)' : 'var(--text)'}">${x.type === 'income' ? '+' : '−'}${money(x.amount)}</b></li>`).join('')}</ul>`
      : '<div class="empty">Nothing logged this month.</div>'}</div>`;
    return nav + summary + cats + list;
  },

  fitness() {
    const wk = weekStart(today()), thisWeek = workoutsInWeek(wk), goal = +S.settings.workoutsPerWeek || 0;
    const mk = monthKey(today()), month = S.workouts.filter(w => w.date.startsWith(mk));
    const mins = month.reduce((a, w) => a + (+w.minutes || 0), 0);
    let streak = 0, w = goal ? weekStart(addDays(wk, -7)) : null;   // consecutive past weeks that hit the goal
    while (w && workoutsInWeek(w).length >= goal) { streak++; w = addDays(w, -7); }
    if (goal && thisWeek.length >= goal) streak++;
    const byType = {}; month.forEach(x => byType[x.type] = (byType[x.type] || 0) + 1);
    const recent = [...S.workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
    return `<div class="card"><div class="row between"><div><div class="muted">This week</div><div class="big">${thisWeek.length}/${goal}</div></div>
        <div style="text-align:right"><div class="muted">Weeks on target</div><div class="big">🔥 ${streak}</div></div></div>${bar(pct(thisWeek.length, goal))}
        <button class="primary add" style="margin-top:12px" data-act="addWorkout">Log a workout</button></div>
      <div class="card"><h3>This month</h3><div class="row between"><span>${month.length} workouts</span><span>${Math.round(mins / 6) / 10} hours</span></div>
        ${Object.keys(byType).length ? `<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px">${Object.entries(byType).map(([t, n]) => `<span class="pill green">${esc(t)} × ${n}</span>`).join('')}</div>` : ''}</div>
      <div class="card"><h3>Recent</h3>${recent.length ? `<ul class="list">${recent.map(x => `<li class="tap" data-act="editWorkout" data-id="${x.id}">
        <div class="grow"><div class="title">${esc(x.type)}${x.minutes ? ` · ${x.minutes} min` : ''}</div>${x.notes ? `<div class="muted">${esc(x.notes)}</div>` : ''}</div>
        <span class="muted">${fmtDate(x.date)}</span></li>`).join('')}</ul>` : '<div class="empty">No workouts logged yet.</div>'}</div>`;
  },

  books() {
    const done = booksDoneThisYear().length, goal = +S.settings.bookGoal || 0;
    const f = ui.bookFilter, list = S.books.filter(b => b.status === f);
    if (f === 'done') list.sort((a, b) => (b.finished || '').localeCompare(a.finished || ''));
    const labels = { reading: 'Reading', want: 'Want to read', done: 'Finished' };
    return `<div class="card"><div class="row between"><div><div class="muted">${YEAR} reading goal</div><div class="big">${done}/${goal}</div></div>
        <button class="primary" data-act="addBook">+ Book</button></div>${bar(pct(done, goal), 'blue')}</div>
      <div class="seg">${Object.entries(labels).map(([k, l]) => `<button class="${k === f ? 'on' : ''}" data-act="bookFilter" data-id="${k}">${l} (${S.books.filter(b => b.status === k).length})</button>`).join('')}</div>
      <div class="card">${list.length ? `<ul class="list">${list.map(b => `<li><div class="grow tap" data-act="editBook" data-id="${b.id}">
          <div class="title">${esc(b.title)}</div><div class="muted">${esc(b.author || '')}${b.status === 'done' && b.finished ? ` · ${fmtDate(b.finished)}` : ''}${b.rating ? ` · <span style="color:var(--coral)">${'★'.repeat(b.rating)}</span>` : ''}</div></div>
          ${b.status === 'want' ? `<button class="secondary" data-act="bookStart" data-id="${b.id}">Start</button>` : ''}
          ${b.status === 'reading' ? `<button class="secondary" data-act="bookFinish" data-id="${b.id}">Finished</button>` : ''}</li>`).join('')}</ul>`
        : `<div class="empty">No books here yet.</div>`}</div>`;
  },

  journal() {
    const list = [...S.journal].sort((a, b) => b.date.localeCompare(a.date));
    const avg = list.filter(e => e.mood).slice(0, 7);
    const avgMood = avg.length ? avg.reduce((a, e) => a + e.mood, 0) / avg.length : 0;
    return `<div class="card"><div class="row between"><div><div class="muted">Entries</div><div class="big">${list.length}</div></div>
        ${avgMood ? `<div style="text-align:right"><div class="muted">Recent mood</div><div class="big">${moodEmoji(Math.round(avgMood))}</div></div>` : ''}</div>
        <button class="primary add" style="margin-top:10px" data-act="journal" data-id="${dkey(today())}">${journalFor(dkey(today())) ? 'Edit today' : "Write today's check-in"}</button></div>
      ${list.map(e => `<div class="card tap" data-act="journal" data-id="${e.date}"><h3>${parseKey(e.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</h3>${journalSummary(e, true)}</div>`).join('')
        || '<div class="empty">No entries yet.</div>'}`;
  },

  calendar() {
    const m = ui.month, y = m.getFullYear(), mo = m.getMonth(), tk = dkey(today()), sel = ui.calSel;
    const first = weekStart(new Date(y, mo, 1));
    const last = new Date(y, mo + 1, 0);
    const cells = [];
    for (let d = first; d <= last || d.getDay() !== 0; d = addDays(d, 1)) cells.push(d);
    const grid = cells.map(d => {
      const k = dkey(d), inMonth = d.getMonth() === mo;
      const hDone = S.habits.filter(h => h.days[k]).length;
      const hb = !hDone ? '' : (hDone === S.habits.length ? '<em class="hb"></em>' : '<em class="hp"></em>');
      const wo = S.workouts.some(w => w.date === k) ? '<em class="wo"></em>' : '';
      const sp = S.budget.tx.some(x => x.date === k && x.type === 'expense') ? '<em class="sp"></em>' : '';
      const jn = journalFor(k) ? '<em class="jn"></em>' : '';
      return `<button class="cal-day ${inMonth ? '' : 'out'} ${k === tk ? 'today' : ''} ${k === sel ? 'sel' : ''}" data-act="calPick" data-id="${k}">
        <span>${d.getDate()}</span><i>${jn}${hb}${wo}${sp}</i></button>`;
    }).join('');
    return `<div class="row between" style="margin-bottom:12px"><button class="secondary" data-act="calMonth" data-id="-1">‹</button>
        <b>${m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b><button class="secondary" data-act="calMonth" data-id="1">›</button></div>
      <div class="card" style="padding:10px"><div class="cal-head">${DAYS.map(d => `<span>${d}</span>`).join('')}</div><div class="cal-grid">${grid}</div>
        <div class="row muted" style="gap:12px;font-size:12px;margin-top:8px;justify-content:center;flex-wrap:wrap">
          <span><em class="dot jn"></em> Check-in</span><span><em class="dot hb"></em> Habits</span><span><em class="dot wo"></em> Workout</span><span><em class="dot sp"></em> Spending</span>
          ${sel !== tk ? '<a href="#" data-act="calToday" style="color:var(--mist)">Today</a>' : ''}</div></div>
      ${dayLogCard(sel)}`;
  },

  settings() {
    return `<div class="card"><h3>Yearly targets</h3><ul class="list">
        <li class="tap" data-act="editTargets"><div class="grow">Books to read in ${YEAR}</div><b>${S.settings.bookGoal}</b></li>
        <li class="tap" data-act="editTargets"><div class="grow">Workouts per week</div><b>${S.settings.workoutsPerWeek}</b></li></ul></div>
      <div class="card"><h3>Backup</h3><div class="muted" style="margin-bottom:10px">Your data is stored only on this phone. Export a backup now and then (save it to Files or iCloud Drive) so you never lose it. You'll get a reminder on Home every ${BACKUP_EVERY_DAYS} days.</div>
        <div style="margin-bottom:10px"><b>${lastBackupText()}</b></div>
        <div class="row"><button class="primary" style="flex:1" data-act="export">Export backup</button>
        <button class="secondary" style="flex:1" data-act="import">Import backup</button></div>
        <input type="file" id="importFile" accept="application/json,.json" hidden></div>
      <div class="card"><h3>Install on iPhone</h3><div class="muted">Open this page in Safari, tap the Share button, then “Add to Home Screen”. It will open full screen and work offline, like a regular app.</div></div>
      <div class="card"><button class="danger" data-act="reset">Erase all data</button></div>
      <div class="empty">Version ${APP_VERSION}</div>`;
  },
};

// ---------- actions ----------
function markBackedUp() { S.settings.lastBackup = new Date().toISOString(); delete S.settings.backupSnoozeUntil; save(); render(); }
function findGoal(id) { return S.goals.find(g => g.id === id); }
function goalCard(g) {
  const p = goalProgress(g), [st, stc] = goalStatus(g), dl = daysLeft(g);
  const next = [...(g.milestones || [])].filter(m => !m.done).sort(msSort)[0];
  const ms = g.milestones || [], links = (g.habitIds || '').split(',').filter(Boolean).length;
  const facts = [
    hasMetric(g) ? `📏 ${fmtNum(g.current === '' || g.current == null ? g.startNum : g.current, g.unit)} / ${fmtNum(g.targetNum, g.unit)}` : '',
    ms.length ? `✓ ${ms.filter(m => m.done).length}/${ms.length} milestones` : '',
    links ? `🔁 ${links} habit${links === 1 ? '' : 's'}` : '',
    dl >= 0 ? `⏳ ${dl}d left` : '⏳ past due',
  ].filter(Boolean);
  const simple = !hasMetric(g) && !ms.length;
  if (simple && !g.done) facts.unshift('☑️ One-time goal');
  if (g.done) return `<div class="card goal-card done tap" data-act="openGoal" data-id="${g.id}"><div class="row">
      <button class="check on" data-act="toggleGoal" data-id="${g.id}" aria-label="Mark not done">✓</button>
      <div class="grow"><div class="goal-name">${esc(g.title)}</div><div class="muted">Completed${g.doneDate ? ' ' + fmtDate(g.doneDate) : ''}</div></div></div></div>`;
  return `<div class="card goal-card tap" data-act="openGoal" data-id="${g.id}">
    <div class="row between" style="align-items:flex-start">${simple ? `<button class="check big" data-act="toggleGoal" data-id="${g.id}" aria-label="Mark complete">✓</button>` : ''}<div class="grow"><div class="goal-name">${esc(g.title)}</div>
      ${g.why ? `<div class="muted clamp">${esc(g.why)}</div>` : ''}</div>
      <div style="text-align:right"><div class="pct">${p}%</div><span class="pill ${stc}" style="font-size:11px">${st}</span></div></div>
    ${bar(p)}
    <div class="facts">${facts.map(x => `<span>${x}</span>`).join('')}</div>
    ${next ? `<div class="next row between"><span>Next: ${esc(next.title)}</span>${dueLabel(next)}</div>` : ''}</div>`;
}
function logForm(goalId, entry) {
  const g = findGoal(goalId);
  openForm({
    title: entry ? 'Edit update' : 'Update progress',
    values: entry || { date: dkey(today()), value: g.current === '' || g.current == null ? g.startNum : g.current },
    fields: [
      { name: 'value', label: `Where are you now?${g.unit ? ` (${g.unit})` : ''}`, type: 'number', required: true },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'note', label: 'Note (optional)', placeholder: 'Bonus went to savings' },
    ],
    onSave(d) {
      d.value = +d.value; g.log = g.log || [];
      if (entry) Object.assign(entry, d); else g.log.push({ id: uid(), ...d });
      const latest = [...g.log].sort((a, b) => b.date.localeCompare(a.date))[0];
      g.current = latest ? latest.value : '';
    },
    onDelete: entry ? () => {
      g.log = g.log.filter(x => x !== entry);
      const latest = [...g.log].sort((a, b) => b.date.localeCompare(a.date))[0];
      g.current = latest ? latest.value : '';
    } : null,
  });
}
function goalForm(g) {
  openForm({
    title: g ? 'Edit goal' : 'New goal',
    values: g || { area: 'Health', deadline: `${YEAR}-12-31` },
    fields: [
      { name: 'title', label: 'Goal', placeholder: 'Save $10,000', required: true },
      { name: 'area', label: 'Life area', type: 'select', options: AREAS.map(a => [a, `${AREA_ICONS[a]} ${a}`]) },
      { name: 'why', label: 'Why it matters', type: 'textarea', placeholder: 'What changes if you hit this?' },
      { name: 'deadline', label: 'Deadline', type: 'date' },
      { name: 'targetNum', label: 'Number to hit (optional)', type: 'number', placeholder: '10000' },
      { name: 'unit', label: 'Unit', placeholder: '$, lbs, miles, books' },
      { name: 'startNum', label: 'Starting number', type: 'number', placeholder: '0' },
      { name: 'habitIds', label: 'Habits that drive this goal', type: 'multi', options: S.habits.map(h => [h.id, h.name]), empty: 'Add habits on the Habits tab first.' },
      { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Plan, resources, reminders' },
    ],
    onSave(d) {
      d.startNum = d.startNum === '' ? 0 : +d.startNum;
      d.targetNum = d.targetNum === '' ? '' : +d.targetNum;
      if (g) Object.assign(g, d);
      else { const ng = { id: uid(), milestones: [], log: [], current: '', ...d }; S.goals.push(ng); ui.goalId = ng.id; setTimeout(() => go('goal')); }
    },
    onDelete: g ? () => { S.goals = S.goals.filter(x => x !== g); if (tab === 'goal') tab = 'goals'; } : null,
  });
}
function msForm(goalId, ms) {
  const g = findGoal(goalId);
  openForm({
    title: ms ? 'Edit milestone' : 'New milestone',
    values: ms || {},
    fields: [
      { name: 'title', label: 'Milestone', placeholder: 'Run a 10k race', required: true },
      { name: 'due', label: 'Due date (optional)', type: 'date' },
    ],
    onSave(d) { if (ms) Object.assign(ms, d); else g.milestones.push({ id: uid(), done: false, ...d }); },
    onDelete: ms ? () => { g.milestones = g.milestones.filter(x => x !== ms); } : null,
  });
}
function habitForm(h) {
  openForm({
    title: h ? 'Edit habit' : 'New habit',
    values: h || { target: 7 },
    fields: [
      { name: 'name', label: 'Habit', placeholder: 'Read 20 minutes', required: true },
      { name: 'target', label: 'Days per week', type: 'select', options: [1, 2, 3, 4, 5, 6, 7] },
    ],
    onSave(d) { if (h) Object.assign(h, d); else S.habits.push({ id: uid(), days: {}, ...d }); },
    onDelete: h ? () => { S.habits = S.habits.filter(x => x !== h); } : null,
  });
}
function txForm(type, x) {
  const catOpts = S.budget.categories.map(c => [c.id, c.name]);
  openForm({
    title: x ? 'Edit ' + x.type : (type === 'income' ? 'Add income' : 'Add expense'),
    values: x || { date: dkey(today()), catId: catOpts[0] && catOpts[0][0] },
    fields: [
      { name: 'amount', label: 'Amount ($)', type: 'number', step: '0.01', required: true },
      ...((x ? x.type : type) === 'expense' ? [{ name: 'catId', label: 'Category', type: 'select', options: catOpts }] : []),
      { name: 'note', label: 'Note', placeholder: (x ? x.type : type) === 'income' ? 'Paycheck' : 'Trader Joe\'s' },
      { name: 'date', label: 'Date', type: 'date', required: true },
    ],
    onSave(d) {
      d.amount = Math.abs(parseFloat(d.amount)); if (!d.amount) return false;
      if (x) Object.assign(x, d); else S.budget.tx.push({ id: uid(), type, ...d });
    },
    onDelete: x ? () => { S.budget.tx = S.budget.tx.filter(t => t !== x); } : null,
  });
}
function catForm(c) {
  openForm({
    title: c ? 'Edit category' : 'New category',
    values: c || {},
    fields: [
      { name: 'name', label: 'Category', required: true },
      { name: 'limit', label: 'Monthly limit ($, 0 for none)', type: 'number', step: '1' },
    ],
    onSave(d) { d.limit = +d.limit || 0; if (c) Object.assign(c, d); else S.budget.categories.push({ id: uid(), ...d }); },
    onDelete: c ? () => { S.budget.categories = S.budget.categories.filter(x => x !== c); } : null,
  });
}
function workoutForm(w) {
  openForm({
    title: w ? 'Edit workout' : 'Log workout',
    values: w || { date: dkey(today()), type: 'Strength', minutes: 45 },
    fields: [
      { name: 'type', label: 'Type', type: 'select', options: WORKOUT_TYPES },
      { name: 'minutes', label: 'Minutes', type: 'number', step: '1' },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Squat 3×5 @ 185, felt strong' },
    ],
    onSave(d) { d.minutes = +d.minutes || 0; if (w) Object.assign(w, d); else S.workouts.push({ id: uid(), ...d }); },
    onDelete: w ? () => { S.workouts = S.workouts.filter(x => x !== w); } : null,
  });
}
function bookForm(b) {
  openForm({
    title: b ? 'Edit book' : 'Add book',
    values: b || { status: ui.bookFilter },
    fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'author', label: 'Author' },
      { name: 'status', label: 'Status', type: 'select', options: [['want', 'Want to read'], ['reading', 'Reading'], ['done', 'Finished']] },
      { name: 'finished', label: 'Finished on', type: 'date' },
      { name: 'rating', label: 'Rating', type: 'scale', max: 5 },
      { name: 'notes', label: 'Notes', type: 'textarea' },
    ],
    onSave(d) {
      d.rating = +d.rating || 0;
      if (d.status === 'done' && !d.finished) d.finished = dkey(today());
      if (b) Object.assign(b, d); else S.books.push({ id: uid(), ...d });
    },
    onDelete: b ? () => { S.books = S.books.filter(x => x !== b); } : null,
  });
}
function reviewForm(weekKey) {
  const wk = weekKey || dkey(weekStart(today()));
  const r = S.reviews.find(x => x.week === wk);
  openForm({
    title: `Check-in: week of ${fmtDate(wk)}`,
    values: r || {},
    fields: [
      { name: 'score', label: 'How was this week? (1–10)', type: 'scale', max: 10 },
      { name: 'wins', label: 'Wins', type: 'textarea', placeholder: 'What went well?' },
      { name: 'lessons', label: 'What got in the way?', type: 'textarea' },
      { name: 'focus', label: 'One focus for next week', placeholder: 'Meal prep Sunday' },
    ],
    onSave(d) {
      d.score = +d.score; if (!d.score) { alert('Pick a score from 1 to 10.'); return false; }
      if (r) Object.assign(r, d); else S.reviews.push({ week: wk, ...d });
    },
    onDelete: r ? () => { S.reviews = S.reviews.filter(x => x !== r); } : null,
  });
}

const ACTIONS = {
  calPick: k => { ui.calSel = k; render(); },
  calJump: k => { const d = parseKey(k); ui.calSel = k; ui.month = new Date(d.getFullYear(), d.getMonth(), 1); go('calendar'); },
  calMonth: dir => { ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + +dir, 1); render(); },
  calToday: () => { const t = today(); ui.calSel = dkey(t); ui.month = new Date(t.getFullYear(), t.getMonth(), 1); render(); },
  goto: id => go(id),
  addGoal: () => goalForm(),
  openGoal: id => { ui.goalId = id; go('goal'); },
  toggleGoal: id => { const g = findGoal(id); g.done = !g.done; g.doneDate = g.done ? dkey(today()) : ''; save(); render(); },
  goalFilter: a => { ui.goalFilter = a; render(); },
  logProgress: id => logForm(id),
  editLog: ids => { const [gid, eid] = ids.split('|'); logForm(gid, (findGoal(gid).log || []).find(e => e.id === eid)); },
  editGoal: id => goalForm(findGoal(id)),
  addMs: id => msForm(id),
  editMs: ids => { const [g, m] = ids.split('|'); msForm(g, findGoal(g).milestones.find(x => x.id === m)); },
  toggleMs: ids => { const [g, m] = ids.split('|'); const ms = findGoal(g).milestones.find(x => x.id === m); ms.done = !ms.done; save(); render(); },
  addHabit: () => habitForm(),
  editHabit: id => habitForm(S.habits.find(h => h.id === id)),
  toggleHabit: id => { const h = S.habits.find(x => x.id === id), k = dkey(today()); h.days[k] ? delete h.days[k] : (h.days[k] = true); save(); render(); },
  toggleHabitDay: ids => { const [id, k] = ids.split('|'); const h = S.habits.find(x => x.id === id); h.days[k] ? delete h.days[k] : (h.days[k] = true); save(); render(); },
  habitWeek: dir => { ui.habitWeek = addDays(ui.habitWeek, 7 * +dir); render(); },
  month: dir => { ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + +dir, 1); render(); },
  addTx: type => txForm(type),
  editTx: id => { const x = S.budget.tx.find(t => t.id === id); txForm(x.type, x); },
  addCat: () => catForm(),
  editCat: id => catForm(S.budget.categories.find(c => c.id === id)),
  addWorkout: () => workoutForm(),
  editWorkout: id => workoutForm(S.workouts.find(w => w.id === id)),
  addBook: () => bookForm(),
  editBook: id => bookForm(S.books.find(b => b.id === id)),
  bookFilter: f => { ui.bookFilter = f; render(); },
  bookStart: id => { S.books.find(b => b.id === id).status = 'reading'; save(); render(); },
  bookFinish: id => { const b = S.books.find(x => x.id === id); b.status = 'done'; b.finished = dkey(today()); save(); bookForm(b); },
  review: wk => reviewForm(wk),
  journal: k => journalForm(k),
  quickMood: v => { journalForm(dkey(today())); const b = modal.querySelector(`.scale[data-for="mood"] button[data-v="${v}"]`); if (b) b.click(); },
  editTargets: () => openForm({
    title: 'Yearly targets', values: S.settings,
    fields: [
      { name: 'bookGoal', label: `Books to read in ${YEAR}`, type: 'number', step: '1' },
      { name: 'workoutsPerWeek', label: 'Workouts per week', type: 'number', step: '1' },
    ],
    onSave(d) { S.settings.bookGoal = +d.bookGoal || 0; S.settings.workoutsPerWeek = +d.workoutsPerWeek || 0; },
  }),
  snoozeBackup: () => { S.settings.backupSnoozeUntil = new Date(Date.now() + 2 * 864e5).toISOString(); save(); render(); },
  async export() {
    const name = `lifeos-backup-${dkey(today())}.json`;
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Life OS backup' }); markBackedUp(); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); markBackedUp();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import() {
    const input = document.getElementById('importFile');
    input.onchange = async () => {
      const f = input.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data || !Array.isArray(data.goals)) throw new Error('Not a Life OS backup');
        if (!confirm('Replace everything on this phone with this backup?')) return;
        S = Object.assign(defaults(), data); save(); go('home');
      } catch (e) { alert('Could not import: ' + e.message); }
    };
    input.click();
  },
  reset() {
    if (!confirm('Erase ALL goals, habits, money, workouts, books and check-ins on this phone?')) return;
    S = defaults(); save(); go('home');
  },
};

// ---------- boot ----------
// iOS ignores some zoom settings, so block pinch zoom directly (double-tap zoom is off via touch-action in the CSS).
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
render();
// Re-render when returning to the app (e.g. a new day began while it sat in the background).
document.addEventListener('visibilitychange', () => { if (!document.hidden && !modal.open) render(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // When a new version takes over, reload once so the new code is used right away.
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded && !modal.open) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    r.update();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update(); });
  });
}
// Ask the browser not to evict our data.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
