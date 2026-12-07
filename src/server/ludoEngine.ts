import crypto from 'node:crypto';
import {
  COLOR_ORDER,
  SEAT_ASSIGNMENT_ORDER,
  getGlobalTrackIndex,
  isSafeGlobalTrackIndex,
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
  actionSeq: number;
  socketToPlayerId: Map<string, string>;
  turnTimer?: ReturnType<typeof setTimeout>;
  autoAdvanceTimer?: ReturnType<typeof setTimeout>;
  lastActivityAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TURN_DURATION_MS = 30_000;
const AUTO_ADVANCE_DELAY_MS = 1_100;
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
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
    // Quick Mode starts with 1 token pre-deployed on start tile for fast group matches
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

export class LudoRoomManager {
  private rooms = new Map<string, InternalRoom>();
  private onRoomUpdated: (snapshot: RoomSnapshot, inlineMessageId?: string) => void;
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor(onRoomUpdated: (snapshot: RoomSnapshot, inlineMessageId?: string) => void) {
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
  }): RoomSnapshot {
    let code = options?.roomId ? normalizeRoomCode(options.roomId) : generateRoomCode();
    if (!code || code.length < 4) {
      code = generateRoomCode();
    }
    const existing = this.rooms.get(code);
    if (existing) {
      if (options?.inlineMessageId) {
        existing.inlineMessageId = options.inlineMessageId;
      }
      return this.toSnapshot(existing);
    }

    const mode: GameMode = options?.mode === 'QUICK' ? 'QUICK' : 'CLASSIC';
    const maxPlayers: 2 | 3 | 4 =
      options?.maxPlayers === 2 || options?.maxPlayers === 3 || options?.maxPlayers === 4
        ? options.maxPlayers
        : 4;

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
      activityLog: ['Room opened — waiting for friends to join.'],
      createdAt: now,
      inlineMessageId: options?.inlineMessageId,
      actionSeq: 0,
      socketToPlayerId: new Map(),
      lastActivityAt: now,
    };

    this.rooms.set(code, room);
    return this.toSnapshot(room);
  }

  public attachInlineMessage(roomId: string, inlineMessageId: string): RoomSnapshot | null {
    const code = normalizeRoomCode(roomId);
    const room = this.rooms.get(code);
    if (!room) return null;
    room.inlineMessageId = inlineMessageId;
    room.lastActivityAt = Date.now();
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
      return { ok: false, error: 'Enter a valid 4 to 8 character room code.' };
    }

    let room = this.rooms.get(code);
    if (!room) {
      this.createOrReserveRoom({
        roomId: code,
        mode: defaultOptions?.mode,
        maxPlayers: defaultOptions?.maxPlayers,
      });
      room = this.rooms.get(code)!;
    }

    room.lastActivityAt = Date.now();

    // Idempotent reconnection check: if user already holds a seat, restore it cleanly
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
      return { ok: false, error: 'This match is already in progress.' };
    }

    if (room.players.length >= room.maxPlayers) {
      return { ok: false, error: `Room ${code} is full (${room.maxPlayers}/${room.maxPlayers}).` };
    }

    const usedSeats = new Set(room.players.map((p) => p.seatIndex));
    const nextSeat = SEAT_ASSIGNMENT_ORDER.find((seat) => !usedSeats.has(seat));
    if (nextSeat === undefined) {
      return { ok: false, error: 'No open seats remaining in this room.' };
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
    };

    room.players.push(newPlayer);
    room.socketToPlayerId.set(socketId, user.id);

    if (!room.hostId || !room.players.some((p) => p.id === room.hostId)) {
      room.hostId = user.id;
    }

    this.pushActivity(room, `${newPlayer.name} joined the game.`);
    this.setAction(room, {
      type: 'PLAYER_JOINED',
      actorId: newPlayer.id,
      actorName: newPlayer.name,
      actorColor: newPlayer.color,
      message: `${newPlayer.name} joined the room`,
    });

    this.emitState(room);
    return { ok: true, room: this.toSnapshot(room) };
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
      return { ok: false, error: 'At least 2 human players are required to start.' };
    }

    // Order players clockwise around the board (0 -> 1 -> 2 -> 3)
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
    const dice = crypto.randomInt(1, 7);
    room.currentDice = dice;
    room.lastActivityAt = Date.now();

    if (dice === 6) {
      room.consecutiveSixes += 1;
    } else {
      room.consecutiveSixes = 0;
    }

    // Classic rule: three consecutive 6s forfeit the turn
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
        message: `${activePlayer.name} rolled ${dice} — no legal moves`,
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
    return { ok: true, room: this.toSnapshot(room) };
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

    // Check captures on the shared 52-tile outer ring (non-safe squares only)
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

    // End match once first player finishes (2p) or only 1 player remains unfinished (3p/4p)
    const unfinishedPlayers = room.players.filter((p) => !room.winnerOrder.includes(p.id));
    if (room.winnerOrder.length >= 1 && (room.players.length === 2 || unfinishedPlayers.length <= 1)) {
      // Append remaining players sorted by finished tokens then total progress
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
        message: `${champion.name} wins the Ludo match!`,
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
          ? `${activePlayer.name} finished all tokens!`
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
          ? `${activePlayer.name} moved and gets a bonus roll`
          : `${activePlayer.name} moved a token`,
      });
    }

    if (bonusRoll) {
      room.turnPhase = 'AWAIT_ROLL';
      room.validTokenIds = [];
      room.currentDice = null;
      this.scheduleTurnTimer(room);
      this.emitState(room);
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
    this.pushActivity(room, 'Room reset for a rematch.');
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
      room.players.splice(playerIdx, 1);
      if (room.hostId === userId) {
        room.hostId = room.players[0]?.id ?? '';
      }
      this.pushActivity(room, `${player.name} left the room.`);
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
      this.emitState(room);
    }
  }

  public handleSocketDisconnect(socketId: string): void {
    for (const room of this.rooms.values()) {
      const playerId = room.socketToPlayerId.get(socketId);
      if (!playerId) continue;
      room.socketToPlayerId.delete(socketId);

      // Check if player still has another open socket in this room
      const stillConnected = Array.from(room.socketToPlayerId.values()).includes(playerId);
      if (!stillConnected) {
        const player = room.players.find((p) => p.id === playerId);
        if (player) {
          player.connected = false;
          this.emitState(room);
        }
      }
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
  }

  private scheduleTurnTimer(room: InternalRoom): void {
    this.clearTimers(room);
    room.turnDeadline = Date.now() + TURN_DURATION_MS;
    room.turnTimer = setTimeout(() => {
      if (room.status !== 'PLAYING') return;
      const active = room.players[room.turnIndex];
      if (!active) return;

      // If waiting for a move and a valid token exists, auto-move the furthest token; otherwise skip turn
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
    this.onRoomUpdated(this.toSnapshot(room), room.inlineMessageId);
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
