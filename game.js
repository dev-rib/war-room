// The rules engine. Every move a player makes goes through applyAction(),
// which either changes the game state or throws an Error explaining why not.
// The server is the only place dice are rolled, so nobody can cheat.

import { randomInt } from 'node:crypto';
import { TERRITORIES, TERRITORY_IDS, NEIGHBORS, CONTINENTS } from './public/map.js';

export const COLORS = ['#8c2f2f', '#2f4a6d', '#3f6b3f', '#a8822a', '#6b4a73', '#3e3e3e'];
export const COLOR_NAMES = ['Crimson', 'Navy', 'Forest', 'Ochre', 'Plum', 'Charcoal'];
const START_ARMIES = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 };
const CARD_TYPES = ['infantry', 'cavalry', 'artillery'];
export const MAX_PLAYERS = 6;

const roll = () => randomInt(1, 7);
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function fail(msg) { throw new Error(msg); }

export function newGame(id) {
  return {
    id, status: 'lobby', hostId: null, players: [], territories: {},
    turn: 0, phase: null, reinforcements: 0, conquered: false, mustTrade: false,
    pendingMove: null, lastBattle: null, deck: [], discard: [], trades: 0,
    winner: null, log: [], version: 0, lastActive: Date.now(),
  };
}

function log(g, text) { g.log.push({ t: Date.now(), text }); if (g.log.length > 80) g.log.shift(); }
const pname = (g, id) => g.players.find((p) => p.id === id)?.name ?? '?';
const current = (g) => g.players[g.turn];
const owned = (g, pid) => TERRITORY_IDS.filter((t) => g.territories[t].owner === pid);

export function tradeValue(n) { // n = number of sets traded so far in the game
  return [4, 6, 8, 10, 12, 15][n] ?? 15 + 5 * (n - 5);
}
function validSet(cards) {
  if (cards.length !== 3) return false;
  const types = cards.map((c) => c.type);
  if (types.includes('wild')) return true;
  return new Set(types).size === 1 || new Set(types).size === 3;
}

function reinforcementsFor(g, pid) {
  const mine = owned(g, pid);
  let n = Math.max(3, Math.floor(mine.length / 3));
  for (const [cid, c] of Object.entries(CONTINENTS)) {
    const all = TERRITORY_IDS.filter((t) => TERRITORIES[t].continent === cid);
    if (all.every((t) => g.territories[t].owner === pid)) n += c.bonus;
  }
  return n;
}

// ----- Lobby -----------------------------------------------------------
export function addPlayer(g, { id, token, name }) {
  if (g.status !== 'lobby') fail('This game has already started.');
  if (g.players.length >= MAX_PLAYERS) fail('This game is full (6 players).');
  if (g.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('That nickname is taken.');
  const used = new Set(g.players.map((p) => p.color));
  const color = COLORS.find((c) => !used.has(c));
  g.players.push({ id, token, name, color, cards: [], eliminated: false, setupLeft: 0, ready: false });
  if (!g.hostId) g.hostId = id;
  log(g, `${name} joined.`);
}

function startGame(g) {
  if (g.players.length < 2) fail('Need at least 2 players.');
  shuffle(g.players);
  const ids = shuffle([...TERRITORY_IDS]);
  ids.forEach((t, i) => { g.territories[t] = { owner: g.players[i % g.players.length].id, armies: 1 }; });
  const start = START_ARMIES[g.players.length];
  for (const p of g.players) p.setupLeft = start - owned(g, p.id).length;
  g.deck = shuffle([
    ...TERRITORY_IDS.map((t, i) => ({ id: t, territory: t, type: CARD_TYPES[i % 3] })),
    { id: 'wild1', territory: null, type: 'wild' }, { id: 'wild2', territory: null, type: 'wild' },
  ]);
  g.status = 'setup';
  log(g, 'Territories dealt. Everyone places their starting armies.');
}

// placements: { territoryId: count } — must spend exactly `total` on own territories
function applyPlacements(g, pid, placements, total) {
  let sum = 0;
  for (const [t, n] of Object.entries(placements || {})) {
    if (!g.territories[t] || g.territories[t].owner !== pid) fail('You can only place on your own territories.');
    if (!Number.isInteger(n) || n < 0) fail('Bad army count.');
    sum += n;
  }
  if (sum !== total) fail(`You must place exactly ${total} armies (you placed ${sum}).`);
  for (const [t, n] of Object.entries(placements)) g.territories[t].armies += n;
}

function randomPlacements(g, pid, total) {
  const mine = owned(g, pid); const out = {};
  for (let i = 0; i < total; i++) { const t = mine[randomInt(0, mine.length)]; out[t] = (out[t] || 0) + 1; }
  return out;
}

function beginTurn(g) {
  const p = current(g);
  g.phase = 'reinforce';
  g.reinforcements = reinforcementsFor(g, p.id);
  g.conquered = false; g.mustTrade = false; g.pendingMove = null; g.lastBattle = null;
  // A running record of this turn, used for the "last turn" briefing.
  g.turnStats = { player: p.id, placed: g.reinforcements, traded: 0, captured: [], killed: 0, lost: 0, eliminated: [], moved: null, card: false, skipped: false };
  log(g, `${p.name}'s turn — ${g.reinforcements} armies to place.`);
}

function nextTurn(g) {
  const p = current(g);
  if (g.conquered) {
    if (!g.deck.length) { g.deck = shuffle(g.discard); g.discard = []; }
    if (g.deck.length) { p.cards.push(g.deck.pop()); log(g, `${p.name} earned a card.`); g.turnStats.card = true; }
  }
  g.lastTurn = g.turnStats;
  do { g.turn = (g.turn + 1) % g.players.length; } while (current(g).eliminated);
  beginTurn(g);
}

function finishSetupIfReady(g) {
  if (g.players.every((p) => p.ready)) {
    g.status = 'playing'; g.turn = 0;
    log(g, 'All armies placed. The war begins!');
    beginTurn(g);
  }
}

// Is there a path from a to b through territories all owned by pid?
function connected(g, pid, a, b) {
  const seen = new Set([a]); const q = [a];
  while (q.length) {
    const t = q.shift();
    if (t === b) return true;
    for (const n of NEIGHBORS[t]) if (!seen.has(n) && g.territories[n].owner === pid) { seen.add(n); q.push(n); }
  }
  return false;
}

function battle(g, from, to, dice) {
  const A = g.territories[from], D = g.territories[to];
  const att = Array.from({ length: dice }, roll).sort((x, y) => y - x);
  const def = Array.from({ length: Math.min(2, D.armies) }, roll).sort((x, y) => y - x);
  let aLoss = 0, dLoss = 0;
  for (let i = 0; i < Math.min(att.length, def.length); i++) {
    if (att[i] > def[i]) dLoss++; else aLoss++; // ties go to the defender
  }
  A.armies -= aLoss; D.armies -= dLoss;
  return { att, def, aLoss, dLoss };
}

function doAttack(g, pid, { from, to, dice, blitz }) {
  const A = g.territories[from], D = g.territories[to];
  if (!A || !D) fail('Unknown territory.');
  if (A.owner !== pid) fail('Attack from your own territory.');
  if (D.owner === pid) fail("You can't attack yourself.");
  if (!NEIGHBORS[from].includes(to)) fail('Those territories are not connected.');
  if (A.armies < 2) fail('You need at least 2 armies to attack.');
  const defender = D.owner;
  let rounds = 0, aLoss = 0, dLoss = 0, last, used;
  do {
    used = blitz ? Math.min(3, A.armies - 1) : Math.min(Number(dice) || 1, 3, A.armies - 1);
    last = battle(g, from, to, used);
    rounds++; aLoss += last.aLoss; dLoss += last.dLoss;
  } while (blitz && A.armies > 1 && D.armies > 0);

  const res = { from, to, attacker: pid, defender, att: last.att, def: last.def, rounds, aLoss, dLoss, conquered: false };
  if (D.armies === 0) {
    res.conquered = true; g.conquered = true;
    g.turnStats.captured.push({ t: to, from: defender });
    D.owner = pid;
    const move = Math.min(used, A.armies - 1);
    A.armies -= move; D.armies = move;
    if (A.armies > 1) g.pendingMove = { from, to, max: A.armies - 1 };
    log(g, `${pname(g, pid)} conquered ${TERRITORIES[to].name} from ${pname(g, defender)}.`);
    if (!owned(g, defender).length) {
      const loser = g.players.find((p) => p.id === defender);
      loser.eliminated = true;
      g.turnStats.eliminated.push(loser.id);
      const me = g.players.find((p) => p.id === pid);
      me.cards.push(...loser.cards); loser.cards = [];
      log(g, `${loser.name} has been eliminated!`);
      if (g.players.filter((p) => !p.eliminated).length === 1) {
        g.status = 'over'; g.winner = pid; g.pendingMove = null;
        log(g, `${me.name} has conquered the world!`);
      } else if (me.cards.length >= 6) g.mustTrade = true;
    }
  } else {
    log(g, `${pname(g, pid)} attacked ${TERRITORIES[to].name}: lost ${aLoss}, killed ${dLoss}.`);
  }
  g.turnStats.killed += dLoss; g.turnStats.lost += aLoss;
  g.lastBattle = res;
}

function doTrade(g, p, cardIds) {
  if (!Array.isArray(cardIds) || new Set(cardIds).size !== 3) fail('Pick exactly 3 cards.');
  const cards = cardIds.map((id) => p.cards.find((c) => c.id === id));
  if (cards.some((c) => !c)) fail("You don't have those cards.");
  if (!validSet(cards)) fail('Not a valid set: need 3 of a kind, one of each, or a wild.');
  const value = tradeValue(g.trades++);
  p.cards = p.cards.filter((c) => !cardIds.includes(c.id));
  g.discard.push(...cards);
  g.reinforcements += value;
  if (g.turnStats) { g.turnStats.traded += value; g.turnStats.placed += value; }
  // +2 bonus on one traded territory you own (placed automatically)
  const bonus = cards.find((c) => c.territory && g.territories[c.territory].owner === p.id);
  if (bonus) g.territories[bonus.territory].armies += 2;
  log(g, `${p.name} traded cards for ${value} armies${bonus ? ` (+2 on ${TERRITORIES[bonus.territory].name})` : ''}.`);
  if (g.mustTrade && p.cards.length < 5) { g.mustTrade = false; }
}

// ----- The single entry point for every player action -------------------
export function applyAction(g, player, a) {
  const pid = player.id;
  const isHost = pid === g.hostId;

  if (a.type === 'color') {
    if (g.status !== 'lobby') fail('Colors are locked once the game starts.');
    if (!COLORS.includes(a.color)) fail('Unknown color.');
    if (g.players.some((p) => p.color === a.color && p.id !== pid)) fail('Color taken.');
    player.color = a.color; return;
  }
  if (a.type === 'start') {
    if (!isHost) fail('Only the host can start.');
    if (g.status !== 'lobby') fail('Already started.');
    return startGame(g);
  }
  if (a.type === 'skip') { // host nudges an absent player along
    if (!isHost) fail('Only the host can skip.');
    if (g.status === 'setup') {
      for (const p of g.players) if (!p.ready) {
        applyPlacements(g, p.id, randomPlacements(g, p.id, p.setupLeft), p.setupLeft);
        p.setupLeft = 0; p.ready = true; log(g, `${p.name}'s armies were placed automatically.`);
      }
      return finishSetupIfReady(g);
    }
    if (g.status === 'playing') {
      const c = current(g);
      if (g.phase === 'reinforce') applyPlacements(g, c.id, randomPlacements(g, c.id, g.reinforcements), g.reinforcements);
      if (g.pendingMove) g.pendingMove = null;
      log(g, `The host skipped ${c.name}'s turn.`);
      g.turnStats.skipped = true;
      return nextTurn(g);
    }
    fail('Nothing to skip.');
  }

  if (g.status === 'setup' && a.type === 'setup') {
    if (player.ready) fail('You already placed your armies.');
    applyPlacements(g, pid, a.placements, player.setupLeft);
    player.setupLeft = 0; player.ready = true;
    log(g, `${player.name} is ready.`);
    return finishSetupIfReady(g);
  }

  if (g.status !== 'playing') fail('The game is not in progress.');
  if (current(g).id !== pid) fail("It's not your turn.");

  switch (a.type) {
    case 'trade':
      if (g.phase !== 'reinforce' && !g.mustTrade) fail('You can only trade cards while reinforcing.');
      return doTrade(g, player, a.cards);
    case 'reinforce':
      if (g.phase !== 'reinforce' && !g.mustTrade && g.reinforcements === 0) fail('Not the reinforcement phase.');
      if (player.cards.length >= 5) fail('You hold 5+ cards — you must trade a set first.');
      applyPlacements(g, pid, a.placements, g.reinforcements);
      g.reinforcements = 0;
      if (g.phase === 'reinforce') g.phase = 'attack';
      return;
    case 'attack':
      if (g.phase !== 'attack') fail('Not the attack phase.');
      if (g.pendingMove) fail('Finish moving armies into your conquered territory first.');
      if (g.mustTrade || g.reinforcements > 0) fail('Trade your cards and place those armies first.');
      return doAttack(g, pid, a);
    case 'move': {
      const m = g.pendingMove; if (!m) fail('Nothing to move.');
      const n = Number(a.count);
      if (!Number.isInteger(n) || n < 0 || n > m.max) fail(`Move between 0 and ${m.max}.`);
      g.territories[m.from].armies -= n; g.territories[m.to].armies += n;
      g.pendingMove = null; return;
    }
    case 'end_attack':
      if (g.phase !== 'attack' || g.pendingMove || g.mustTrade || g.reinforcements > 0) fail('Finish your current action first.');
      g.phase = 'fortify'; g.lastBattle = null; return;
    case 'fortify': {
      if (g.phase !== 'fortify') fail('Not the fortify phase.');
      const { from, to } = a; const n = Number(a.count);
      if (from === to) fail('Pick two different territories.');
      if (g.territories[from]?.owner !== pid || g.territories[to]?.owner !== pid) fail('Both territories must be yours.');
      if (!connected(g, pid, from, to)) fail('Those territories are not connected through your land.');
      if (!Number.isInteger(n) || n < 1 || n > g.territories[from].armies - 1) fail('At least one army must stay behind.');
      g.territories[from].armies -= n; g.territories[to].armies += n;
      g.turnStats.moved = { from, to, n };
      log(g, `${player.name} moved ${n} from ${TERRITORIES[from].name} to ${TERRITORIES[to].name}.`);
      return nextTurn(g);
    }
    case 'end_turn':
      if (g.phase === 'reinforce' || g.pendingMove || g.mustTrade || g.reinforcements > 0) fail('Finish your current action first.');
      return nextTurn(g);
  }
  fail('Unknown action.');
}

// What one particular viewer is allowed to see (hides other players' cards).
export function viewFor(g, viewerId) {
  return {
    id: g.id, status: g.status, hostId: g.hostId, you: viewerId,
    players: g.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, eliminated: p.eliminated, ready: p.ready,
      setupLeft: p.setupLeft, cardCount: p.cards.length, connected: p.connected ?? false,
      territories: g.status === 'lobby' ? 0 : owned(g, p.id).length,
      armies: g.status === 'lobby' ? 0 : owned(g, p.id).reduce((s, t) => s + g.territories[t].armies, 0),
      cards: p.id === viewerId ? p.cards : undefined,
    })),
    territories: g.territories, turn: g.turn, phase: g.phase, reinforcements: g.reinforcements,
    mustTrade: g.mustTrade, pendingMove: g.pendingMove, lastBattle: g.lastBattle,
    lastTurn: g.lastTurn ?? null, turnStats: g.status === 'playing' ? g.turnStats : null,
    nextTradeValue: tradeValue(g.trades), winner: g.winner, log: g.log.slice(-40), version: g.version,
  };
}
