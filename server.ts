import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import {
  LudoRoomManager,
  buildEncodedRoomCode,
  normalizeRoomCode,
  sanitizeDisplayName,
  type UserIdentity,
} from './src/server/ludoEngine.ts';
import {
  getTelegramConfig,
  handleTelegramWebhookUpdate,
  registerTelegramWebhook,
  syncTelegramChallengeCard,
  verifyTelegramInitData,
} from './src/server/telegramBot.ts';
import type { GameMode, RoomSnapshot } from './src/shared/ludoTypes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function resolveSocketUser(auth: Record<string, unknown> | undefined): UserIdentity | null {
  const config = getTelegramConfig();
  const initData = typeof auth?.initData === 'string' ? auth.initData.trim() : '';

  if (initData) {
    if (config.botToken) {
      // Strictly verify Telegram signature when bot token is configured
      return verifyTelegramInitData(initData, config.botToken);
    }
    // If bot token isn't configured yet, parse basic user fields only for local testing
    try {
      const params = new URLSearchParams(initData);
      const userRaw = params.get('user');
      if (userRaw) {
        const parsed = JSON.parse(userRaw) as {
          id?: number | string;
          first_name?: string;
          last_name?: string;
          username?: string;
          photo_url?: string;
        };
        if (parsed.id) {
          const fullName = [parsed.first_name, parsed.last_name].filter(Boolean).join(' ').trim();
          return {
            id: `tg_${parsed.id}`,
            name: sanitizeDisplayName(fullName || parsed.username || 'Telegram Player'),
            username: typeof parsed.username === 'string' ? parsed.username.slice(0, 32) : undefined,
            avatarUrl: typeof parsed.photo_url === 'string' ? parsed.photo_url : undefined,
            isTelegramUser: true,
          };
        }
      }
    } catch {
      return null;
    }
  }

  // Browser Preview Mode identity
  const rawPreviewId = typeof auth?.previewId === 'string' ? auth.previewId : '';
  const cleanPreviewId = rawPreviewId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  const previewName = typeof auth?.previewName === 'string' ? auth.previewName : 'Player';

  return {
    id: `prev_${cleanPreviewId || crypto.randomBytes(6).toString('hex')}`,
    name: sanitizeDisplayName(previewName),
    isTelegramUser: false,
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
  });

  // Track which actions should push a live edit to Telegram chat challenge cards
  const TELEGRAM_SYNC_ACTIONS = new Set([
    'ROOM_CREATED',
    'PLAYER_JOINED',
    'PLAYER_LEFT',
    'MATCH_STARTED',
    'MATCH_FINISHED',
  ]);

  const roomManager = new LudoRoomManager((snapshot: RoomSnapshot, meta) => {
    io.to(`room:${snapshot.roomId}`).emit('room:state', snapshot);

    if (
      meta?.inlineMessageId &&
      (!snapshot.lastAction || TELEGRAM_SYNC_ACTIONS.has(snapshot.lastAction.type))
    ) {
      const config = getTelegramConfig();
      void syncTelegramChallengeCard(snapshot, meta, config);
    }
  });

  // --- REST API Routes ---

  app.get('/ludo-banner.jpg', (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'public', 'ludo-banner.jpg'),
      path.resolve(__dirname, 'dist', 'ludo-banner.jpg'),
      path.resolve(__dirname, 'src', 'assets', 'images', 'ludo_challenge_banner_1796661678547.jpg'),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(found);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/telegram/status', (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    const config = getTelegramConfig(origin);
    res.json({
      botConfigured: Boolean(config.botToken),
      webhookSecretConfigured: Boolean(config.webhookSecret),
      botUsername: config.botUsername || 'LudoArenaBot',
      appShortName: config.appShortName || 'play',
      appUrl: config.appUrl,
    });
  });

  app.post('/api/telegram/register-webhook', async (_req, res) => {
    const config = getTelegramConfig();
    const result = await registerTelegramWebhook(config);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/telegram/webhook', async (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    const config = getTelegramConfig(origin);

    if (config.webhookSecret) {
      const incomingSecret = req.get('x-telegram-bot-api-secret-token') ?? '';
      if (!timingSafeStringEqual(incomingSecret, config.webhookSecret)) {
        res.status(401).json({ ok: false, error: 'Invalid webhook secret token' });
        return;
      }
    }

    try {
      await handleTelegramWebhookUpdate(req.body ?? {}, roomManager, config);
      res.status(200).json({ ok: true });
    } catch (error) {
      console.error('Telegram webhook processing error:', error);
      res.status(200).json({ ok: true });
    }
  });

  app.get('/api/rooms/:roomId', (req, res) => {
    const code = normalizeRoomCode(String(req.params.roomId ?? ''));
    const snapshot = roomManager.getSnapshot(code);
    if (!snapshot) {
      res.status(404).json({ ok: false, error: 'Room not found' });
      return;
    }
    res.json({ ok: true, room: snapshot });
  });

  // --- Socket.IO Real-Time Ludo Protocol ---

  io.on('connection', (socket) => {
    let user = resolveSocketUser(socket.handshake.auth as Record<string, unknown> | undefined);
    if (!user) {
      socket.emit('room:error', { message: 'Telegram session verification failed.' });
      socket.disconnect(true);
      return;
    }

    let activeRoomId: string | null = null;
    socket.emit('session:ready', { user });

    socket.on(
      'profile:update',
      (
        payload: { name?: unknown },
        ack?: (res: { ok: boolean; user?: UserIdentity; error?: string }) => void,
      ) => {
        if (!user || user.isTelegramUser) {
          ack?.({ ok: false, error: 'Telegram profile names sync automatically from Telegram.' });
          return;
        }
        const nextName = sanitizeDisplayName(typeof payload?.name === 'string' ? payload.name : '');
        user = { ...user, name: nextName };
        if (activeRoomId) {
          roomManager.joinRoom(activeRoomId, socket.id, user);
        }
        socket.emit('session:ready', { user });
        ack?.({ ok: true, user });
      },
    );

    socket.on(
      'room:create',
      (
        payload: { mode?: unknown; maxPlayers?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user) return;
        const mode: GameMode = payload?.mode === 'QUICK' ? 'QUICK' : 'CLASSIC';
        const maxPlayers: 2 | 3 | 4 =
          payload?.maxPlayers === 2 || payload?.maxPlayers === 3 || payload?.maxPlayers === 4
            ? payload.maxPlayers
            : 4;

        if (activeRoomId) {
          socket.leave(`room:${activeRoomId}`);
          roomManager.leaveRoom(activeRoomId, socket.id, user.id);
        }

        const code = buildEncodedRoomCode(mode, maxPlayers);
        roomManager.createOrReserveRoom({ roomId: code, mode, maxPlayers });
        const joined = roomManager.joinRoom(code, socket.id, user, { mode, maxPlayers });
        if (joined.ok) {
          activeRoomId = joined.room.roomId;
          socket.join(`room:${activeRoomId}`);
          ack?.({ ok: true, room: joined.room });
        } else {
          ack?.({ ok: false, error: joined.error });
        }
      },
    );

    socket.on(
      'room:createBotMatch',
      (
        payload: { mode?: unknown; totalPlayers?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user) return;
        const mode: GameMode = payload?.mode === 'QUICK' ? 'QUICK' : 'CLASSIC';
        const totalPlayers: 2 | 4 = payload?.totalPlayers === 4 ? 4 : 2;

        if (activeRoomId) {
          socket.leave(`room:${activeRoomId}`);
          roomManager.leaveRoom(activeRoomId, socket.id, user.id);
        }

        const res = roomManager.createSoloBotMatch(socket.id, user, { mode, totalPlayers });
        if (res.ok) {
          activeRoomId = res.room.roomId;
          socket.join(`room:${activeRoomId}`);
          ack?.({ ok: true, room: res.room });
        } else {
          ack?.({ ok: false, error: res.error });
        }
      },
    );

    socket.on(
      'room:addBot',
      (
        payload: { roomId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const res = roomManager.addBotToRoom(targetRoom, user.id);
        ack?.(res);
      },
    );

    socket.on(
      'room:join',
      (
        payload: { roomId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user) return;
        const code = normalizeRoomCode(typeof payload?.roomId === 'string' ? payload.roomId : '');
        if (!code || code.length < 4) {
          ack?.({ ok: false, error: 'Enter a valid room code.' });
          return;
        }

        if (activeRoomId && activeRoomId !== code) {
          socket.leave(`room:${activeRoomId}`);
          roomManager.leaveRoom(activeRoomId, socket.id, user.id);
        }

        const joined = roomManager.joinRoom(code, socket.id, user);
        if (joined.ok) {
          activeRoomId = joined.room.roomId;
          socket.join(`room:${activeRoomId}`);
          ack?.({ ok: true, room: joined.room });
        } else {
          ack?.({ ok: false, error: joined.error });
        }
      },
    );

    socket.on(
      'room:configure',
      (
        payload: { roomId?: unknown; mode?: unknown; maxPlayers?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const mode: GameMode | undefined =
          payload?.mode === 'CLASSIC' || payload?.mode === 'QUICK' ? payload.mode : undefined;
        const maxPlayers: 2 | 3 | 4 | undefined =
          payload?.maxPlayers === 2 || payload?.maxPlayers === 3 || payload?.maxPlayers === 4
            ? payload.maxPlayers
            : undefined;

        const res = roomManager.configureRoom(targetRoom, user.id, { mode, maxPlayers });
        ack?.(res);
      },
    );

    socket.on(
      'room:start',
      (
        payload: { roomId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const res = roomManager.startMatch(targetRoom, user.id);
        ack?.(res);
      },
    );

    socket.on(
      'game:roll',
      (
        payload: { roomId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const res = roomManager.rollDice(targetRoom, user.id);
        ack?.(res);
      },
    );

    socket.on(
      'game:move',
      (
        payload: { roomId?: unknown; tokenId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const tokenId = typeof payload?.tokenId === 'number' ? Math.trunc(payload.tokenId) : -1;
        if (tokenId < 0 || tokenId > 3) {
          ack?.({ ok: false, error: 'Invalid token selection.' });
          return;
        }
        const res = roomManager.moveToken(targetRoom, user.id, tokenId);
        ack?.(res);
      },
    );

    socket.on(
      'room:rematch',
      (
        payload: { roomId?: unknown },
        ack?: (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const res = roomManager.rematchRoom(targetRoom, user.id);
        ack?.(res);
      },
    );

    socket.on(
      'room:emoji',
      (
        payload: { roomId?: unknown; emoji?: unknown },
        ack?: (res: { ok: boolean; error?: string }) => void,
      ) => {
        if (!user || !activeRoomId) return;
        const targetRoom = normalizeRoomCode(
          typeof payload?.roomId === 'string' ? payload.roomId : activeRoomId,
        );
        const res = roomManager.createEmojiReaction(targetRoom, user.id, payload?.emoji);
        if (res.ok) {
          io.to(`room:${targetRoom}`).emit('room:emoji', res.event);
          ack?.({ ok: true });
        } else {
          ack?.({ ok: false, error: res.error });
        }
      },
    );

    socket.on('room:leave', () => {
      if (!user || !activeRoomId) return;
      socket.leave(`room:${activeRoomId}`);
      roomManager.leaveRoom(activeRoomId, socket.id, user.id);
      activeRoomId = null;
    });

    socket.on('disconnect', () => {
      roomManager.handleSocketDisconnect(socket.id);
    });
  });

  // --- Vite Middleware (Dev) or Static Assets (Prod) ---

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Ludo Arena server listening on http://0.0.0.0:${PORT}`);

    // Automatically sync Telegram webhook on boot when public HTTPS APP_URL & bot token are configured
    const bootConfig = getTelegramConfig();
    if (bootConfig.botToken && bootConfig.appUrl.startsWith('https://')) {
      void registerTelegramWebhook(bootConfig).then((res) => {
        if (res.ok) {
          console.log(`Telegram webhook registered: ${res.webhookUrl}`);
        } else {
          console.warn(`Telegram webhook auto-registration failed: ${res.description}`);
        }
      });
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ludo Arena server:', err);
  process.exit(1);
});
