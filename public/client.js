// Browser side. It never decides game outcomes — it just shows the state the
// server sends and turns your clicks into actions for the server to check.

import { WIDTH, HEIGHT, project, TERRITORIES, TERRITORY_IDS, NEIGHBORS, CONTINENTS, GROUPS, WATER, EDGES } from './map.js';

const app = document.getElementById('app');
const COLORS = ['#8c2f2f', '#2f4a6d', '#3f6b3f', '#a8822a', '#6b4a73', '#3e3e3e'];
const CARD_SYM = { infantry: '♟', cavalry: '♞', artillery: '✹', wild: '✦' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const room = (location.pathname.match(/^\/g\/([A-Za-z0-9]+)/) || [])[1]?.toUpperCase();
const tokenKey = `warroom:${room}`;
let token = room ? localStorage.getItem(tokenKey) : null;
let S = null;          // latest state from the server
let es = null;         // the live connection (EventSource)

// Things only this browser cares about (your in-progress choices).
const ui = { draft: {}, step: 1, sel: null, target: null, cards: new Set(), dice: 3, count: null, moveCount: null, confirmSkip: false, screen: null };

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await r.json().catch(() => ({ error: 'Network error' }));
  if (!r.ok || data.error) { toast(data.error || 'Something went wrong'); throw new Error(data.error); }
  return data;
}
const act = (a) => api('/api/action', { room, token, ...a });

// ---------- Home page ----------
function renderHome() {
  app.innerHTML = `<div class="narrow card">
    <h1>Gather your generals.</h1>
    <p class="muted">Start a game, send the link to your friends, and press <em>Begin</em> when everyone's in.
    Classic rules · 2–6 players · no accounts, no ads.</p>
    <button class="btn" id="create">Create a new game</button></div>`;
  document.getElementById('create').onclick = async () => {
    const { room } = await api('/api/create');
    location.href = `/g/${room}`;
  };
}

// ---------- Live connection ----------
function connect() {
  es?.close();
  es = new EventSource(`/api/events?room=${room}&token=${token || ''}`);
  es.onmessage = (e) => { S = JSON.parse(e.data); render(); };
  es.onerror = () => { if (!S) app.innerHTML = `<div class="narrow card"><h2>Game not found</h2><p>This link may have expired. <a href="/">Start a new game</a>.</p></div>`; };
}

const me = () => S.players.find((p) => p.id === S.you);
const cur = () => S.players[S.turn];
const pById = (id) => S.players.find((p) => p.id === id);
const myTurn = () => S.status === 'playing' && cur()?.id === S.you;

function render() {
  if (!S) return;
  const screen = S.status === 'lobby' ? (me() ? 'lobby' : 'join') : (me() ? 'board' : 'spectate');
  if (screen === 'lobby') renderLobby();
  else if (screen === 'join') renderJoin(false);
  else renderBoard(screen === 'spectate');
  ui.screen = screen;
}

// ---------- Join + lobby ----------
function renderJoin(started) {
  app.innerHTML = `<div class="narrow card">
    <h2>${started ? 'Game in progress' : 'Join the war'}</h2>
    <p class="muted">${started ? 'Already playing in this game? Enter your nickname to rejoin.' : 'Pick a nickname to join this game.'}</p>
    <form class="row" id="jf"><input type="text" id="nick" maxlength="20" placeholder="Nickname" autocomplete="off" required style="flex:1">
    <button class="btn">${started ? 'Rejoin' : 'Join'}</button></form>
    ${S.players.length ? `<h3>In this game</h3><ul class="plist">${S.players.map((p) => `<li><span class="swatch" style="background:${p.color}"></span>${esc(p.name)}</li>`).join('')}</ul>` : ''}
  </div>`;
  const nick = document.getElementById('nick');
  nick.value = renderJoin.typed ?? localStorage.getItem('warroom:nick') ?? '';
  nick.oninput = () => (renderJoin.typed = nick.value);
  nick.focus();
  document.getElementById('jf').onsubmit = async (e) => {
    e.preventDefault();
    const name = nick.value.trim();
    const { token: t } = await api('/api/join', { room, name });
    token = t; localStorage.setItem(tokenKey, t); localStorage.setItem('warroom:nick', name);
    connect();
  };
}

function renderLobby() {
  const host = S.hostId === S.you;
  const link = `${location.origin}/g/${room}`;
  const taken = new Set(S.players.map((p) => p.color));
  app.innerHTML = `<div class="narrow card">
    <h2>Lobby · ${esc(room)}</h2>
    <p class="muted">Send this link to your friends:</p>
    <div class="invite"><input type="text" readonly value="${link}" id="link"><button class="btn ghost" id="copy">Copy</button></div>
    <h3>Generals (${S.players.length}/6)</h3>
    <ul class="plist">${S.players.map((p) => `<li><span class="swatch" style="background:${p.color}"></span>
      <span style="flex:1">${esc(p.name)}${p.id === S.you ? ' <span class="muted">(you)</span>' : ''}</span>
      ${p.id === S.hostId ? '<span class="tag">host</span>' : ''}<span class="dot ${p.connected ? '' : 'off'}" title="${p.connected ? 'online' : 'offline'}"></span></li>`).join('')}</ul>
    <h3>Your color</h3>
    <div class="swatches">${COLORS.map((c) => `<button data-color="${c}" style="background:${c}" class="${me().color === c ? 'on' : ''}" ${taken.has(c) && me().color !== c ? 'disabled' : ''} aria-label="color"></button>`).join('')}</div>
    <p style="margin-top:18px">${host
      ? `<button class="btn" id="start" ${S.players.length < 2 ? 'disabled' : ''}>Begin the game</button> <span class="muted">${S.players.length < 2 ? 'Waiting for at least one more player…' : ''}</span>`
      : '<span class="muted">Waiting for the host to begin…</span>'}</p>
  </div>`;
  document.getElementById('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { document.getElementById('link').select(); }
  };
  app.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => act({ type: 'color', color: b.dataset.color })));
  if (host) document.getElementById('start').onclick = () => act({ type: 'start' });
}

// ---------- The map (built once, then updated) ----------
let mapEl = null;
function pts(poly) { return poly.map((ll) => project(ll).join(',')).join(' '); }

// Split a group's area between its territories: each point goes to the nearest
// army marker (a "Voronoi" diagram), then the coastline clips it.
function clipHalfPlane(poly, nx, ny, c) { // keep points with nx*x + ny*y <= c
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const pIn = nx * P[0] + ny * P[1] <= c, qIn = nx * Q[0] + ny * Q[1] <= c;
    if (pIn) out.push(P);
    if (pIn !== qIn) {
      const t = (c - nx * P[0] - ny * P[1]) / (nx * (Q[0] - P[0]) + ny * (Q[1] - P[1]));
      out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
    }
  }
  return out;
}

function buildMap() {
  let defs = '', cells = '', coast = '', land = '';
  GROUPS.forEach((g, gi) => {
    const polys = g.polys.map((p) => `<polygon points="${pts(p)}"/>`).join('');
    defs += `<clipPath id="cg${gi}">${polys}</clipPath>`;
    land += polys; coast += polys;
    const all = g.polys.flat().map(project);
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const box = [[Math.min(...xs) - 5, Math.min(...ys) - 5], [Math.max(...xs) + 5, Math.min(...ys) - 5], [Math.max(...xs) + 5, Math.max(...ys) + 5], [Math.min(...xs) - 5, Math.max(...ys) + 5]];
    for (const id of g.ids) {
      const [sx, sy] = TERRITORIES[id].xy; let cell = box;
      for (const o of g.ids) if (o !== id) {
        const [ox, oy] = TERRITORIES[o].xy;
        cell = clipHalfPlane(cell, ox - sx, oy - sy, (ox * ox + oy * oy - sx * sx - sy * sy) / 2);
      }
      const t = TERRITORIES[id];
      cells += `<path class="cell" data-t="${id}" clip-path="url(#cg${gi})" d="M${cell.map((p) => p.map((n) => n.toFixed(1)).join(',')).join('L')}Z"><title>${t.name} · ${CONTINENTS[t.continent].name}</title></path>`;
    }
  });
  let grat = '';
  for (let lon = -165; lon <= 190; lon += 15) { const [x] = project([lon, 0]); grat += `M${x},0V${HEIGHT}`; }
  for (let lat = 75; lat >= -55; lat -= 15) { const [, y] = project([0, lat]); grat += `M0,${y}H${WIDTH}`; }

  // Sea lanes: borders between territories that don't share land.
  const groupOf = {}; GROUPS.forEach((g, i) => g.ids.forEach((id) => (groupOf[id] = i)));
  let lanes = '';
  for (const [a, b] of EDGES) if (groupOf[a] !== groupOf[b]) {
    const [ax, ay] = TERRITORIES[a].xy, [bx, by] = TERRITORIES[b].xy;
    if (Math.abs(ax - bx) > WIDTH / 2) { // Alaska–Kamchatka wraps around the world
      const [l, r] = ax < bx ? [[ax, ay], [bx, by]] : [[bx, by], [ax, ay]];
      lanes += `M${l[0]},${l[1]}L0,${(l[1] + r[1]) / 2}M${r[0]},${r[1]}L${WIDTH},${(l[1] + r[1]) / 2}`;
    } else lanes += `M${ax},${ay}L${bx},${by}`;
  }

  const tokens = TERRITORY_IDS.map((id) => {
    const [x, y] = TERRITORIES[id].xy;
    return `<text class="tlabel" x="${x}" y="${y + 20}">${TERRITORIES[id].name}</text>
      <g class="token" data-tok="${id}" transform="translate(${x},${y})"><circle r="11"/><text>1</text></g>
      <text class="draft" data-draft="${id}" x="${x + 14}" y="${y - 10}"></text>`;
  }).join('');

  const [cx, cy] = [60, 600];
  return `<svg class="map" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>${defs}
      <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .35  0 0 0 0 .3  0 0 0 0 .22  0 0 0 .09 0"/></filter>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="#c9cfc3"/>
    <path class="grat" d="${grat}"/>
    <g fill="#efe6cb">${land}</g>
    <g id="cells">${cells}</g>
    <g fill="#c9cfc3" stroke="#3d3426" stroke-width="1">${WATER.map((w) => `<polygon points="${pts(w)}"/>`).join('')}</g>
    <g class="coast">${coast}</g>
    <path class="lane" d="${lanes}"/>
    <g>${tokens}</g>
    <g transform="translate(${cx},${cy})">
      <circle r="34" fill="none" stroke="#3d3426" stroke-width=".8"/><circle r="28" fill="none" stroke="#3d3426" stroke-width=".4"/>
      <path d="M0,-40L6,0L0,40L-6,0Z" fill="#3d3426" opacity=".85"/><path d="M-40,0L0,-5L40,0L0,5Z" fill="#3d3426" opacity=".5"/>
      <text x="0" y="-45" text-anchor="middle" class="cartouche">N</text>
    </g>
    <text x="${WIDTH - 24}" y="${HEIGHT - 20}" text-anchor="end" class="cartouche-title">WAR ROOM</text>
    <rect width="${WIDTH}" height="${HEIGHT}" filter="url(#paper)" pointer-events="none"/>
  </svg>`;
}

// ---------- What can be clicked right now ----------
function placementTotal() {
  if (S.status === 'setup' && !me().ready) return me().setupLeft;
  if (myTurn() && (S.phase === 'reinforce' || S.reinforcements > 0)) return S.reinforcements;
  return null;
}
const draftSum = () => Object.values(ui.draft).reduce((a, b) => a + b, 0);
const own = (t) => S.territories[t].owner === S.you;
const armies = (t) => S.territories[t].armies;

function reachable(from) { // territories you could fortify to
  const seen = new Set([from]); const q = [from];
  while (q.length) { const t = q.shift(); for (const n of NEIGHBORS[t]) if (!seen.has(n) && own(n)) { seen.add(n); q.push(n); } }
  seen.delete(from); return seen;
}

function clickable(t) {
  if (placementTotal() !== null) return own(t);
  if (!myTurn() || S.pendingMove) return false;
  if (S.phase === 'attack') {
    if (ui.sel && !own(t) && NEIGHBORS[ui.sel].includes(t)) return true;
    return own(t) && armies(t) > 1 && NEIGHBORS[t].some((n) => !own(n));
  }
  if (S.phase === 'fortify') {
    if (ui.sel && own(t) && reachable(ui.sel).has(t)) return true;
    return own(t) && armies(t) > 1 && reachable(t).size > 0;
  }
  return false;
}

function onMapClick(e) {
  const el = e.target.closest('[data-t]'); if (!el || !S) return;
  const t = el.dataset.t;
  if (!clickable(t)) return;
  const total = placementTotal();
  if (total !== null) {
    const left = total - draftSum();
    const remove = e.shiftKey || e.type === 'contextmenu';
    if (remove) { if (ui.draft[t]) { ui.draft[t]--; if (!ui.draft[t]) delete ui.draft[t]; } }
    else if (left > 0) ui.draft[t] = (ui.draft[t] || 0) + Math.min(ui.step === 'all' ? left : ui.step, left);
    return render();
  }
  if (S.phase === 'attack') {
    if (own(t)) { ui.sel = ui.sel === t ? null : t; ui.target = null; }
    else ui.target = t;
  } else if (S.phase === 'fortify') {
    if (ui.sel && t !== ui.sel && reachable(ui.sel).has(t)) { ui.target = t; ui.count = armies(ui.sel) - 1; }
    else { ui.sel = ui.sel === t ? null : t; ui.target = null; }
  }
  render();
}

function updateMap() {
  const highlight = new Set();
  if (ui.sel && S.phase === 'attack') NEIGHBORS[ui.sel].filter((n) => !own(n)).forEach((n) => highlight.add(n));
  if (ui.sel && S.phase === 'fortify') reachable(ui.sel).forEach((n) => highlight.add(n));
  const lb = S.lastBattle;
  for (const id of TERRITORY_IDS) {
    const { owner, armies: n } = S.territories[id];
    const color = pById(owner)?.color || '#999';
    const cell = mapEl.querySelector(`[data-t="${id}"]`);
    cell.setAttribute('fill', color);
    cell.classList.toggle('can', clickable(id));
    cell.classList.toggle('sel', ui.sel === id);
    cell.classList.toggle('target', ui.target === id || (!ui.target && highlight.has(id)));
    const tok = mapEl.querySelector(`[data-tok="${id}"]`);
    tok.querySelector('circle').setAttribute('stroke', color);
    tok.querySelector('text').textContent = n;
    mapEl.querySelector(`[data-draft="${id}"]`).textContent = ui.draft[id] ? `+${ui.draft[id]}` : '';
  }
  if (lb && !ui.sel && !myTurn()) { // show other players where the fighting was
    mapEl.querySelector(`[data-t="${lb.to}"]`).classList.add('target');
  }
}

// ---------- Sidebar ----------
function dice(list, cls) { return list.map((d) => `<span class="die ${cls}">${d}</span>`).join(''); }

function battleHtml() {
  const b = S.lastBattle; if (!b) return '';
  const A = pById(b.attacker), D = pById(b.defender);
  return `<div class="card"><h2>Last battle</h2>
    <div class="muted" style="font-size:13px">${esc(TERRITORIES[b.from].name)} → ${esc(TERRITORIES[b.to].name)}${b.rounds > 1 ? ` · blitz, ${b.rounds} rounds` : ''}</div>
    <div class="row" style="margin:6px 0"><div class="dice" title="${esc(A?.name)}">${dice(b.att, 'a')}</div><span class="muted">vs</span><div class="dice" title="${esc(D?.name)}">${dice(b.def, 'd')}</div></div>
    <div style="font-size:14px">${esc(A?.name)} lost ${b.aLoss}, ${esc(D?.name)} lost ${b.dLoss}.${b.conquered ? ` <strong>${esc(TERRITORIES[b.to].name)} captured.</strong>` : ''}</div></div>`;
}

function cardsHtml() {
  const mine = me()?.cards || [];
  if (!mine.length) return '';
  const canTrade = myTurn() && (S.phase === 'reinforce' || S.mustTrade);
  const forced = mine.length >= 5 && canTrade;
  return `<div class="card"><h2>Your cards</h2>
    ${forced ? '<p style="margin:0 0 8px;color:var(--accent)">You hold 5 or more cards — trade a set before placing.</p>' : ''}
    <div class="cards">${mine.map((c) => `<div class="rcard ${ui.cards.has(c.id) ? 'on' : ''}" data-card="${c.id}">
      <span>${c.territory ? esc(TERRITORIES[c.territory].name) : 'Wild'}</span><span class="sym">${CARD_SYM[c.type]}</span><span class="type">${c.type}</span></div>`).join('')}</div>
    ${canTrade ? `<p class="row" style="margin:10px 0 0"><button class="btn small" data-act="trade" ${ui.cards.size === 3 ? '' : 'disabled'}>Trade set for ${S.nextTradeValue}</button>
      <span class="muted" style="font-size:13px">3 alike, 1 of each, or any with a wild</span></p>` : `<p class="muted" style="font-size:13px;margin:8px 0 0">Next set is worth ${S.nextTradeValue}. Trade during your reinforcement phase.</p>`}
  </div>`;
}

function controlsHtml() {
  const total = placementTotal();
  if (S.status === 'over') return '';
  if (S.status === 'setup') {
    if (total === null) return `<div class="card"><p style="margin:0">Your armies are placed. Waiting for: ${S.players.filter((p) => !p.ready).map((p) => esc(p.name)).join(', ')}.</p></div>`;
  }
  if (total !== null) {
    const left = total - draftSum();
    const blocked = (me().cards.length >= 5);
    return `<div class="card"><h2>${S.status === 'setup' ? 'Place starting armies' : 'Reinforce'}</h2>
      <p style="margin:0 0 8px"><strong style="font-size:20px">${left}</strong> of ${total} left to place. Click your territories to add armies <span class="muted">(shift-click removes one)</span>.</p>
      <div class="row" style="margin-bottom:10px"><span class="muted">Per click:</span><div class="chips">${[1, 5, 'all'].map((s) => `<button data-step="${s}" class="${ui.step === s ? 'on' : ''}">${s === 'all' ? 'All' : s}</button>`).join('')}</div></div>
      <div class="row"><button class="btn" data-act="place" ${left === 0 && !blocked ? '' : 'disabled'}>Confirm placement</button><button class="btn ghost" data-act="reset">Reset</button></div></div>`;
  }
  if (!myTurn()) return '';
  if (S.pendingMove) {
    const m = S.pendingMove; const v = ui.moveCount ?? m.max;
    return `<div class="card"><h2>Advance</h2><p style="margin:0 0 6px">Move extra armies from ${esc(TERRITORIES[m.from].name)} into ${esc(TERRITORIES[m.to].name)}?</p>
      <input type="range" min="0" max="${m.max}" value="${v}" data-range="move"><p class="row" style="justify-content:space-between;margin:6px 0 0"><span><strong>${v}</strong> more</span><button class="btn" data-act="move">Move</button></p></div>`;
  }
  if (S.phase === 'attack') {
    let body;
    if (!ui.sel) body = '<p style="margin:0">Choose one of your territories (2+ armies) to attack from, or end your attacks.</p>';
    else if (!ui.target) body = `<p style="margin:0">Attacking from <strong>${esc(TERRITORIES[ui.sel].name)}</strong>. Now choose an enemy neighbor.</p>`;
    else {
      const maxD = Math.min(3, armies(ui.sel) - 1);
      const d = Math.min(ui.dice, maxD);
      body = `<p style="margin:0 0 8px"><strong>${esc(TERRITORIES[ui.sel].name)}</strong> (${armies(ui.sel)}) → <strong>${esc(TERRITORIES[ui.target].name)}</strong> (${armies(ui.target)})</p>
        <div class="row" style="margin-bottom:8px"><span class="muted">Dice:</span><div class="chips">${[1, 2, 3].map((n) => `<button data-dice="${n}" class="${d === n ? 'on' : ''}" ${n > maxD ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>
        <div class="row"><button class="btn danger" data-act="attack">Roll</button><button class="btn" data-act="blitz" title="Keep attacking until you win or run out">Blitz</button><button class="btn ghost" data-act="cancel">Cancel</button></div>`;
    }
    return `<div class="card"><h2>Attack</h2>${body}<p style="margin:12px 0 0"><button class="btn ghost" data-act="end_attack">End attacks → Fortify</button></p></div>`;
  }
  if (S.phase === 'fortify') {
    let body;
    if (!ui.sel) body = '<p style="margin:0">Optionally move armies once between two connected territories of yours.</p>';
    else if (!ui.target) body = `<p style="margin:0">Moving from <strong>${esc(TERRITORIES[ui.sel].name)}</strong>. Choose a connected territory.</p>`;
    else {
      const max = armies(ui.sel) - 1; const v = Math.min(ui.count ?? max, max);
      body = `<p style="margin:0 0 6px">${esc(TERRITORIES[ui.sel].name)} → ${esc(TERRITORIES[ui.target].name)}</p>
        <input type="range" min="1" max="${max}" value="${v}" data-range="count"><p class="row" style="justify-content:space-between;margin:6px 0 0"><span><strong>${v}</strong> armies</span><button class="btn" data-act="fortify">Move &amp; end turn</button></p>`;
    }
    return `<div class="card"><h2>Fortify</h2>${body}<p style="margin:12px 0 0"><button class="btn ghost" data-act="end_turn">End turn without moving</button></p></div>`;
  }
  return '';
}

// ---------- Briefing: what just happened, and what to do now ----------
const tname = (t) => TERRITORIES[t].name;
const who = (id) => (id === S.you ? 'you' : esc(pById(id)?.name ?? '?'));
function listNames(ids) {
  const names = ids.map((t) => esc(tname(t)));
  if (names.length <= 3) return names.join(names.length === 2 ? ' and ' : ', ').replace(/, ([^,]*)$/, ', and $1');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

// One plain sentence describing a turn (finished or in progress).
function turnSummary(st, inProgress) {
  if (!st) return '';
  const p = pById(st.player); if (!p) return '';
  const subj = st.player === S.you ? 'You' : esc(p.name);
  if (st.skipped) return `${subj} ${st.player === S.you ? 'were' : 'was'} skipped by the host.`;
  const parts = [];
  if (!inProgress) parts.push(`placed ${st.placed}${st.traded ? ` (incl. ${st.traded} from cards)` : ''}`);
  if (st.captured.length) {
    const fromMe = st.captured.filter((c) => c.from === S.you).map((c) => c.t);
    const others = st.captured.filter((c) => c.from !== S.you).map((c) => c.t);
    if (fromMe.length) parts.push(`took ${listNames(fromMe)} from you`);
    if (others.length) parts.push(`${fromMe.length ? 'and ' : ''}captured ${listNames(others)}`);
  } else if (st.killed + st.lost > 0) parts.push(`attacked but took nothing`);
  else if (!inProgress) parts.push(`didn't attack`);
  if (st.killed + st.lost > 0) parts.push(`(destroyed ${st.killed}, lost ${st.lost})`);
  if (st.eliminated.length) parts.push(`— and knocked out ${st.eliminated.map(who).join(' and ')}!`);
  if (!inProgress && st.moved) parts.push(`then moved ${st.moved.n} to ${esc(tname(st.moved.to))}`);
  if (!inProgress && st.card) parts.push('and earned a card');
  if (!parts.length) return '';
  return `${subj} ${parts.join(', ').replace(/, \(/g, ' (').replace(/, —/g, ' —').replace(/, and /g, ' and ')}.`;
}

// The single most useful instruction for this moment.
function nextStep() {
  if (S.status === 'over') return '';
  if (!me()) return '';
  if (S.status === 'setup') {
    const waiting = S.players.filter((p) => !p.ready);
    if (!me().ready) {
      const left = me().setupLeft - draftSum();
      return left > 0 ? `Place <b>${left}</b> more starting ${left === 1 ? 'army' : 'armies'} on your territories.` : 'All placed — click <b>Confirm placement</b>.';
    }
    return `Waiting for ${waiting.map((p) => esc(p.name)).join(', ')} to finish placing.`;
  }
  if (!myTurn()) {
    const order = []; for (let i = 1; i < S.players.length; i++) { const p = S.players[(S.turn + i) % S.players.length]; if (!p.eliminated) order.push(p); }
    const pos = order.findIndex((p) => p.id === S.you);
    const verb = { reinforce: 'reinforcing', attack: 'attacking', fortify: 'fortifying' }[S.phase];
    return `Waiting on ${esc(cur().name)} (${verb}). ${me()?.eliminated ? '' : pos === 0 ? "<b>You're up next.</b>" : pos > 0 ? `You're ${pos + 1} turns away.` : ''}`;
  }
  const total = placementTotal();
  if (S.mustTrade) return "You took a player's cards — <b>trade a set</b> before going on.";
  if (total !== null) {
    if (me().cards.length >= 5) return 'You hold 5+ cards — <b>trade a set</b> first (under Your cards).';
    const left = total - draftSum();
    const canTrade = me().cards.length >= 3 && S.phase === 'reinforce';
    return left > 0 ? `Place <b>${left}</b> more ${left === 1 ? 'army' : 'armies'} on your territories${canTrade ? ' (you can also trade cards for more)' : ''}.` : 'All placed — click <b>Confirm placement</b>.';
  }
  if (S.pendingMove) return `You captured ${esc(tname(S.pendingMove.to))}! Choose how many extra armies to move in, then <b>Move</b>.`;
  if (S.phase === 'attack') {
    if (!ui.sel) return 'Pick one of your territories with 2+ armies to attack from — or <b>End attacks</b>.';
    if (!ui.target) return `Pick an outlined enemy next to ${esc(tname(ui.sel))}.`;
    return '<b>Roll</b> for one round or <b>Blitz</b> to fight it out — or Cancel.';
  }
  if (S.phase === 'fortify') {
    if (!ui.sel) return 'Optional: move armies once between connected territories — or <b>End turn</b>.';
    if (!ui.target) return `Pick an outlined territory to move into from ${esc(tname(ui.sel))}.`;
    return 'Set the number of armies, then <b>Move &amp; end turn</b>.';
  }
  return '';
}

function statusHtml() {
  if (S.status === 'over') return '';
  const header = S.status === 'setup'
    ? '<div class="who">Deployment</div><div class="phase">everyone places starting armies</div>'
    : `<div class="who">${myTurn() ? 'Your turn' : `${esc(cur().name)}'s turn`}</div><div class="phase">${{ reinforce: 'reinforcing', attack: 'attacking', fortify: 'fortifying' }[S.phase]}</div>`;
  const step = nextStep();
  const last = S.lastTurn && turnSummary(S.lastTurn, false);
  const sofar = S.status === 'playing' && !myTurn() && turnSummary(S.turnStats, true);
  return `<div class="card status" style="border-left-color:${S.status === 'playing' ? cur().color : 'var(--ink)'}">${header}
    ${step ? `<div class="now${myTurn() || (S.status === 'setup' && !me()?.ready) ? ' act' : ''}">${step}</div>` : ''}
    ${sofar ? `<div class="brief"><span class="lbl">So far</span> ${sofar}</div>` : ''}
    ${last ? `<div class="brief"><span class="lbl">Last turn</span> ${last}</div>` : ''}</div>`;
}

function playersHtml() {
  return `<div class="card"><h2>Generals</h2><table class="players"><tbody>${S.players.map((p, i) => `
    <tr class="${S.status === 'playing' && i === S.turn ? 'cur' : ''} ${p.eliminated ? 'out' : ''}">
      <td><span class="swatch" style="background:${p.color}"></span></td>
      <td style="width:100%">${esc(p.name)}${p.id === S.you ? ' <span class="muted">(you)</span>' : ''}${p.id === S.hostId ? ' <span class="tag">host</span>' : ''}
        ${S.status === 'setup' ? `<span class="muted" style="font-size:12px"> · ${p.ready ? 'ready' : 'placing'}</span>` : ''}</td>
      <td class="num" title="territories">${p.territories}</td><td class="num" title="armies">${p.armies}</td><td class="num" title="cards">${p.cardCount}</td>
      <td><span class="dot ${p.connected ? '' : 'off'}" title="${p.connected ? 'online' : 'offline'}"></span></td></tr>`).join('')}</tbody></table>
    <div class="muted" style="font-size:12px;margin-top:4px">territories · armies · cards</div></div>`;
}

function legendHtml() {
  const rows = Object.entries(CONTINENTS).map(([cid, c]) => {
    const ids = TERRITORY_IDS.filter((t) => TERRITORIES[t].continent === cid);
    const owners = new Set(ids.map((t) => S.territories[t].owner));
    const holder = owners.size === 1 ? pById([...owners][0]) : null;
    return `<tr><td>${holder ? `<span class="swatch" style="background:${holder.color}"></span>` : '<span class="swatch" style="background:transparent"></span>'}</td><td style="width:100%">${c.name}</td><td class="num">+${c.bonus}</td></tr>`;
  }).join('');
  return `<div class="card"><h2>Continent bonuses</h2><table class="legend"><tbody>${rows}</tbody></table></div>`;
}

function hostHtml() {
  if (S.hostId !== S.you || S.status === 'over') return '';
  const what = S.status === 'setup' ? 'Auto-place for players still deploying' : (cur()?.id !== S.you ? `Skip ${esc(cur().name)}'s turn` : null);
  if (!what) return '';
  return `<div class="card"><h2>Host</h2><button class="btn ghost small" data-act="skip">${ui.confirmSkip ? 'Click again to confirm' : what}</button>
    <div class="muted" style="font-size:12px;margin-top:4px">For when someone steps away.</div></div>`;
}

function renderBoard(spectating) {
  if (ui.screen !== 'board' && ui.screen !== 'spectate' || !document.getElementById('mapslot')) {
    app.innerHTML = `<div id="bannerslot"></div><div class="board"><div><div class="mapwrap" id="mapslot">${buildMap()}</div>
      <div id="joinslot"></div></div><div class="side" id="side"></div></div>`;
    mapEl = app.querySelector('svg.map');
    mapEl.addEventListener('click', onMapClick);
    mapEl.addEventListener('contextmenu', (e) => { if (placementTotal() !== null) { e.preventDefault(); onMapClick(e); } });
    document.getElementById('side').addEventListener('click', onSideClick);
    document.getElementById('side').addEventListener('input', onSideInput);
  }
  // Reset local choices that no longer make sense.
  if (placementTotal() === null) ui.draft = {};
  if (!myTurn() || (S.phase !== 'attack' && S.phase !== 'fortify')) { ui.sel = null; ui.target = null; }
  if (ui.sel && !own(ui.sel)) { ui.sel = null; ui.target = null; }
  if (ui.target && S.phase === 'attack' && own(ui.target)) ui.target = null;
  if (ui.sel && armies(ui.sel) < 2) { ui.sel = null; ui.target = null; }
  if (!S.pendingMove) ui.moveCount = null;
  const myCards = new Set((me()?.cards || []).map((c) => c.id));
  for (const id of ui.cards) if (!myCards.has(id)) ui.cards.delete(id);

  const winner = S.winner && pById(S.winner);
  document.getElementById('bannerslot').innerHTML = winner
    ? `<div class="banner"><h1>${winner.id === S.you ? 'You have conquered the world.' : `${esc(winner.name)} has conquered the world.`}</h1><p class="muted" style="margin:6px 0 10px">Well fought, generals.</p><a class="btn" href="/">Start a new game</a></div>` : '';
  if (spectating && !document.getElementById('jf')) {
    document.getElementById('joinslot').innerHTML = `<div class="card" style="margin-top:12px"><h2>Watching</h2><p class="muted" style="margin:0 0 8px">Already a player in this game? Enter your nickname to rejoin.</p>
      <form class="row" id="jf"><input type="text" id="nick" maxlength="20" placeholder="Nickname" style="flex:1"><button class="btn">Rejoin</button></form></div>`;
    document.getElementById('jf').onsubmit = async (e) => {
      e.preventDefault();
      const name = document.getElementById('nick').value.trim();
      const { token: t } = await api('/api/join', { room, name });
      token = t; localStorage.setItem(tokenKey, t); connect();
    };
  } else if (!spectating) document.getElementById('joinslot').innerHTML = '';

  document.title = S.status === 'over' ? 'War Room — game over' : (myTurn() || (S.status === 'setup' && me() && !me().ready)) ? '● Your move — War Room' : 'War Room';
  updateMap();
  document.getElementById('side').innerHTML = statusHtml() + (spectating ? '' : controlsHtml()) + battleHtml() + (spectating ? '' : cardsHtml())
    + playersHtml() + legendHtml() + (spectating ? '' : hostHtml())
    + `<div class="card"><h2>Dispatches</h2><ul class="log">${S.log.slice().reverse().map((l) => `<li>${esc(l.text)}</li>`).join('')}</ul></div>`;
}

async function onSideClick(e) {
  const b = e.target.closest('button, [data-card]'); if (!b) return;
  if (b.dataset.step) { ui.step = b.dataset.step === 'all' ? 'all' : Number(b.dataset.step); return render(); }
  if (b.dataset.dice) { ui.dice = Number(b.dataset.dice); return render(); }
  if (b.dataset.card) {
    const id = b.dataset.card;
    if (ui.cards.has(id)) ui.cards.delete(id); else if (ui.cards.size < 3) ui.cards.add(id);
    return render();
  }
  const a = b.dataset.act; if (!a) return;
  try {
    if (a === 'reset') { ui.draft = {}; return render(); }
    if (a === 'cancel') { ui.sel = null; ui.target = null; return render(); }
    if (a === 'place') {
      const placements = { ...ui.draft };
      await act(S.status === 'setup' ? { type: 'setup', placements } : { type: 'reinforce', placements });
      ui.draft = {};
    }
    if (a === 'trade') { await act({ type: 'trade', cards: [...ui.cards] }); ui.cards.clear(); }
    if (a === 'attack' || a === 'blitz') await act({ type: 'attack', from: ui.sel, to: ui.target, dice: Math.min(ui.dice, 3), blitz: a === 'blitz' });
    if (a === 'move') { await act({ type: 'move', count: ui.moveCount ?? S.pendingMove.max }); }
    if (a === 'end_attack') { ui.sel = null; ui.target = null; await act({ type: 'end_attack' }); }
    if (a === 'fortify') { await act({ type: 'fortify', from: ui.sel, to: ui.target, count: Math.min(ui.count, armies(ui.sel) - 1) }); ui.sel = ui.target = null; }
    if (a === 'end_turn') await act({ type: 'end_turn' });
    if (a === 'skip') {
      if (!ui.confirmSkip) { ui.confirmSkip = true; setTimeout(() => { ui.confirmSkip = false; render(); }, 4000); return render(); }
      ui.confirmSkip = false; await act({ type: 'skip' });
    }
  } catch { /* the toast already explained the problem */ }
}

function onSideInput(e) {
  const r = e.target.dataset.range; if (!r) return;
  const v = Number(e.target.value);
  if (r === 'move') ui.moveCount = v; else ui.count = v;
  e.target.nextElementSibling.querySelector('strong').textContent = v;
}

if (room) {
  connect();
  setInterval(() => fetch('/api/ping').catch(() => {}), 4 * 60 * 1000); // keep the host awake mid-game
} else renderHome();
