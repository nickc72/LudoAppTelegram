import crypto from 'node:crypto';
import type { LudoRoomManager, UserIdentity } from './ludoEngine.ts';
import type { GameMode, RoomSnapshot } from '../shared/ludoTypes.ts';
import { generateRoomCode } from './ludoEngine.ts';

export interface TelegramConfig {
  botToken: string;
  botUsername: string;
  appShortName: string;
  webhookSecret: string;
  appUrl: string;
}

export function getTelegramConfig(fallbackOrigin?: string): TelegramConfig {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME ?? '').trim().replace(/^@/, '');
  const appShortName = (process.env.TELEGRAM_APP_SHORT_NAME ?? 'play').trim();
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim();
  const appUrl = (process.env.APP_URL ?? fallbackOrigin ?? '').trim().replace(/\/+$/, '');

  return { botToken, botUsername, appShortName, webhookSecret, appUrl };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Verifies Telegram Mini App initData using Telegram's official HMAC-SHA256 algorithm.
 * Returns verified UserIdentity if valid, or null if invalid / expired.
 */
export function verifyTelegramInitData(initData: string, botToken: string): UserIdentity | null {
  if (!initData || !botToken) return null;

  try {
    const params = new URLSearchParams(initData);
    const receivedHash = params.get('hash');
    if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
      return null;
    }

    const authDateStr = params.get('auth_date');
    const authDate = authDateStr ? Number(authDateStr) : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    // Reject initData older than 24 hours
    if (!Number.isFinite(authDate) || nowSec - authDate > 86_400 || authDate > nowSec + 300) {
      return null;
    }

    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const expectedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHash, 'hex');
    const receivedBuf = Buffer.from(receivedHash, 'hex');
    if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
      return null;
    }

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const parsedUser = JSON.parse(userRaw) as {
      id?: number | string;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };

    if (!parsedUser.id) return null;
    const fullName = [parsedUser.first_name, parsedUser.last_name].filter(Boolean).join(' ').trim();

    return {
      id: `tg_${parsedUser.id}`,
      name: fullName || parsedUser.username || 'Telegram Player',
      username: parsedUser.username,
      avatarUrl: parsedUser.photo_url,
      isTelegramUser: true,
    };
  } catch {
    return null;
  }
}

async function callTelegramApi(
  botToken: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; description?: string; result?: unknown }> {
  if (!botToken) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await response.json()) as { ok: boolean; description?: string; result?: unknown };
    return json;
  } catch (error) {
    return {
      ok: false,
      description: error instanceof Error ? error.message : 'Network error calling Telegram API',
    };
  }
}

export function buildMiniAppJoinUrl(config: TelegramConfig, roomId: string): string {
  if (config.botUsername && config.appShortName) {
    return `https://t.me/${config.botUsername}/${config.appShortName}?startapp=${encodeURIComponent(roomId)}`;
  }
  if (config.appUrl) {
    return `${config.appUrl}/?room=${encodeURIComponent(roomId)}`;
  }
  return `https://t.me/${config.botUsername || 'LudoArenaBot'}?startapp=${encodeURIComponent(roomId)}`;
}

function buildChallengeMessageHtml(challengerName: string, mode: GameMode, room?: RoomSnapshot): string {
  const modeLabel = mode === 'QUICK' ? 'Quick Mode (2 tokens to win)' : 'Classic Mode (4 tokens to win)';
  const safeName = escapeHtml(challengerName);

  if (!room) {
    return [
      `<b>${safeName}</b> challenges you to play <b>Ludo Arena</b>!`,
      `<i>${modeLabel} · 2–4 Players</i>`,
      `<blockquote>Waiting for players to join...</blockquote>`,
    ].join('\n');
  }

  const countLine = `${room.players.length} / ${room.maxPlayers} players`;
  const rosterNames = room.players.map((p) => escapeHtml(p.name)).join(', ');

  if (room.status === 'FINISHED' && room.winnerOrder.length > 0) {
    const winner = room.players.find((p) => p.id === room.winnerOrder[0]);
    const winnerName = escapeHtml(winner?.name ?? 'Champion');
    return [
      `<b>Ludo Arena</b> · Room <code>${escapeHtml(room.roomId)}</code>`,
      `<i>${modeLabel}</i>`,
      `<blockquote>Winner: <b>${winnerName}</b>\nPlayers: ${rosterNames}</blockquote>`,
    ].join('\n');
  }

  if (room.status === 'PLAYING') {
    const active = room.players[room.turnIndex];
    const activeName = escapeHtml(active?.name ?? 'Player');
    return [
      `<b>Ludo Arena</b> · Match in progress (${countLine})`,
      `<i>${modeLabel} · Room ${escapeHtml(room.roomId)}</i>`,
      `<blockquote>Current turn: <b>${activeName}</b>\nPlayers: ${rosterNames}</blockquote>`,
    ].join('\n');
  }

  const latestLines = room.activityLog.slice(-2).map((line) => escapeHtml(line)).join('\n');
  return [
    `<b>${safeName}</b> challenges you to play <b>Ludo Arena</b>!`,
    `<i>${modeLabel} · ${countLine}</i>`,
    `<blockquote>${latestLines || 'Waiting for players...'}</blockquote>`,
  ].join('\n');
}

export async function syncTelegramChallengeCard(
  room: RoomSnapshot,
  inlineMessageId: string | undefined,
  config: TelegramConfig,
): Promise<void> {
  if (!inlineMessageId || !config.botToken) return;

  const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
  const challengerName = host?.name ?? 'A friend';
  const joinUrl = buildMiniAppJoinUrl(config, room.roomId);

  const buttonLabel =
    room.status === 'FINISHED'
      ? 'Play rematch'
      : room.status === 'PLAYING'
        ? 'Rejoin match'
        : 'Join the game';

  await callTelegramApi(config.botToken, 'editMessageText', {
    inline_message_id: inlineMessageId,
    text: buildChallengeMessageHtml(challengerName, room.mode, room),
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[{ text: buttonLabel, url: joinUrl }]],
    },
  });
}

interface TelegramUpdate {
  message?: {
    chat?: { id: number; type?: string };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
  };
  inline_query?: {
    id: string;
    from: { id: number; first_name?: string; last_name?: string; username?: string };
    query: string;
  };
  chosen_inline_result?: {
    result_id: string;
    inline_message_id?: string;
    from: { id: number; first_name?: string };
  };
}

export async function handleTelegramWebhookUpdate(
  update: TelegramUpdate,
  roomManager: LudoRoomManager,
  config: TelegramConfig,
): Promise<void> {
  if (!config.botToken) return;

  // 1. /start or direct message in private chat
  if (update.message?.chat?.id && update.message.text?.startsWith('/start')) {
    const chatId = update.message.chat.id;
    const quickRoom = roomManager.createOrReserveRoom({ mode: 'CLASSIC', maxPlayers: 4 });
    const webAppUrl = config.appUrl
      ? `${config.appUrl}/?room=${encodeURIComponent(quickRoom.roomId)}`
      : buildMiniAppJoinUrl(config, quickRoom.roomId);

    const inlineKeyboard: Record<string, unknown>[][] = [
      [{ text: 'Challenge friends in a chat', switch_inline_query: '' }],
    ];

    if (config.appUrl.startsWith('https://')) {
      inlineKeyboard.unshift([{ text: 'Open Ludo Arena', web_app: { url: webAppUrl } }]);
    }

    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      text: [
        '<b>Welcome to Ludo Arena!</b>',
        'Play real-time 2 to 4 player Ludo right inside your Telegram chats.',
        '',
        'Tap <b>Challenge friends in a chat</b> below or type <code>@' +
          escapeHtml(config.botUsername || 'YourBot') +
          '</code> in any group chat to drop an invite card.',
      ].join('\n'),
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
    return;
  }

  // 2. Inline Query (@YourBot in any DM or Group Chat)
  if (update.inline_query) {
    const { id: queryId, from } = update.inline_query;
    const senderName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || 'A friend';

    const classicCode = generateRoomCode();
    const quickCode = generateRoomCode();
    roomManager.createOrReserveRoom({ roomId: classicCode, mode: 'CLASSIC', maxPlayers: 4 });
    roomManager.createOrReserveRoom({ roomId: quickCode, mode: 'QUICK', maxPlayers: 4 });

    const classicJoinUrl = buildMiniAppJoinUrl(config, classicCode);
    const quickJoinUrl = buildMiniAppJoinUrl(config, quickCode);

    const results = [
      {
        type: 'article',
        id: `classic_${classicCode}`,
        title: 'Play Ludo Arena — Classic (2–4 Players)',
        description: 'All 4 tokens in yard · Safe star tiles · Bonus rolls on 6 or capture',
        input_message_content: {
          message_text: buildChallengeMessageHtml(senderName, 'CLASSIC'),
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [[{ text: 'Join the game', url: classicJoinUrl }]],
        },
      },
      {
        type: 'article',
        id: `quick_${quickCode}`,
        title: 'Play Ludo Arena — Quick Match (2–4 Players)',
        description: 'Fast 3-minute game · 1 token starts out · First to 2 tokens Home wins',
        input_message_content: {
          message_text: buildChallengeMessageHtml(senderName, 'QUICK'),
          parse_mode: 'HTML',
        },
        reply_markup: {
          inline_keyboard: [[{ text: 'Join the game', url: quickJoinUrl }]],
        },
      },
    ];

    await callTelegramApi(config.botToken, 'answerInlineQuery', {
      inline_query_id: queryId,
      results,
      cache_time: 0,
      is_personal: true,
    });
    return;
  }

  // 3. Chosen Inline Result — links the posted Telegram chat card to our live Room ID
  if (update.chosen_inline_result?.inline_message_id) {
    const { result_id: resultId, inline_message_id: inlineMessageId } = update.chosen_inline_result;
    const parts = resultId.split('_');
    const roomCode = parts[1];
    if (roomCode) {
      roomManager.attachInlineMessage(roomCode, inlineMessageId);
    }
  }
}

export async function registerTelegramWebhook(
  config: TelegramConfig,
): Promise<{ ok: boolean; description?: string; webhookUrl?: string }> {
  if (!config.botToken) {
    return { ok: false, description: 'Set TELEGRAM_BOT_TOKEN in server environment secrets first.' };
  }
  if (!config.appUrl || !config.appUrl.startsWith('https://')) {
    return { ok: false, description: 'A public HTTPS APP_URL is required to register a Telegram webhook.' };
  }

  const webhookUrl = `${config.appUrl}/api/telegram/webhook`;
  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ['message', 'inline_query', 'chosen_inline_result'],
  };
  if (config.webhookSecret) {
    payload.secret_token = config.webhookSecret;
  }

  const result = await callTelegramApi(config.botToken, 'setWebhook', payload);
  return { ...result, webhookUrl };
}
