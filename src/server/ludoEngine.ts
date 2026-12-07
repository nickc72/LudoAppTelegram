import crypto from 'node:crypto';
import {
  ALLOWED_EMOJIS,
  COLOR_ORDER,
  SEAT_ASSIGNMENT_ORDER,
  getGlobalTrackIndex,
  isSafeGlobalTrackIndex,
  type AllowedEmoji,
  type EmojiReactionEvent,
  type GameMode,
  type LastActionEvent,
  type PlayerState,
  type RoomSnapshot,
  type TokenState,
} from '../shared/ludoTypes.ts';

export interface UserIdentity {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  isTelegramUser: boolean;
}

interface InternalRoom extends RoomSnapshot {
  inlineMessageId?: string;
  isPhotoCard?: boolean;
  actionSeq: number;
  socketToPlayerId: Map<string, string>;
  diceBag: number[];
  lastEmojiAtByPlayer: Map<string, number>;
  turnTimer?: ReturnType<typeof setTimeout>;
  autoAdvanceTimer?: ReturnType<typeof setTimeout>;
  autoStartTimer?: ReturnType<typeof setTimeout>;
  botActionTimer?: ReturnType<typeof setTimeout>;
  lastActivityAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = ['Rookie Bot', 'Tactician Bot', 'Grandmaster Bot'];
const TURN_DURATION_MS = 30_000;
const AUTO_ADVANCE_DELAY_MS = 2_100;
const AUTO_START_DELAY_MS = 1_100;
const BOT_ROLL_DELAY_MS = 1_400;
const BOT_MOVE_DELAY_MS = 1_750;
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 12);
}

export function parseRoomDefaultsFromCode(code: string): {
  mode: GameMode;
  maxPlayers: 2 | 3 | 4;
} {
  const match = /^([CQ])([234])_[A-Z0-9]{4,8}$/.exec(code);
  if (match) {
    const mode: GameMode = match[1] === 'Q' ? 'QUICK' : 'CLASSIC';
    const maxPlayers = Number(match[2]) as 2 | 3 | 4;
    return { mode, maxPlayers };
  }
  return { mode: 'CLASSIC', maxPlayers: 4 };
}

export function buildEncodedRoomCode(mode: GameMode, maxPlayers: 2 | 3 | 4): string {
  const prefix = `${mode === 'QUICK' ? 'Q' : 'C'}${maxPlayers}_`;
  return `${prefix}${generateRoomCode()}`;
}

export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || 'Player';
}

export function sanitizeAvatarUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function createInitialTokens(mode: GameMode): TokenState[] {
  return [0, 1, 2, 3].map((id) => ({
    id,
    progress: mode === 'QUICK' && id === 0 ? 0 : -1,
  }));
}

function computeValidTokenIds(player: PlayerState, dice: number): number[] {
  const valid: number[] = [];
  for (const token of player.tokens) {
    if (token.progress === 56) continue;
    if (token.progress === -1) {
      if (dice === 6) {
        valid.push(token.id);
      }
    } else if (token.progress + dice <= 56) {
      valid.push(token.id);
    }
  }
  return valid;
}

/**
 * Tactical Ludo heuristic for bot opponents:
 * prioritizes reaching Home, capturing opponents, deploying on 6,
 * landing on Safe Star tiles, entering Home stretch, and escaping threats.
 */
function pickSmartBotToken(room: InternalRoom, bot: PlayerState, dice: number): number {
  const valid = room.validTokenIds;
  if (valid.length <= 1) return valid[0] ?? 0;

  let bestTokenId = valid[0];
  let bestScore = -Infinity;

  for (const tokenId of valid) {
    const token = bot.tokens.find((t) => t.id === tokenId);
    if (!token) continue;

    const from = token.progress;
    const to = from === -1 ? 0 : from + dice;
    let score = 0;

    // 1. Reaching Home center triangle
    if (to === 56) score += 1200;

    // 2. Deploying out of Home Yard on a 6
    if (from === -1 && to === 0) score += 520;

    // 3. Capturing an opponent token on a non-safe shared tile
    const landingTrackIdx = getGlobalTrackIndex(bot.color, to);
    if (landingTrackIdx !== null && !isSafeGlobalTrackIndex(landingTrackIdx)) {
      let capturesAny = false;
      for (const opp of room.players) {
        if (opp.id === bot.id) continue;
        for (const oppTok of opp.tokens) {
          const oppIdx = getGlobalTrackIndex(opp.color, oppTok.progress);
          if (oppIdx !== null && oppIdx === landingTrackIdx) {
            capturesAny = true;
          }
        }
      }
      if (capturesAny) score += 900;
    }

    // 4. Landing on a safe Star or Start tile
    if (landingTrackIdx !== null && isSafeGlobalTrackIndex(landingTrackIdx)) {
      score += 340;
    }

    // 5. Entering safe colored Home Column
    if (from <= 50 && to >= 51 && to < 56) {
      score += 290;
    }

    // 6. Check if currently in danger (opponent 1..6 tiles behind on non-safe tile)
    const currentTrackIdx = getGlobalTrackIndex(bot.color, from);
    if (currentTrackIdx !== null && !isSafeGlobalTrackIndex(currentTrackIdx)) {
      for (const opp of room.players) {
        if (opp.id === bot.id) continue;
        for (const oppTok of opp.tokens) {
          const oppIdx = getGlobalTrackIndex(opp.color, oppTok.progress);
          if (oppIdx === null) continue;
          const dist = (currentTrackIdx - oppIdx + 52) % 52;
          if (dist >= 1 && dist <= 6) {
            score += 200; // Reward escaping immediate capture threat
          }
        }
      }
    }

    // 7. Slightly penalize leaving a safe tile unless capturing or entering home stretch
    if (currentTrackIdx !== null && isSafeGlobalTrackIndex(currentTrackIdx) && to <= 50) {
      score -= 60;
    }

    // 8. Prefer advancing tokens closer to Home + small tie-breaker
    score += Math.max(0, to) * 3;

    if (score > bestScore) {
      bestScore = score;
      bestTokenId = tokenId;
    }
  }

  return bestTokenId;
}

export class LudoRoomManager {
  private rooms = new Map<string, InternalRoom>();
  private onRoomUpdated: (
    snapshot: RoomSnapshot,
    meta?: { inlineMessageId?: string; isPhotoCard?: boolean },
  ) => void;
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor(
    onRoomUpdated: (
      snapshot: RoomSnapshot,
      meta?: { inlineMessageId?: string; isPhotoCard?: boolean },
    ) => void,
  ) {
    this.onRoomUpdated = onRoomUpdated;
    this.cleanupInterval = setInterval(() => this.pruneExpiredRooms(), 10 * 60 * 1000);
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
    }
    this.rooms.clear();
  }

  public getSnapshot(roomId: string): RoomSnapshot | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    return room ? this.toSnapshot(room) : null;
  }

  public createOrReserveRoom(options?: {
    roomId?: string;
    mode?: GameMode;
    maxPlayers?: 2 | 3 | 4;
    inlineMessageId?: string;
    isPhotoCard?: boolean;
  }): RoomSnapshot {
    const requestedMode: GameMode = options?.mode === 'QUICK' ? 'QUICK' : 'CLASSIC';
    const requestedMax: 2 | 3 | 4 =
      options?.maxPlayers === 2 || options?.maxPlayers === 3 || options?.maxPlayers === 4
        ? options.maxPlayers
        : 4;

    let code = options?.roomId
      ? normalizeRoomCode(options.roomId)
      : buildEncodedRoomCode(requestedMode, requestedMax);

    if (!code || code.length < 4) {
      code = buildEncodedRoomCode(requestedMode, requestedMax);
    }

    const existing = this.rooms.get(code);
    if (existing) {
      if (options?.inlineMessageId) {
        existing.inlineMessageId = options.inlineMessageId;
      }
      if (typeof options?.isPhotoCard === 'boolean') {
        existing.isPhotoCard = options.isPhotoCard;
      }
      return this.toSnapshot(existing);
    }

    const parsedDefaults = parseRoomDefaultsFromCode(code);
    const mode = options?.mode ?? parsedDefaults.mode;
    const maxPlayers = options?.maxPlayers ?? parsedDefaults.maxPlayers;

    const now = Date.now();
    const room: InternalRoom = {
      roomId: code,
      hostId: '',
      mode,
      maxPlayers,
      tokensToWin: mode === 'QUICK' ? 2 : 4,
      status: 'WAITING',
      players: [],
      turnIndex: 0,
      turnPhase: 'AWAIT_ROLL',
      currentDice: null,
      consecutiveSixes: 0,
      validTokenIds: [],
      turnDeadline: null,
      winnerOrder: [],
      lastAction: null,
      activityLog: ['Waiting for players to join...'],
      createdAt: now,
      inlineMessageId: options?.inlineMessageId,
      isPhotoCard: options?.isPhotoCard,
      actionSeq: 0,
      socketToPlayerId: new Map(),
      diceBag: [],
      lastEmojiAtByPlayer: new Map(),
      lastActivityAt: now,
    };

    this.rooms.set(code, room);
    return this.toSnapshot(room);
  }

  public attachInlineMessage(
    roomId: string,
    inlineMessageId: string,
    isPhotoCard = true,
  ): RoomSnapshot | null {
    const code = normalizeRoomCode(roomId);
    let room = this.rooms.get(code);
    if (!room) {
      this.createOrReserveRoom({ roomId: code, inlineMessageId, isPhotoCard });
      room = this.rooms.get(code)!;
    } else {
      room.inlineMessageId = inlineMessageId;
      room.isPhotoCard = isPhotoCard;
      room.lastActivityAt = Date.now();
    }
    return this.toSnapshot(room);
  }

  public joinRoom(
    roomId: string,
    socketId: string,
    user: UserIdentity,
    defaultOptions?: { mode?: GameMode; maxPlayers?: 2 | 3 | 4 },
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const code = normalizeRoomCode(roomId);
    if (!code || code.length < 4) {
      return { ok: false, error: 'Invalid game invite link.' };
    }

    let room = this.rooms.get(code);
    if (!room) {
      const defaults = parseRoomDefaultsFromCode(code);
      this.createOrReserveRoom({
        roomId: code,
        mode: defaultOptions?.mode ?? defaults.mode,
        maxPlayers: defaultOptions?.maxPlayers ?? defaults.maxPlayers,
      });
      room = this.rooms.get(code)!;
    }

    room.lastActivityAt = Date.now();

    const existingPlayer = room.players.find((p) => p.id === user.id);
    if (existingPlayer) {
      existingPlayer.connected = true;
      existingPlayer.name = sanitizeDisplayName(user.name);
      if (user.username) existingPlayer.username = user.username;
      const safeAvatar = sanitizeAvatarUrl(user.avatarUrl);
      if (safeAvatar) existingPlayer.avatarUrl = safeAvatar;
      room.socketToPlayerId.set(socketId, user.id);
      if (!room.hostId) {
        room.hostId = user.id;
      }
      this.emitState(room);
      return { ok: true, room: this.toSnapshot(room) };
    }

    if (room.status !== 'WAITING') {
      return { ok: false, error: 'This match has already started. Start a new game in your chat!' };
    }

    if (room.players.length >= room.maxPlayers) {
      return {
        ok: false,
        error: `This game is full (${room.maxPlayers}/${room.maxPlayers} seats taken). Start a new game in your chat!`,
      };
    }

    const usedSeats = new Set(room.players.map((p) => p.seatIndex));
    const nextSeat = SEAT_ASSIGNMENT_ORDER.find((seat) => !usedSeats.has(seat));
    if (nextSeat === undefined) {
      return { ok: false, error: 'No open seats remaining in this game.' };
    }

    const newPlayer: PlayerState = {
      id: user.id,
      name: sanitizeDisplayName(user.name),
      username: user.username,
      avatarUrl: sanitizeAvatarUrl(user.avatarUrl),
      color: COLOR_ORDER[nextSeat],
      seatIndex: nextSeat,
      connected: true,
      tokens: createInitialTokens(room.mode),
      captures: 0,
      isTelegramUser: user.isTelegramUser,
      isBot: false,
    };

    room.players.push(newPlayer);
    room.socketToPlayerId.set(socketId, user.id);

    if (!room.hostId || !room.players.some((p) => p.id === room.hostId && !p.isBot)) {
      room.hostId = user.id;
    }

    this.pushActivity(room, `${newPlayer.name} joined the game.`);
    this.setAction(room, {
      type: 'PLAYER_JOINED',
      actorId: newPlayer.id,
      actorName: newPlayer.name,
      actorColor: newPlayer.color,
      message: `${newPlayer.name} joined the game`,
    });

    this.emitState(room);

    if (room.players.length >= room.maxPlayers && room.status === 'WAITING') {
      if (room.autoStartTimer) clearTimeout(room.autoStartTimer);
      room.autoStartTimer = setTimeout(() => {
        if (room.status === 'WAITING' && room.players.length >= 2) {
          this.startMatch(room.roomId, room.hostId);
        }
      }, AUTO_START_DELAY_MS);
    }

    return { ok: true, room: this.toSnapshot(room) };
  }

  /**
   * Lets a player instantly launch a solo match against 1 to 3 smart server-side Ludo bots.
   */
  public createSoloBotMatch(
    socketId: string,
    user: UserIdentity,
    options: { mode: GameMode; totalPlayers: 2 | 4 },
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const code = buildEncodedRoomCode(options.mode, options.totalPlayers);
    this.createOrReserveRoom({
      roomId: code,
      mode: options.mode,
      maxPlayers: options.totalPlayers,
    });

    const joined = this.joinRoom(code, socketId, user, {
      mode: options.mode,
      maxPlayers: options.totalPlayers,
    });
    if (!joined.ok) return joined;

    const room = this.rooms.get(code)!;
    const botsNeeded = options.totalPlayers - 1;
    for (let i = 0; i < botsNeeded; i++) {
      this.appendBotToRoom(room);
    }

    return this.startMatch(code, user.id);
  }

  /**
   * Lets the host fill an open seat in the waiting room with a bot player.
   */
  public addBotToRoom(
    roomId: string,
    userId: string,
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== userId) return { ok: false, error: 'Only the host can add bots.' };
    if (room.status !== 'WAITING') return { ok: false, error: 'Match has already started.' };
    if (room.players.length >= room.maxPlayers) {
      return { ok: false, error: 'All seats are already filled.' };
    }

    this.appendBotToRoom(room);
    this.emitState(room);

    if (room.players.length >= room.maxPlayers && room.status === 'WAITING') {
      if (room.autoStartTimer) clearTimeout(room.autoStartTimer);
      room.autoStartTimer = setTimeout(() => {
        if (room.status === 'WAITING' && room.players.length >= 2) {
          this.startMatch(room.roomId, room.hostId);
        }
      }, AUTO_START_DELAY_MS);
    }

    return { ok: true, room: this.toSnapshot(room) };
  }

  private appendBotToRoom(room: InternalRoom): void {
    const usedSeats = new Set(room.players.map((p) => p.seatIndex));
    const nextSeat = SEAT_ASSIGNMENT_ORDER.find((seat) => !usedSeats.has(seat));
    if (nextSeat === undefined) return;

    const existingBotCount = room.players.filter((p) => p.isBot).length;
    const botName = BOT_NAMES[existingBotCount % BOT_NAMES.length];
    const botId = `bot_${room.roomId}_${nextSeat}`;

    const botPlayer: PlayerState = {
      id: botId,
      name: botName,
      color: COLOR_ORDER[nextSeat],
      seatIndex: nextSeat,
      connected: true,
      tokens: createInitialTokens(room.mode),
      captures: 0,
      isTelegramUser: false,
      isBot: true,
    };

    room.players.push(botPlayer);
    room.lastActivityAt = Date.now();
    this.pushActivity(room, `${botPlayer.name} joined the game.`);
    this.setAction(room, {
      type: 'PLAYER_JOINED',
      actorId: botPlayer.id,
      actorName: botPlayer.name,
      actorColor: botPlayer.color,
      message: `${botPlayer.name} joined the game`,
    });
  }

  public configureRoom(
    roomId: string,
    userId: string,
    config: { mode?: GameMode; maxPlayers?: 2 | 3 | 4 },
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== userId) return { ok: false, error: 'Only the host can change room settings.' };
    if (room.status !== 'WAITING') return { ok: false, error: 'Cannot change rules after the match starts.' };

    if (config.mode === 'CLASSIC' || config.mode === 'QUICK') {
      room.mode = config.mode;
      room.tokensToWin = config.mode === 'QUICK' ? 2 : 4;
      for (const p of room.players) {
        p.tokens = createInitialTokens(room.mode);
      }
    }

    if (config.maxPlayers === 2 || config.maxPlayers === 3 || config.maxPlayers === 4) {
      if (config.maxPlayers < room.players.length) {
        return {
          ok: false,
          error: `Already ${room.players.length} players in the room.`,
        };
      }
      room.maxPlayers = config.maxPlayers;
    }

    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public startMatch(
    roomId: string,
    userId: string,
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== userId) return { ok: false, error: 'Only the host can start the match.' };
    if (room.status !== 'WAITING') return { ok: false, error: 'Match has already started.' };
    if (room.players.length < 2) {
      return { ok: false, error: 'At least 2 players are required to start.' };
    }

    this.clearTimers(room);

    room.players.sort((a, b) => a.seatIndex - b.seatIndex);
    for (const p of room.players) {
      p.tokens = createInitialTokens(room.mode);
      p.captures = 0;
    }

    room.status = 'PLAYING';
    room.turnIndex = 0;
    room.turnPhase = 'AWAIT_ROLL';
    room.currentDice = null;
    room.consecutiveSixes = 0;
    room.validTokenIds = [];
    room.winnerOrder = [];
    room.lastActivityAt = Date.now();

    const firstPlayer = room.players[0];
    this.pushActivity(
      room,
      `Match started (${room.mode === 'QUICK' ? 'Quick' : 'Classic'}) — ${firstPlayer.name} rolls first.`,
    );
    this.setAction(room, {
      type: 'MATCH_STARTED',
      actorId: firstPlayer.id,
      actorName: firstPlayer.name,
      actorColor: firstPlayer.color,
      message: `${firstPlayer.name} rolls first`,
    });

    this.scheduleTurnTimer(room);
    this.emitState(room);
    this.scheduleBotTurnIfNeeded(room);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public rollDice(
    roomId: string,
    userId: string,
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.status !== 'PLAYING') return { ok: false, error: 'Match is not active.' };

    const activePlayer = room.players[room.turnIndex];
    if (!activePlayer || activePlayer.id !== userId) {
      return { ok: false, error: 'Wait for your turn to roll.' };
    }
    if (room.turnPhase !== 'AWAIT_ROLL') {
      return { ok: false, error: 'Select a highlighted token to move.' };
    }

    this.clearTimers(room);
    const dice = this.drawBalancedDie(room);
    room.currentDice = dice;
    room.lastActivityAt = Date.now();

    if (dice === 6) {
      room.consecutiveSixes += 1;
    } else {
      room.consecutiveSixes = 0;
    }

    if (room.consecutiveSixes >= 3) {
      room.validTokenIds = [];
      room.consecutiveSixes = 0;
      this.setAction(room, {
        type: 'TRIPLE_SIX_FORFEIT',
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        actorColor: activePlayer.color,
        dice,
        message: `${activePlayer.name} rolled three 6s — turn forfeited`,
      });
      this.emitState(room);
      room.autoAdvanceTimer = setTimeout(() => this.advanceTurn(room), AUTO_ADVANCE_DELAY_MS);
      return { ok: true, room: this.toSnapshot(room) };
    }

    const validTokenIds = computeValidTokenIds(activePlayer, dice);
    room.validTokenIds = validTokenIds;

    if (validTokenIds.length === 0) {
      this.setAction(room, {
        type: 'NO_MOVES',
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        actorColor: activePlayer.color,
        dice,
        message: `${activePlayer.name} rolled ${dice} — no moves`,
      });
      this.emitState(room);
      room.autoAdvanceTimer = setTimeout(() => this.advanceTurn(room), AUTO_ADVANCE_DELAY_MS);
      return { ok: true, room: this.toSnapshot(room) };
    }

    room.turnPhase = 'AWAIT_MOVE';
    this.setAction(room, {
      type: 'ROLLED',
      actorId: activePlayer.id,
      actorName: activePlayer.name,
      actorColor: activePlayer.color,
      dice,
      message: `${activePlayer.name} rolled ${dice}`,
    });

    this.scheduleTurnTimer(room);
    this.emitState(room);
    this.scheduleBotTurnIfNeeded(room);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public createEmojiReaction(
    roomId: string,
    userId: string,
    rawEmoji: unknown,
  ): { ok: true; event: EmojiReactionEvent } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };

    const player = room.players.find((p) => p.id === userId);
    if (!player) return { ok: false, error: 'Only seated players can send reactions.' };

    if (typeof rawEmoji !== 'string' || !(ALLOWED_EMOJIS as readonly string[]).includes(rawEmoji)) {
      return { ok: false, error: 'Unsupported emoji reaction.' };
    }

    const now = Date.now();
    const lastSent = room.lastEmojiAtByPlayer.get(userId) ?? 0;
    if (now - lastSent < 900) {
      return { ok: false, error: 'Wait a moment before sending another emoji.' };
    }

    room.lastEmojiAtByPlayer.set(userId, now);
    room.lastActivityAt = now;

    return {
      ok: true,
      event: {
        id: `${now}_${crypto.randomBytes(3).toString('hex')}`,
        playerId: player.id,
        playerName: player.name,
        color: player.color,
        seatIndex: player.seatIndex,
        emoji: rawEmoji as AllowedEmoji,
        timestamp: now,
      },
    };
  }

  private drawBalancedDie(room: InternalRoom): number {
    if (room.diceBag.length === 0) {
      const fresh = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        const tmp = fresh[i];
        fresh[i] = fresh[j];
        fresh[j] = tmp;
      }
      room.diceBag = fresh;
    }

    let pick = room.diceBag.pop()!;
    // Dampen immediate back-to-back 6 streaks so 6s stay natural and never flood the match
    if (pick === 6 && room.consecutiveSixes >= 1 && room.diceBag.length > 0) {
      const nonSixIdx = room.diceBag.findIndex((v) => v !== 6);
      if (nonSixIdx !== -1 && crypto.randomInt(0, 100) < 65) {
        const swap = room.diceBag[nonSixIdx];
        room.diceBag[nonSixIdx] = pick;
        pick = swap;
      }
    }
    return pick;
  }

  public moveToken(
    roomId: string,
    userId: string,
    tokenId: number,
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.status !== 'PLAYING') return { ok: false, error: 'Match is not active.' };

    const activePlayer = room.players[room.turnIndex];
    if (!activePlayer || activePlayer.id !== userId) {
      return { ok: false, error: 'It is not your turn.' };
    }
    if (room.turnPhase !== 'AWAIT_MOVE' || room.currentDice === null) {
      return { ok: false, error: 'Roll the dice before moving a token.' };
    }
    if (!room.validTokenIds.includes(tokenId)) {
      return { ok: false, error: 'That token cannot make a legal move.' };
    }

    this.clearTimers(room);
    const dice = room.currentDice;
    const token = activePlayer.tokens.find((t) => t.id === tokenId);
    if (!token) return { ok: false, error: 'Token not found.' };

    const fromProgress = token.progress;
    const toProgress = fromProgress === -1 ? 0 : fromProgress + dice;
    token.progress = toProgress;
    room.lastActivityAt = Date.now();

    let capturedPlayer: PlayerState | null = null;
    let capturedTokenId: number | undefined;

    const landingTrackIdx = getGlobalTrackIndex(activePlayer.color, toProgress);
    if (landingTrackIdx !== null && !isSafeGlobalTrackIndex(landingTrackIdx)) {
      for (const opponent of room.players) {
        if (opponent.id === activePlayer.id) continue;
        for (const oppToken of opponent.tokens) {
          const oppIdx = getGlobalTrackIndex(opponent.color, oppToken.progress);
          if (oppIdx !== null && oppIdx === landingTrackIdx) {
            oppToken.progress = -1;
            activePlayer.captures += 1;
            capturedPlayer = opponent;
            capturedTokenId = oppToken.id;
          }
        }
      }
    }

    const reachedHome = toProgress === 56;
    const finishedCount = activePlayer.tokens.filter((t) => t.progress === 56).length;
    const playerJustWon =
      finishedCount >= room.tokensToWin && !room.winnerOrder.includes(activePlayer.id);

    if (playerJustWon) {
      room.winnerOrder.push(activePlayer.id);
    }

    const unfinishedPlayers = room.players.filter((p) => !room.winnerOrder.includes(p.id));
    if (room.winnerOrder.length >= 1 && (room.players.length === 2 || unfinishedPlayers.length <= 1)) {
      const remainingSorted = [...unfinishedPlayers].sort((a, b) => {
        const finDiff =
          b.tokens.filter((t) => t.progress === 56).length -
          a.tokens.filter((t) => t.progress === 56).length;
        if (finDiff !== 0) return finDiff;
        const progA = a.tokens.reduce((sum, t) => sum + Math.max(0, t.progress + 1), 0);
        const progB = b.tokens.reduce((sum, t) => sum + Math.max(0, t.progress + 1), 0);
        return progB - progA;
      });
      for (const rem of remainingSorted) {
        room.winnerOrder.push(rem.id);
      }

      const champion = room.players.find((p) => p.id === room.winnerOrder[0]) ?? activePlayer;
      room.status = 'FINISHED';
      room.turnPhase = 'AWAIT_ROLL';
      room.validTokenIds = [];
      room.turnDeadline = null;
      this.pushActivity(room, `${champion.name} won the match!`);
      this.setAction(room, {
        type: 'MATCH_FINISHED',
        actorId: champion.id,
        actorName: champion.name,
        actorColor: champion.color,
        dice,
        tokenId,
        fromProgress,
        toProgress,
        message: `${champion.name} wins!`,
      });
      this.emitState(room);
      return { ok: true, room: this.toSnapshot(room) };
    }

    const bonusRoll = !playerJustWon && (dice === 6 || capturedPlayer !== null || reachedHome);

    if (capturedPlayer) {
      this.setAction(room, {
        type: 'CAPTURED',
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        actorColor: activePlayer.color,
        dice,
        tokenId,
        fromProgress,
        toProgress,
        capturedPlayerName: capturedPlayer.name,
        capturedColor: capturedPlayer.color,
        capturedTokenId,
        bonusRoll,
        message: `${activePlayer.name} captured ${capturedPlayer.name} — bonus roll!`,
      });
    } else if (reachedHome) {
      this.setAction(room, {
        type: 'TOKEN_HOME',
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        actorColor: activePlayer.color,
        dice,
        tokenId,
        fromProgress,
        toProgress,
        bonusRoll,
        message: playerJustWon
          ? `${activePlayer.name} finished!`
          : `${activePlayer.name} reached Home — bonus roll!`,
      });
    } else {
      this.setAction(room, {
        type: 'MOVED',
        actorId: activePlayer.id,
        actorName: activePlayer.name,
        actorColor: activePlayer.color,
        dice,
        tokenId,
        fromProgress,
        toProgress,
        bonusRoll,
        message: bonusRoll
          ? `${activePlayer.name} rolled 6 — bonus roll!`
          : `${activePlayer.name} moved`,
      });
    }

    if (bonusRoll) {
      room.turnPhase = 'AWAIT_ROLL';
      room.validTokenIds = [];
      room.currentDice = null;
      this.scheduleTurnTimer(room);
      this.emitState(room);
      this.scheduleBotTurnIfNeeded(room);
      return { ok: true, room: this.toSnapshot(room) };
    }

    this.advanceTurn(room);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public rematchRoom(
    roomId: string,
    userId: string,
  ): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return { ok: false, error: 'Room not found.' };
    if (!room.players.some((p) => p.id === userId)) {
      return { ok: false, error: 'Only players in this room can start a rematch.' };
    }

    this.clearTimers(room);
    room.status = 'WAITING';
    room.turnIndex = 0;
    room.turnPhase = 'AWAIT_ROLL';
    room.currentDice = null;
    room.consecutiveSixes = 0;
    room.validTokenIds = [];
    room.turnDeadline = null;
    room.winnerOrder = [];
    for (const p of room.players) {
      p.tokens = createInitialTokens(room.mode);
      p.captures = 0;
    }
    room.lastActivityAt = Date.now();
    this.pushActivity(room, 'Rematch started!');

    // Immediately start the rematch if >= 2 players are already seated (including bots)
    if (room.players.length >= 2) {
      return this.startMatch(room.roomId, room.hostId || userId);
    }

    this.setAction(room, {
      type: 'ROOM_CREATED',
      actorId: userId,
      message: 'Ready for a rematch',
    });
    this.emitState(room);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public leaveRoom(roomId: string, socketId: string, userId: string): void {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return;
    room.socketToPlayerId.delete(socketId);

    const playerIdx = room.players.findIndex((p) => p.id === userId);
    if (playerIdx === -1) return;

    const player = room.players[playerIdx];
    if (room.status === 'WAITING') {
      if (room.autoStartTimer) {
        clearTimeout(room.autoStartTimer);
        room.autoStartTimer = undefined;
      }
      room.players.splice(playerIdx, 1);
      if (room.hostId === userId) {
        room.hostId = room.players.find((p) => !p.isBot)?.id ?? '';
      }
      this.pushActivity(room, `${player.name} left the game.`);
      this.setAction(room, {
        type: 'PLAYER_LEFT',
        actorId: player.id,
        actorName: player.name,
        actorColor: player.color,
        message: `${player.name} left the room`,
      });
      this.emitState(room);
    } else {
      player.connected = false;
      // Stop bot timers if no human players remain connected in a bot match
      const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
      if (!anyHumanConnected) {
        this.clearTimers(room);
      }
      this.emitState(room);
    }
  }

  public handleSocketDisconnect(socketId: string): void {
    for (const room of this.rooms.values()) {
      const playerId = room.socketToPlayerId.get(socketId);
      if (!playerId) continue;
      room.socketToPlayerId.delete(socketId);

      const stillConnected = Array.from(room.socketToPlayerId.values()).includes(playerId);
      if (!stillConnected) {
        const player = room.players.find((p) => p.id === playerId);
        if (player) {
          player.connected = false;
          const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
          if (!anyHumanConnected) {
            this.clearTimers(room);
          }
          this.emitState(room);
        }
      }
    }
  }

  private scheduleBotTurnIfNeeded(room: InternalRoom): void {
    if (room.status !== 'PLAYING') return;
    const active = room.players[room.turnIndex];
    if (!active || !active.isBot) return;

    // Pause bots if all humans disconnected
    if (!room.players.some((p) => !p.isBot && p.connected)) return;

    if (room.botActionTimer) {
      clearTimeout(room.botActionTimer);
    }

    if (room.turnPhase === 'AWAIT_ROLL') {
      room.botActionTimer = setTimeout(() => {
        if (room.status !== 'PLAYING') return;
        const curr = room.players[room.turnIndex];
        if (curr?.id === active.id && room.turnPhase === 'AWAIT_ROLL') {
          this.rollDice(room.roomId, active.id);
        }
      }, BOT_ROLL_DELAY_MS);
    } else if (room.turnPhase === 'AWAIT_MOVE' && room.currentDice !== null) {
      room.botActionTimer = setTimeout(() => {
        if (room.status !== 'PLAYING') return;
        const curr = room.players[room.turnIndex];
        if (curr?.id === active.id && room.turnPhase === 'AWAIT_MOVE' && room.currentDice !== null) {
          const chosenToken = pickSmartBotToken(room, curr, room.currentDice);
          this.moveToken(room.roomId, active.id, chosenToken);
        }
      }, BOT_MOVE_DELAY_MS);
    }
  }

  private advanceTurn(room: InternalRoom): void {
    if (room.status !== 'PLAYING') return;
    this.clearTimers(room);

    const total = room.players.length;
    let nextIndex = (room.turnIndex + 1) % total;
    for (let step = 0; step < total; step++) {
      const candidate = room.players[nextIndex];
      if (candidate && !room.winnerOrder.includes(candidate.id)) {
        break;
      }
      nextIndex = (nextIndex + 1) % total;
    }

    room.turnIndex = nextIndex;
    room.turnPhase = 'AWAIT_ROLL';
    room.currentDice = null;
    room.consecutiveSixes = 0;
    room.validTokenIds = [];
    room.lastActivityAt = Date.now();

    this.scheduleTurnTimer(room);
    this.emitState(room);
    this.scheduleBotTurnIfNeeded(room);
  }

  private scheduleTurnTimer(room: InternalRoom): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    room.turnDeadline = Date.now() + TURN_DURATION_MS;
    room.turnTimer = setTimeout(() => {
      if (room.status !== 'PLAYING') return;
      const active = room.players[room.turnIndex];
      if (!active) return;

      if (room.turnPhase === 'AWAIT_MOVE' && room.validTokenIds.length > 0) {
        const pick = room.validTokenIds[0];
        this.moveToken(room.roomId, active.id, pick);
      } else {
        this.setAction(room, {
          type: 'TURN_TIMEOUT',
          actorId: active.id,
          actorName: active.name,
          actorColor: active.color,
          message: `${active.name} timed out — turn passed`,
        });
        this.advanceTurn(room);
      }
    }, TURN_DURATION_MS);
  }

  private clearTimers(room: InternalRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
    if (room.autoAdvanceTimer) {
      clearTimeout(room.autoAdvanceTimer);
      room.autoAdvanceTimer = undefined;
    }
    if (room.autoStartTimer) {
      clearTimeout(room.autoStartTimer);
      room.autoStartTimer = undefined;
    }
    if (room.botActionTimer) {
      clearTimeout(room.botActionTimer);
      room.botActionTimer = undefined;
    }
  }

  private pushActivity(room: InternalRoom, line: string): void {
    room.activityLog = [...room.activityLog.slice(-4), line];
  }

  private setAction(
    room: InternalRoom,
    partial: Omit<LastActionEvent, 'seq' | 'timestamp'>,
  ): void {
    room.actionSeq += 1;
    room.lastAction = {
      ...partial,
      seq: room.actionSeq,
      timestamp: Date.now(),
    };
  }

  private emitState(room: InternalRoom): void {
    this.onRoomUpdated(this.toSnapshot(room), {
      inlineMessageId: room.inlineMessageId,
      isPhotoCard: room.isPhotoCard,
    });
  }

  private toSnapshot(room: InternalRoom): RoomSnapshot {
    return {
      roomId: room.roomId,
      hostId: room.hostId,
      mode: room.mode,
      maxPlayers: room.maxPlayers,
      tokensToWin: room.tokensToWin,
      status: room.status,
      players: room.players.map((p) => ({
        ...p,
        tokens: p.tokens.map((t) => ({ ...t })),
      })),
      turnIndex: room.turnIndex,
      turnPhase: room.turnPhase,
      currentDice: room.currentDice,
      consecutiveSixes: room.consecutiveSixes,
      validTokenIds: [...room.validTokenIds],
      turnDeadline: room.turnDeadline,
      winnerOrder: [...room.winnerOrder],
      lastAction: room.lastAction ? { ...room.lastAction } : null,
      activityLog: [...room.activityLog],
      createdAt: room.createdAt,
    };
  }

  private pruneExpiredRooms(): void {
    const cutoff = Date.now() - ROOM_IDLE_TTL_MS;
    for (const [code, room] of this.rooms.entries()) {
      if (room.lastActivityAt < cutoff && room.socketToPlayerId.size === 0) {
        this.clearTimers(room);
        this.rooms.delete(code);
      }
    }
  }
}
