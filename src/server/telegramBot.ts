import crypto from 'node:crypto';
import type { LudoRoomManager, UserIdentity } from './ludoEngine.ts';
import type { GameMode, RoomSnapshot } from '../shared/ludoTypes.ts';
import { buildEncodedRoomCode } from './ludoEngine.ts';

export interface TelegramConfig {
  botToken: string;
  botUsername: string;
  appShortName: string;
  webhookSecret: string;
  appUrl: string;
}

const BANNER_ASSET_PATH = '/src/assets/images/ludo_challenge_banner_1796661678547.jpg';

export function sanitizeShortName(raw?: string): string {
  // Telegram short names only allow a-z, A-Z, 0-9, and underscore (no spaces!)
  const cleaned = (raw ?? '').trim().replace(/[^a-zA-Z0-9_]/g, '');
  return cleaned || 'play';
}

export function getTelegramConfig(fallbackOrigin?: string): TelegramConfig {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME ?? '')
    .trim()
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const appShortName = sanitizeShortName(process.env.TELEGRAM_APP_SHORT_NAME);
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
  const shortName = sanitizeShortName(config.appShortName);
  if (config.botUsername) {
    return `https://t.me/${config.botUsername}/${shortName}?startapp=${encodeURIComponent(roomId)}`;
  }
  if (config.appUrl) {
    return `${config.appUrl}/?room=${encodeURIComponent(roomId)}`;
  }
  return `https://t.me/LudoArenaBot/${shortName}?startapp=${encodeURIComponent(roomId)}`;
}

function buildChallengeCaptionHtml(
  challengerName: string,
  mode: GameMode,
  maxPlayers: number,
  room?: RoomSnapshot,
): string {
  const modeTag = mode === 'QUICK' ? 'Quick' : 'Classic';
  const safeName = escapeHtml(challengerName);

  if (!room || room.players.length === 0) {
    return [
      `<b>${safeName}</b> started a new game of <b>Ludo Arena</b> (${modeTag} · ${maxPlayers}P)`,
      `<blockquote>⏳ Waiting for players to join...</blockquote>`,
    ].join('\n');
  }

  const rosterNames = room.players.map((p) => escapeHtml(p.name)).join(', ');

  if (room.status === 'FINISHED' && room.winnerOrder.length > 0) {
    const winner = room.players.find((p) => p.id === room.winnerOrder[0]);
    const winnerName = escapeHtml(winner?.name ?? 'Champion');
    return [
      `<b>Ludo Arena</b> (${modeTag}) — Match finished`,
      `<blockquote>🏆 <b>${winnerName}</b> won the match!\nPlayers: ${rosterNames}</blockquote>`,
    ].join('\n');
  }

  if (room.status === 'PLAYING') {
    return [
      `<b>${safeName}</b> started a new game of <b>Ludo Arena</b> (${modeTag})`,
      `<blockquote>🎮 Match in progress (${room.players.length}/${room.maxPlayers}): ${rosterNames}</blockquote>`,
    ].join('\n');
  }

  const joinLines = room.players
    .map((p) => `👤 <b>${escapeHtml(p.name)}</b> joined the game.`)
    .join('\n');
  const openCount = room.maxPlayers - room.players.length;
  const footerLine =
    openCount > 0 ? `\n⏳ Waiting for ${openCount} more (${room.players.length}/${room.maxPlayers})...` : '';

  return [
    `<b>${safeName}</b> started a new game of <b>Ludo Arena</b> (${modeTag})`,
    `<blockquote>${joinLines}${footerLine}</blockquote>`,
  ].join('\n');
}

export async function syncTelegramChallengeCard(
  room: RoomSnapshot,
  meta: { inlineMessageId?: string; isPhotoCard?: boolean } | undefined,
  config: TelegramConfig,
): Promise<void> {
  if (!meta?.inlineMessageId || !config.botToken) return;

  const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
  const challengerName = host?.name ?? 'A friend';
  const joinUrl = buildMiniAppJoinUrl(config, room.roomId);

  const buttonLabel =
    room.status === 'FINISHED'
      ? '🔁 Play rematch'
      : room.status === 'PLAYING'
        ? '🎮 Open match'
        : '🕹 Join the game';

  const html = buildChallengeCaptionHtml(challengerName, room.mode, room.maxPlayers, room);
  const replyMarkup = {
    inline_keyboard: [[{ text: buttonLabel, url: joinUrl }]],
  };

  if (meta.isPhotoCard) {
    const res = await callTelegramApi(config.botToken, 'editMessageCaption', {
      inline_message_id: meta.inlineMessageId,
      caption: html,
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
    if (res.ok) return;
  }

  await callTelegramApi(config.botToken, 'editMessageText', {
    inline_message_id: meta.inlineMessageId,
    text: html,
    parse_mode: 'HTML',
    reply_markup: replyMarkup,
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
    chat_type?: 'sender' | 'private' | 'group' | 'supergroup' | 'channel';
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

  // 1. /start command in private chat — guides user to send an inline challenge card to any chat
  if (update.message?.chat?.id && update.message.text?.startsWith('/start')) {
    const chatId = update.message.chat.id;
    const handle = escapeHtml(config.botUsername || 'LudoPlayGameBot');

    await callTelegramApi(config.botToken, 'sendMessage', {
      chat_id: chatId,
      text: [
        '<b>Welcome to Ludo Arena!</b>',
        'Start a game in any DM or group chat — friends tap <b>Join the game</b> on a first-come, first-served basis.',
        '',
        `Tap the button below or type <code>@${handle}</code> inside any chat to drop a live game card.`,
      ].join('\n'),
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '🕹 Start game in a chat', switch_inline_query: '' }]],
      },
    });
    return;
  }

  // 2. Inline Query (@LudoPlayGameBot in any DM or Group Chat)
  if (update.inline_query) {
    const { id: queryId, from, chat_type: chatType } = update.inline_query;
    const senderName =
      [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || 'A friend';

    // Matcho-style smart seat sizing: 2 players in DM/Saved Messages, 4 players in Groups
    const isGroup = chatType === 'group' || chatType === 'supergroup';
    const seatCap: 2 | 4 = isGroup ? 4 : 2;

    const classicCode = buildEncodedRoomCode('CLASSIC', seatCap);
    const quickCode = buildEncodedRoomCode('QUICK', seatCap);
    const hasPublicBanner = config.appUrl.startsWith('https://');
    const bannerUrl = hasPublicBanner ? `${config.appUrl}${BANNER_ASSET_PATH}` : '';

    roomManager.createOrReserveRoom({
      roomId: classicCode,
      mode: 'CLASSIC',
      maxPlayers: seatCap,
      isPhotoCard: hasPublicBanner,
    });
    roomManager.createOrReserveRoom({
      roomId: quickCode,
      mode: 'QUICK',
      maxPlayers: seatCap,
      isPhotoCard: hasPublicBanner,
    });

    const classicJoinUrl = buildMiniAppJoinUrl(config, classicCode);
    const quickJoinUrl = buildMiniAppJoinUrl(config, quickCode);

    const classicCaption = buildChallengeCaptionHtml(senderName, 'CLASSIC', seatCap);
    const quickCaption = buildChallengeCaptionHtml(senderName, 'QUICK', seatCap);

    const results = hasPublicBanner
      ? [
          {
            type: 'photo',
            id: `p_${classicCode}`,
            photo_url: bannerUrl,
            thumbnail_url: bannerUrl,
            photo_width: 1280,
            photo_height: 720,
            title: `Ludo Arena — Classic (${seatCap} Players)`,
            description: 'Roll 6 to deploy · Safe stars · First to 4 Home wins',
            caption: classicCaption,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[{ text: '🕹 Join the game', url: classicJoinUrl }]],
            },
          },
          {
            type: 'photo',
            id: `p_${quickCode}`,
            photo_url: bannerUrl,
            thumbnail_url: bannerUrl,
            photo_width: 1280,
            photo_height: 720,
            title: `Ludo Arena — Quick Match (${seatCap} Players)`,
            description: '1 token starts deployed · Fast first-to-2 Home wins',
            caption: quickCaption,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[{ text: '🕹 Join the game', url: quickJoinUrl }]],
            },
          },
        ]
      : [
          {
            type: 'article',
            id: `a_${classicCode}`,
            title: `Ludo Arena — Classic (${seatCap} Players)`,
            description: 'Roll 6 to deploy · Safe stars · First to 4 Home wins',
            input_message_content: {
              message_text: classicCaption,
              parse_mode: 'HTML',
            },
            reply_markup: {
              inline_keyboard: [[{ text: '🕹 Join the game', url: classicJoinUrl }]],
            },
          },
          {
            type: 'article',
            id: `a_${quickCode}`,
            title: `Ludo Arena — Quick Match (${seatCap} Players)`,
            description: '1 token starts deployed · Fast first-to-2 Home wins',
            input_message_content: {
              message_text: quickCaption,
              parse_mode: 'HTML',
            },
            reply_markup: {
              inline_keyboard: [[{ text: '🕹 Join the game', url: quickJoinUrl }]],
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

  // 3. Chosen Inline Result — links the posted chat card to our live Room ID
  if (update.chosen_inline_result?.inline_message_id) {
    const { result_id: resultId, inline_message_id: inlineMessageId } = update.chosen_inline_result;
    const isPhoto = resultId.startsWith('p_');
    const roomCode = resultId.slice(2);
    if (roomCode) {
      roomManager.attachInlineMessage(roomCode, inlineMessageId, isPhoto);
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
