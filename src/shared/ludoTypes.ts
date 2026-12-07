export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';
export type GameMode = 'CLASSIC' | 'QUICK';
export type RoomStatus = 'WAITING' | 'PLAYING' | 'FINISHED';
export type TurnPhase = 'AWAIT_ROLL' | 'AWAIT_MOVE';

export interface TokenState {
  id: number; // 0..3
  progress: number; // -1 = yard, 0..50 = outer ring, 51..55 = home stretch, 56 = finished
}

export interface PlayerState {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  color: PlayerColor;
  seatIndex: number; // 0=red (TL), 1=green (TR), 2=yellow (BR), 3=blue (BL)
  connected: boolean;
  tokens: TokenState[];
  captures: number;
  isTelegramUser: boolean;
  isBot?: boolean;
}

export interface LastActionEvent {
  seq: number;
  type:
    | 'ROOM_CREATED'
    | 'PLAYER_JOINED'
    | 'PLAYER_LEFT'
    | 'MATCH_STARTED'
    | 'ROLLED'
    | 'TRIPLE_SIX_FORFEIT'
    | 'NO_MOVES'
    | 'MOVED'
    | 'CAPTURED'
    | 'TOKEN_HOME'
    | 'TURN_TIMEOUT'
    | 'MATCH_FINISHED';
  actorId?: string;
  actorName?: string;
  actorColor?: PlayerColor;
  dice?: number;
  tokenId?: number;
  fromProgress?: number;
  toProgress?: number;
  capturedPlayerName?: string;
  capturedColor?: PlayerColor;
  capturedTokenId?: number;
  bonusRoll?: boolean;
  message: string;
  timestamp: number;
}

export interface RoomSnapshot {
  roomId: string;
  hostId: string;
  mode: GameMode;
  maxPlayers: 2 | 3 | 4;
  tokensToWin: number;
  status: RoomStatus;
  players: PlayerState[];
  turnIndex: number;
  turnPhase: TurnPhase;
  currentDice: number | null;
  consecutiveSixes: number;
  validTokenIds: number[];
  turnDeadline: number | null;
  winnerOrder: string[]; // player IDs in finish order
  lastAction: LastActionEvent | null;
  activityLog: string[]; // concise recent room events for the live Telegram card
  createdAt: number;
}

export const ALLOWED_EMOJIS = ['😂', '🔥', '😎', '😱', '👏', '😤'] as const;
export type AllowedEmoji = (typeof ALLOWED_EMOJIS)[number];

export interface EmojiReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  color: PlayerColor;
  seatIndex: number;
  emoji: AllowedEmoji;
  timestamp: number;
}

export interface GridCoord {
  row: number;
  col: number;
}

export const COLOR_ORDER: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'] as const;

// Seat assignment order ensures 2-player games are diagonally opposite (Red TL vs Yellow BR)
export const SEAT_ASSIGNMENT_ORDER: readonly number[] = [0, 2, 1, 3] as const;

export const START_OFFSET_BY_COLOR: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

// 8 safe squares on the 52-tile outer ring (4 start tiles + 4 star tiles)
export const SAFE_TRACK_INDICES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47] as const;
export const STAR_TRACK_INDICES: readonly number[] = [8, 21, 34, 47] as const;

// Exact 52-tile clockwise outer track on the 15x15 Ludo board (0-indexed row, col)
export const MAIN_TRACK: readonly GridCoord[] = [
  // 0..4: Red start & moving right along row 6
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Moving up col 6
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 }, // 8: Star safe
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11..12: Top bridge
  { row: 0, col: 7 },
  { row: 0, col: 8 },
  // 13..17: Green start & moving down col 8
  { row: 1, col: 8 }, // 13: Green start
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Moving right along row 6
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 }, // 21: Star safe
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24..25: Right bridge
  { row: 7, col: 14 },
  { row: 8, col: 14 },
  // 26..30: Yellow start & moving left along row 8
  { row: 8, col: 13 }, // 26: Yellow start
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Moving down col 8
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 }, // 34: Star safe
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37..38: Bottom bridge
  { row: 14, col: 7 },
  { row: 14, col: 6 },
  // 39..43: Blue start & moving up col 6
  { row: 13, col: 6 }, // 39: Blue start
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Moving left along row 8
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 }, // 47: Star safe
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50..51: Left bridge
  { row: 7, col: 0 },
  { row: 6, col: 0 },
] as const;

// 5-tile colored home columns (progress 51..55)
export const HOME_COLUMNS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

// Exact floating cell centers (0..15 coordinate space) for tokens resting in each 6x6 Yard
export const YARD_TOKEN_CENTERS: Record<PlayerColor, readonly { x: number; y: number }[]> = {
  red: [
    { x: 2.0, y: 2.0 },
    { x: 4.0, y: 2.0 },
    { x: 2.0, y: 4.0 },
    { x: 4.0, y: 4.0 },
  ],
  green: [
    { x: 11.0, y: 2.0 },
    { x: 13.0, y: 2.0 },
    { x: 11.0, y: 4.0 },
    { x: 13.0, y: 4.0 },
  ],
  yellow: [
    { x: 11.0, y: 11.0 },
    { x: 13.0, y: 11.0 },
    { x: 11.0, y: 13.0 },
    { x: 13.0, y: 13.0 },
  ],
  blue: [
    { x: 2.0, y: 11.0 },
    { x: 4.0, y: 11.0 },
    { x: 2.0, y: 13.0 },
    { x: 4.0, y: 13.0 },
  ],
};

// Floating coordinates inside each color's center Home triangle (progress === 56)
export const HOME_FINISH_CENTERS: Record<PlayerColor, readonly { x: number; y: number }[]> = {
  red: [
    { x: 6.45, y: 7.1 },
    { x: 6.45, y: 7.9 },
    { x: 6.95, y: 7.5 },
    { x: 6.25, y: 7.5 },
  ],
  green: [
    { x: 7.1, y: 6.45 },
    { x: 7.9, y: 6.45 },
    { x: 7.5, y: 6.95 },
    { x: 7.5, y: 6.25 },
  ],
  yellow: [
    { x: 8.55, y: 7.1 },
    { x: 8.55, y: 7.9 },
    { x: 8.05, y: 7.5 },
    { x: 8.75, y: 7.5 },
  ],
  blue: [
    { x: 7.1, y: 8.55 },
    { x: 7.9, y: 8.55 },
    { x: 7.5, y: 8.05 },
    { x: 7.5, y: 8.75 },
  ],
};

export function getGlobalTrackIndex(color: PlayerColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSET_BY_COLOR[color] + progress) % 52;
}

export function isSafeGlobalTrackIndex(trackIndex: number): boolean {
  return SAFE_TRACK_INDICES.includes(trackIndex);
}

export function getTokenBoardCenter(
  color: PlayerColor,
  tokenId: number,
  progress: number,
): { x: number; y: number } {
  if (progress < 0) {
    return YARD_TOKEN_CENTERS[color][tokenId] ?? { x: 2, y: 2 };
  }
  if (progress <= 50) {
    const idx = (START_OFFSET_BY_COLOR[color] + progress) % 52;
    const cell = MAIN_TRACK[idx];
    return { x: cell.col + 0.5, y: cell.row + 0.5 };
  }
  if (progress <= 55) {
    const cell = HOME_COLUMNS[color][progress - 51];
    return { x: cell.col + 0.5, y: cell.row + 0.5 };
  }
  return HOME_FINISH_CENTERS[color][tokenId] ?? { x: 7.5, y: 7.5 };
}

export const FACTION_META: Record<
  PlayerColor,
  {
    label: string;
    emblem: string;
    hex: string;
    lightHex: string;
    darkHex: string;
    ringClass: string;
    bgClass: string;
    textClass: string;
  }
> = {
  red: {
    label: 'Crimson',
    emblem: '◆',
    hex: '#E11D48',
    lightHex: '#FDA4AF',
    darkHex: '#9F1239',
    ringClass: 'ring-rose-500',
    bgClass: 'bg-rose-600',
    textClass: 'text-rose-400',
  },
  green: {
    label: 'Emerald',
    emblem: '♣',
    hex: '#10B981',
    lightHex: '#6EE7B7',
    darkHex: '#047857',
    ringClass: 'ring-emerald-500',
    bgClass: 'bg-emerald-500',
    textClass: 'text-emerald-400',
  },
  yellow: {
    label: 'Amber',
    emblem: '★',
    hex: '#F59E0B',
    lightHex: '#FDE68A',
    darkHex: '#B45309',
    ringClass: 'ring-amber-400',
    bgClass: 'bg-amber-500',
    textClass: 'text-amber-300',
  },
  blue: {
    label: 'Cobalt',
    emblem: '▲',
    hex: '#2563EB',
    lightHex: '#93C5FD',
    darkHex: '#1D4ED8',
    ringClass: 'ring-blue-500',
    bgClass: 'bg-blue-600',
    textClass: 'text-blue-400',
  },
};
