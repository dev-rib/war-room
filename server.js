// A zero-dependency web server for the game. Run with:  node server.js
//
//   GET  /                 home page (create a game)
//   GET  /g/ABC123         a game's page — this is the link you send friends
//   POST /api/create       make a new game room          -> { room }
//   POST /api/join         { room, name }                 -> { token }
//   GET  /api/events       live updates (Server-Sent Events) for one room
//   POST /api/action       { room, token, ...action }     -> { ok } or { error }

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newGame, addPlayer, applyAction, viewFor } from './game.js';

const PORT = process.env.PORT || 3000;
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const rooms = new Map();   // room id -> game state
const streams = new Map(); // room id -> Set of { res, playerId }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)

function newRoomId() {
  let id;
  do { id = Array.from({ length: 6 }, () => ROOM_CHARS[randomInt(0, ROOM_CHARS.length)]).join(''); } while (rooms.has(id));
  return id;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let data = '';
  for await (const chunk of req) { data += chunk; if (data.length > 20000) throw new Error('Request too large'); }
  return data ? JSON.parse(data) : {};
}

// Push the latest state to everyone watching a room. Each person gets their own
// view, so your cards are only ever sent to you.
function broadcast(roomId) {
  const g = rooms.get(roomId); if (!g) return;
  g.version++; g.lastActive = Date.now();
  for (const p of g.players) p.connected = false;
  for (const s of streams.get(roomId) ?? []) { const p = g.players.find((x) => x.id === s.playerId); if (p) p.connected = true; }
  for (const s of streams.get(roomId) ?? []) s.res.write(`data: ${JSON.stringify(viewFor(g, s.playerId))}\n\n`);
}

async function serveStatic(res, path) {
  const file = normalize(join(PUBLIC, path));
  if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'Forbidden' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { send(res, 404, { error: 'Not found' }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  try {
    if (req.method === 'GET' && (path === '/' || path.startsWith('/g/'))) return serveStatic(res, 'index.html');

    if (req.method === 'POST' && path === '/api/create') {
      const id = newRoomId(); rooms.set(id, newGame(id));
      return send(res, 200, { room: id });
    }

    if (req.method === 'POST' && path === '/api/join') {
      const { room, name: raw } = await readBody(req);
      const g = rooms.get(String(room).toUpperCase());
      if (!g) return send(res, 404, { error: 'Game not found. It may have expired.' });
      const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
      if (!name) return send(res, 400, { error: 'Enter a nickname.' });
      // Rejoin: once a game has started, typing your exact nickname again
      // reclaims your seat (handy if you switch devices) — but only if that
      // player isn't currently connected.
      if (g.status !== 'lobby') {
        const p = g.players.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (p && !p.connected) return send(res, 200, { token: p.token });
        return send(res, 400, { error: p ? 'That player is already connected.' : 'This game has already started.' });
      }
      const token = randomBytes(16).toString('hex');
      addPlayer(g, { id: randomBytes(6).toString('hex'), token, name });
      broadcast(g.id);
      return send(res, 200, { token });
    }

    if (req.method === 'GET' && path === '/api/events') {
      const g = rooms.get(String(url.searchParams.get('room')).toUpperCase());
      if (!g) return send(res, 404, { error: 'Game not found.' });
      const player = g.players.find((p) => p.token === url.searchParams.get('token'));
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const s = { res, playerId: player?.id ?? null };
      if (!streams.has(g.id)) streams.set(g.id, new Set());
      streams.get(g.id).add(s);
      broadcast(g.id); // tells everyone this player is now online
      req.on('close', () => { streams.get(g.id)?.delete(s); broadcast(g.id); });
      return;
    }

    if (req.method === 'POST' && path === '/api/action') {
      const body = await readBody(req);
      const g = rooms.get(String(body.room).toUpperCase());
      if (!g) return send(res, 404, { error: 'Game not found.' });
      const player = g.players.find((p) => p.token === body.token);
      if (!player) return send(res, 403, { error: "You're not in this game." });
      try { applyAction(g, player, body); } catch (e) { return send(res, 400, { error: e.message }); }
      broadcast(g.id);
      return send(res, 200, { ok: true });
    }

    // Open game pages check in every few minutes. Free hosts (like Render) put
    // the server to sleep after ~15 min with no incoming requests — which would
    // wipe games in progress, since they live in memory.
    if (path === '/api/ping') return send(res, 200, { ok: true });

    if (req.method === 'GET') return serveStatic(res, path.slice(1));
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Server error' });
  }
});

// Keep connections alive through hosting proxies, and clear out old games.
setInterval(() => { for (const set of streams.values()) for (const s of set) s.res.write(': ping\n\n'); }, 25000);
setInterval(() => {
  for (const [id, g] of rooms) if (Date.now() - g.lastActive > 24 * 3600 * 1000) { rooms.delete(id); streams.delete(id); }
}, 600000);

server.listen(PORT, () => console.log(`Risk server running at http://localhost:${PORT}`));
