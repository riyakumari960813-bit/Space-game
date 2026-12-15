import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { createSimulation, makePlayer, stepSimulation } from './src/game/simulation.ts';
import {
  GAME_W,
  type NetworkLobbySnapshot,
  type PlayerInput,
  type SimulationState,
} from './src/game/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');

interface AccountRecord {
  accountId: string;
  provider: 'crazygames' | 'guest';
  crazyGamesUserId?: string;
  username: string;
  profilePictureUrl?: string;
  bestScore: number;
  totalKills: number;
  totalBosses: number;
  runsPlayed: number;
  updatedAt: number;
}

interface StoreData {
  accounts: Record<string, AccountRecord>;
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8')) as StoreData;
      if (parsed && typeof parsed.accounts === 'object') return parsed;
    }
  } catch {
    // Fallback to empty store
  }
  return { accounts: {} };
}

const store: StoreData = loadStore();

function saveStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Ignore write failure in read-only env
  }
}

// CrazyGames Public Key cache for RS256 JWT verification
let cachedPublicKey: { pem?: string; jwks?: Record<string, crypto.JsonWebKey>; fetchedAt: number } = {
  fetchedAt: 0,
};

async function getCrazyGamesKeys() {
  const now = Date.now();
  if (now - cachedPublicKey.fetchedAt < 3600_000 && (cachedPublicKey.pem || cachedPublicKey.jwks)) {
    return cachedPublicKey;
  }
  try {
    const res = await fetch('https://sdk.crazygames.com/publicKey.json');
    if (res.ok) {
      const json = (await res.json()) as {
        publicKey?: string;
        keys?: Array<crypto.JsonWebKey & { kid?: string }>;
      };
      if (json.publicKey) {
        cachedPublicKey = { pem: json.publicKey, fetchedAt: now };
      } else if (Array.isArray(json.keys)) {
        const jwks: Record<string, crypto.JsonWebKey> = {};
        for (const k of json.keys) {
          if (k.kid) jwks[k.kid] = k;
        }
        cachedPublicKey = { jwks, fetchedAt: now };
      }
    }
  } catch {
    // Offline or unreachable; keep existing cache
  }
  return cachedPublicKey;
}

function base64UrlToBuffer(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

async function verifyCrazyGamesJwt(
  token: string
): Promise<{ userId: string; username?: string; profilePictureUrl?: string } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as {
      userId?: string;
      username?: string;
      profilePictureUrl?: string;
      exp?: number;
    };
    if (header.alg !== 'RS256' || !payload.userId) return null;
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;

    const keys = await getCrazyGamesKeys();
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    let keyInput: crypto.KeyLike | crypto.VerifyJsonWebKeyInput | null = null;
    if (keys.pem) {
      keyInput = keys.pem;
    } else if (keys.jwks && header.kid && keys.jwks[header.kid]) {
      keyInput = crypto.createPublicKey({ key: keys.jwks[header.kid], format: 'jwk' });
    }
    if (!keyInput) return null;

    const valid = verifier.verify(keyInput, base64UrlToBuffer(sigB64));
    if (!valid) return null;
    return {
      userId: payload.userId,
      username: payload.username,
      profilePictureUrl: payload.profilePictureUrl,
    };
  } catch {
    return null;
  }
}

function getLeaderboard(limit = 10) {
  return Object.values(store.accounts)
    .filter((a) => a.bestScore > 0)
    .sort((a, b) => b.bestScore - a.bestScore)
    .slice(0, limit)
    .map((a) => ({
      accountId: a.accountId,
      username: a.username,
      provider: a.provider,
      profilePictureUrl: a.profilePictureUrl,
      bestScore: a.bestScore,
      totalBosses: a.totalBosses,
    }));
}

function getAccountRank(accountId: string): number | undefined {
  const sorted = Object.values(store.accounts)
    .filter((a) => a.bestScore > 0)
    .sort((a, b) => b.bestScore - a.bestScore);
  const idx = sorted.findIndex((a) => a.accountId === accountId);
  return idx >= 0 ? idx + 1 : undefined;
}

async function resolveAccountFromRequest(req: express.Request): Promise<{
  accountId: string;
  provider: 'crazygames' | 'guest';
  crazyGamesUserId?: string;
  username: string;
  profilePictureUrl?: string;
}> {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyCrazyGamesJwt(token);
    if (verified) {
      return {
        accountId: `cg_${verified.userId}`,
        provider: 'crazygames',
        crazyGamesUserId: verified.userId,
        username: verified.username || String(req.body?.pilotName || 'CrazyPilot'),
        profilePictureUrl: verified.profilePictureUrl || req.body?.profilePictureUrl,
      };
    }
  }
  const guestIdRaw = String(req.body?.guestPilotId || 'guest_default').replace(/[^a-zA-Z0-9_-]/g, '');
  const guestId = guestIdRaw || 'guest_default';
  const pilotName = String(req.body?.pilotName || 'Pilot').slice(0, 20).trim() || 'Pilot';
  return {
    accountId: `guest_${guestId}`,
    provider: 'guest',
    username: pilotName,
    profilePictureUrl: typeof req.body?.profilePictureUrl === 'string' ? req.body.profilePictureUrl : undefined,
  };
}

// ---------------- Online Multiplayer Rooms ----------------
interface ClientMember {
  ws: WebSocket;
  slot: 1 | 2;
  name: string;
  avatarUrl?: string;
  ready: boolean;
  input: PlayerInput;
}

interface GameRoom {
  code: string;
  isPrivate: boolean;
  status: 'WAITING' | 'PLAYING' | 'PAUSED' | 'GAMEOVER';
  hostSlot: 1 | 2;
  members: Map<1 | 2, ClientMember>;
  sim: SimulationState | null;
  lastTick: number;
}

const rooms = new Map<string, GameRoom>();
const socketRoomMap = new WeakMap<WebSocket, { roomCode: string; slot: 1 | 2 }>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: GameRoom, payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const m of room.members.values()) {
    if (m.ws.readyState === WebSocket.OPEN) {
      m.ws.send(serialized);
    }
  }
}

function getLobbySnapshot(room: GameRoom): NetworkLobbySnapshot {
  const members = Array.from(room.members.values())
    .sort((a, b) => a.slot - b.slot)
    .map((m) => ({
      slot: m.slot,
      name: m.name,
      avatarUrl: m.avatarUrl,
      ready: m.ready,
      connected: m.ws.readyState === WebSocket.OPEN,
    }));
  return {
    roomCode: room.code,
    isPrivate: room.isPrivate,
    status: room.status,
    members,
    hostSlot: room.hostSlot,
  };
}

function broadcastLobby(room: GameRoom) {
  broadcastRoom(room, { type: 'lobby', lobby: getLobbySnapshot(room) });
}

function startRoomSimulation(room: GameRoom) {
  const p1 = room.members.get(1);
  const p2 = room.members.get(2);
  const twoPlayer = room.members.size > 1;
  room.sim = createSimulation(
    twoPlayer,
    p1?.name || 'P1',
    p2?.name || 'P2',
    twoPlayer ? 'ONLINE CO-OP!' : 'ONLINE SOLO!'
  );
  // Reset slots cleanly if only slot 2 exists somehow
  if (!p1 && p2) {
    room.sim.players[0].id = 2;
    room.sim.players[0].name = p2.name;
    room.sim.players[0].color = '#4ade80';
  }
  room.status = 'PLAYING';
  room.lastTick = Date.now();
  broadcastLobby(room);
  broadcastRoom(room, { type: 'state', sim: room.sim, events: null });
}

function leaveCurrentRoom(ws: WebSocket) {
  const meta = socketRoomMap.get(ws);
  if (!meta) return;
  socketRoomMap.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;

  room.members.delete(meta.slot);
  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }

  // Reassign host if needed
  const remaining = Array.from(room.members.values())[0];
  room.hostSlot = remaining.slot;

  // If in active match and a player leaves, keep simulation running for remaining player
  if (room.sim) {
    const pIdx = room.sim.players.findIndex((p) => p.id === meta.slot);
    if (pIdx >= 0) {
      room.sim.players[pIdx].lives = 0;
    }
    const anyAlive = room.sim.players.some((p) => p.lives > 0);
    if (!anyAlive) {
      room.sim.phase = 'GAMEOVER';
      room.status = 'GAMEOVER';
    }
  }
  broadcastLobby(room);
}

// Authoritative 30Hz tick loop for all active multiplayer rooms
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.sim || room.status !== 'PLAYING') continue;
    const dt = Math.min((now - room.lastTick) / 1000, 0.06);
    room.lastTick = now;

    const inputs: Record<number, PlayerInput> = {};
    for (const m of room.members.values()) {
      inputs[m.slot] = { ...m.input };
      // Consume one-shot bomb trigger
      m.input.bombTriggered = false;
    }

    const events = stepSimulation(room.sim, dt, inputs);
    if (events.gameOver) {
      room.status = 'GAMEOVER';
      broadcastLobby(room);
    }

    broadcastRoom(room, {
      type: 'state',
      sim: room.sim,
      events,
    });
  }
}, 33);

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: getLeaderboard(10) });
  });

  app.post('/api/account/sync', async (req, res) => {
    const resolved = await resolveAccountFromRequest(req);
    const existing = store.accounts[resolved.accountId];
    const incomingBest = Math.max(0, Number(req.body?.bestScore) || 0);
    const incomingKills = Math.max(0, Number(req.body?.totalKills) || 0);
    const incomingBosses = Math.max(0, Number(req.body?.totalBosses) || 0);
    const incomingRuns = Math.max(0, Number(req.body?.runsPlayed) || 0);

    const record: AccountRecord = {
      accountId: resolved.accountId,
      provider: resolved.provider,
      crazyGamesUserId: resolved.crazyGamesUserId,
      username: resolved.username,
      profilePictureUrl: resolved.profilePictureUrl || existing?.profilePictureUrl,
      bestScore: Math.max(existing?.bestScore || 0, incomingBest),
      totalKills: Math.max(existing?.totalKills || 0, incomingKills),
      totalBosses: Math.max(existing?.totalBosses || 0, incomingBosses),
      runsPlayed: Math.max(existing?.runsPlayed || 0, incomingRuns),
      updatedAt: Date.now(),
    };
    store.accounts[resolved.accountId] = record;
    saveStore();

    res.json({
      account: {
        accountId: record.accountId,
        provider: record.provider,
        username: record.username,
        profilePictureUrl: record.profilePictureUrl,
        bestScore: record.bestScore,
        totalKills: record.totalKills,
        totalBosses: record.totalBosses,
        runsPlayed: record.runsPlayed,
        rank: getAccountRank(record.accountId),
      },
      leaderboard: getLeaderboard(10),
    });
  });

  app.post('/api/account/score', async (req, res) => {
    const resolved = await resolveAccountFromRequest(req);
    const existing = store.accounts[resolved.accountId];
    const score = Math.max(0, Math.floor(Number(req.body?.score) || 0));
    const kills = Math.max(0, Math.floor(Number(req.body?.kills) || 0));
    const bosses = Math.max(0, Math.floor(Number(req.body?.bosses) || 0));

    const record: AccountRecord = {
      accountId: resolved.accountId,
      provider: resolved.provider,
      crazyGamesUserId: resolved.crazyGamesUserId,
      username: resolved.username,
      profilePictureUrl: resolved.profilePictureUrl || existing?.profilePictureUrl,
      bestScore: Math.max(existing?.bestScore || 0, score),
      totalKills: (existing?.totalKills || 0) + kills,
      totalBosses: (existing?.totalBosses || 0) + bosses,
      runsPlayed: (existing?.runsPlayed || 0) + 1,
      updatedAt: Date.now(),
    };
    store.accounts[resolved.accountId] = record;
    saveStore();

    res.json({
      account: {
        accountId: record.accountId,
        provider: record.provider,
        username: record.username,
        profilePictureUrl: record.profilePictureUrl,
        bestScore: record.bestScore,
        totalKills: record.totalKills,
        totalBosses: record.totalBosses,
        runsPlayed: record.runsPlayed,
        rank: getAccountRank(record.accountId),
      },
      leaderboard: getLeaderboard(10),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'create_room' || type === 'quick_match' || type === 'join_room') {
        leaveCurrentRoom(ws);
        const name = String(msg.name || 'Pilot').slice(0, 18).trim() || 'Pilot';
        const avatarUrl = typeof msg.avatarUrl === 'string' ? msg.avatarUrl : undefined;

        let targetRoom: GameRoom | undefined;
        let assignedSlot: 1 | 2 = 1;

        if (type === 'join_room') {
          const code = String(msg.roomCode || '').trim().toUpperCase();
          targetRoom = rooms.get(code);
          if (!targetRoom) {
            sendJson(ws, { type: 'error', message: `Room ${code} not found.` });
            return;
          }
          if (targetRoom.members.size >= 2) {
            sendJson(ws, { type: 'error', message: `Room ${code} is already full (Max 2).` });
            return;
          }
          assignedSlot = targetRoom.members.has(1) ? 2 : 1;
        } else if (type === 'quick_match') {
          targetRoom = Array.from(rooms.values()).find(
            (r) => !r.isPrivate && r.status === 'WAITING' && r.members.size === 1
          );
          if (targetRoom) {
            assignedSlot = targetRoom.members.has(1) ? 2 : 1;
          }
        }

        if (!targetRoom) {
          const code = generateRoomCode();
          const isPrivate = type === 'create_room' ? msg.isPrivate !== false : false;
          targetRoom = {
            code,
            isPrivate,
            status: 'WAITING',
            hostSlot: 1,
            members: new Map(),
            sim: null,
            lastTick: Date.now(),
          };
          rooms.set(code, targetRoom);
          assignedSlot = 1;
        }

        targetRoom.members.set(assignedSlot, {
          ws,
          slot: assignedSlot,
          name,
          avatarUrl,
          ready: true,
          input: { dx: 0, dy: 0, firing: false },
        });
        socketRoomMap.set(ws, { roomCode: targetRoom.code, slot: assignedSlot });

        // Support hot-joining an active private lobby if party leader already launched (Min 1 -> Max 2)
        if (targetRoom.sim && (targetRoom.status === 'PLAYING' || targetRoom.status === 'PAUSED')) {
          targetRoom.sim.twoPlayer = true;
          const existingIdx = targetRoom.sim.players.findIndex((p) => p.id === assignedSlot);
          const spawned = makePlayer(
            assignedSlot,
            assignedSlot === 1 ? GAME_W * 0.33 : GAME_W * 0.67,
            name
          );
          spawned.invuln = 3;
          if (existingIdx >= 0) {
            targetRoom.sim.players[existingIdx] = spawned;
          } else {
            targetRoom.sim.players.push(spawned);
            targetRoom.sim.players.sort((a, b) => a.id - b.id);
          }
          targetRoom.sim.banner = {
            text: `${name} JOINED CO-OP!`,
            color: '#4ade80',
            time: 2,
          };
        }

        sendJson(ws, {
          type: 'joined',
          roomCode: targetRoom.code,
          slot: assignedSlot,
          lobby: getLobbySnapshot(targetRoom),
        });
        broadcastLobby(targetRoom);
        if (targetRoom.sim) {
          broadcastRoom(targetRoom, { type: 'state', sim: targetRoom.sim, events: null });
        }
        return;
      }

      const meta = socketRoomMap.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const member = room.members.get(meta.slot);
      if (!member) return;

      if (type === 'leave_room') {
        leaveCurrentRoom(ws);
        return;
      }

      if (type === 'toggle_ready') {
        member.ready = !member.ready;
        broadcastLobby(room);
        return;
      }

      if (type === 'start_match' || type === 'restart_match') {
        if (meta.slot !== room.hostSlot && room.status !== 'GAMEOVER') return;
        startRoomSimulation(room);
        return;
      }

      if (type === 'toggle_pause') {
        if (!room.sim) return;
        if (room.sim.phase === 'PLAYING') {
          room.sim.phase = 'PAUSED';
          room.status = 'PAUSED';
        } else if (room.sim.phase === 'PAUSED') {
          room.sim.phase = 'PLAYING';
          room.status = 'PLAYING';
          room.lastTick = Date.now();
        }
        broadcastLobby(room);
        broadcastRoom(room, { type: 'state', sim: room.sim, events: null });
        return;
      }

      if (type === 'input') {
        member.input.dx = Number(msg.dx) || 0;
        member.input.dy = Number(msg.dy) || 0;
        member.input.firing = Boolean(msg.firing);
        member.input.pointerX = typeof msg.pointerX === 'number' ? msg.pointerX : undefined;
        member.input.pointerY = typeof msg.pointerY === 'number' ? msg.pointerY : undefined;
        if (msg.bombTriggered) {
          member.input.bombTriggered = true;
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Neon Starfighter server running on http://0.0.0.0:${PORT}`);
  });
}

void bootstrap();
