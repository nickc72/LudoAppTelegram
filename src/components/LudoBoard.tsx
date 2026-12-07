import {
  FACTION_META,
  HOME_COLUMNS,
  MAIN_TRACK,
  STAR_TRACK_INDICES,
  START_OFFSET_BY_COLOR,
  YARD_TOKEN_CENTERS,
  getTokenBoardCenter,
  type PlayerColor,
  type PlayerState,
  type RoomSnapshot,
} from '../shared/ludoTypes.ts';

interface LudoBoardProps {
  room: RoomSnapshot;
  myUserId: string;
  onSelectToken: (tokenId: number) => void;
}

interface PositionedToken {
  playerId: string;
  color: PlayerColor;
  tokenId: number;
  progress: number;
  x: number;
  y: number;
  isValidMove: boolean;
  isActivePlayer: boolean;
}

const YARD_BOXES: Record<PlayerColor, { x: number; y: number; tint: string; border: string }> = {
  red: { x: 0, y: 0, tint: '#28131A', border: '#EF4444' },
  green: { x: 9, y: 0, tint: '#0F241A', border: '#22C55E' },
  yellow: { x: 9, y: 9, tint: '#261E10', border: '#F59E0B' },
  blue: { x: 0, y: 9, tint: '#111D33', border: '#3B82F6' },
};

const START_CELL_COLORS: Record<number, PlayerColor> = {
  [START_OFFSET_BY_COLOR.red]: 'red',
  [START_OFFSET_BY_COLOR.green]: 'green',
  [START_OFFSET_BY_COLOR.yellow]: 'yellow',
  [START_OFFSET_BY_COLOR.blue]: 'blue',
};

// Micro-offsets when multiple tokens occupy the exact same tile
const STACK_OFFSETS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.19, -0.06],
    [0.19, 0.06],
  ],
  3: [
    [-0.2, -0.16],
    [0.2, -0.16],
    [0, 0.2],
  ],
  4: [
    [-0.2, -0.2],
    [0.2, -0.2],
    [-0.2, 0.2],
    [0.2, 0.2],
  ],
};

function StarPath({ cx, cy, r = 0.28, fill }: { cx: number; cy: number; r?: number; fill: string }) {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.44;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${cx + radius * Math.cos(angle)},${cy + radius * Math.sin(angle)}`);
  }
  return <polygon points={points.join(' ')} fill={fill} />;
}

function PlayerCornerTag({
  player,
  isActive,
  isMe,
  tokensToWin,
  align,
}: {
  player: PlayerState | undefined;
  isActive: boolean;
  isMe: boolean;
  tokensToWin: number;
  align: 'left' | 'right';
}) {
  if (!player) {
    return <div className="h-11 flex-1" />;
  }

  const meta = FACTION_META[player.color];
  const finished = player.tokens.filter((t) => t.progress === 56).length;

  return (
    <div
      className={`flex h-11 flex-1 min-w-0 items-center gap-2 rounded-xl border px-2.5 transition-colors duration-150 ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      } ${
        isActive
          ? 'border-white/25 bg-[#1B2238] shadow-[0_0_0_1px_rgba(255,255,255,0.12)]'
          : 'border-white/6 bg-[#121727]/80 opacity-80'
      }`}
    >
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
        style={{ backgroundColor: meta.hex }}
      >
        {meta.emblem}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold text-slate-100">
          {player.name}
          {isMe ? ' (You)' : ''}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400 justify-start">
          <span className={align === 'right' ? 'ml-auto' : ''}>
            {finished}/{tokensToWin} home
          </span>
          {!player.connected && <span className="text-amber-400">· Offline</span>}
        </div>
      </div>
    </div>
  );
}

export function LudoBoard({ room, myUserId, onSelectToken }: LudoBoardProps) {
  const activePlayer = room.players[room.turnIndex];
  const isMyTurn = activePlayer?.id === myUserId;

  const bySeat = (seatIndex: number) => room.players.find((p) => p.seatIndex === seatIndex);

  // Build positioned token list & group overlapping tokens for clean stacking
  const rawTokens: PositionedToken[] = [];
  for (const player of room.players) {
    const isThisActive = activePlayer?.id === player.id;
    for (const token of player.tokens) {
      const center = getTokenBoardCenter(player.color, token.id, token.progress);
      const isValidMove =
        isMyTurn &&
        isThisActive &&
        room.turnPhase === 'AWAIT_MOVE' &&
        room.validTokenIds.includes(token.id);

      rawTokens.push({
        playerId: player.id,
        color: player.color,
        tokenId: token.id,
        progress: token.progress,
        x: center.x,
        y: center.y,
        isValidMove,
        isActivePlayer: isThisActive,
      });
    }
  }

  // Group by rounded cell key to apply stacking offsets on board tiles (not yards)
  const cellGroups = new Map<string, PositionedToken[]>();
  for (const tok of rawTokens) {
    const key =
      tok.progress < 0 || tok.progress === 56
        ? `unique_${tok.playerId}_${tok.tokenId}`
        : `${Math.round(tok.x * 10)}_${Math.round(tok.y * 10)}`;
    const group = cellGroups.get(key) ?? [];
    group.push(tok);
    cellGroups.set(key, group);
  }

  // Sort tokens so clickable valid tokens render on top of passive tokens
  const renderList: Array<PositionedToken & { dx: number; dy: number; scale: number }> = [];
  for (const group of cellGroups.values()) {
    const offsets = STACK_OFFSETS[Math.min(group.length, 4)] ?? STACK_OFFSETS[4];
    const scale = group.length === 1 ? 1 : group.length === 2 ? 0.86 : 0.76;
    group.forEach((tok, idx) => {
      const [dx, dy] = offsets[idx % offsets.length];
      renderList.push({ ...tok, dx, dy, scale });
    });
  }
  renderList.sort((a, b) => Number(a.isValidMove) - Number(b.isValidMove));

  return (
    <div className="flex w-full flex-col gap-2">
      {/* Top Player Row: Red (Top-Left, Seat 0) and Green (Top-Right, Seat 1) */}
      <div className="flex items-center gap-2">
        <PlayerCornerTag
          player={bySeat(0)}
          isActive={activePlayer?.seatIndex === 0}
          isMe={bySeat(0)?.id === myUserId}
          tokensToWin={room.tokensToWin}
          align="left"
        />
        <PlayerCornerTag
          player={bySeat(1)}
          isActive={activePlayer?.seatIndex === 1}
          isMe={bySeat(1)?.id === myUserId}
          tokensToWin={room.tokensToWin}
          align="right"
        />
      </div>

      {/* Main 15x15 Geometric SVG Board */}
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-white/10 bg-[#101524] p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.55)]">
        <svg
          viewBox="0 0 15 15"
          className="h-full w-full select-none rounded-xl bg-[#141A2E]"
          role="img"
          aria-label="Ludo game board"
        >
          {/* Base grid background */}
          <rect x="0" y="0" width="15" height="15" fill="#13192B" />

          {/* 52 Outer Ring Track Squares */}
          {MAIN_TRACK.map((cell, idx) => {
            const startColor = START_CELL_COLORS[idx];
            const isStar = STAR_TRACK_INDICES.includes(idx);
            const fill = startColor ? `${FACTION_META[startColor].hex}38` : '#1B2238';
            const stroke = startColor ? FACTION_META[startColor].hex : 'rgba(255,255,255,0.08)';

            return (
              <g key={`track_${idx}`}>
                <rect
                  x={cell.col + 0.04}
                  y={cell.row + 0.04}
                  width={0.92}
                  height={0.92}
                  rx={0.14}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={startColor ? 0.05 : 0.03}
                />
                {startColor && (
                  <StarPath
                    cx={cell.col + 0.5}
                    cy={cell.row + 0.5}
                    r={0.25}
                    fill={FACTION_META[startColor].lightHex}
                  />
                )}
                {isStar && (
                  <StarPath cx={cell.col + 0.5} cy={cell.row + 0.5} r={0.27} fill="#F59E0B" />
                )}
              </g>
            );
          })}

          {/* Four Colored Home Columns (5 tiles each) */}
          {(Object.keys(HOME_COLUMNS) as PlayerColor[]).map((color) =>
            HOME_COLUMNS[color].map((cell, idx) => (
              <rect
                key={`home_${color}_${idx}`}
                x={cell.col + 0.04}
                y={cell.row + 0.04}
                width={0.92}
                height={0.92}
                rx={0.14}
                fill={`${FACTION_META[color].hex}42`}
                stroke={`${FACTION_META[color].hex}88`}
                strokeWidth={0.04}
              />
            )),
          )}

          {/* Four 6x6 Corner Home Yards */}
          {(Object.keys(YARD_BOXES) as PlayerColor[]).map((color) => {
            const box = YARD_BOXES[color];
            const meta = FACTION_META[color];
            const seatedPlayer = room.players.find((p) => p.color === color);
            const isTurnYard = activePlayer?.color === color;

            return (
              <g key={`yard_${color}`}>
                <rect
                  x={box.x + 0.08}
                  y={box.y + 0.08}
                  width={5.84}
                  height={5.84}
                  rx={0.45}
                  fill={box.tint}
                  stroke={isTurnYard ? meta.hex : `${meta.hex}66`}
                  strokeWidth={isTurnYard ? 0.12 : 0.06}
                />
                {/* Inner recessed pad */}
                <rect
                  x={box.x + 0.9}
                  y={box.y + 0.9}
                  width={4.2}
                  height={4.2}
                  rx={0.4}
                  fill="#0D111E"
                  stroke={`${meta.hex}44`}
                  strokeWidth={0.04}
                />
                {/* 4 Token Spawn Pads */}
                {YARD_TOKEN_CENTERS[color].map((pt, slotIdx) => (
                  <circle
                    key={`pad_${color}_${slotIdx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={0.56}
                    fill={`${meta.hex}18`}
                    stroke={`${meta.hex}66`}
                    strokeWidth={0.05}
                  />
                ))}
                {/* Subtle empty-seat indicator when fewer than 4 players */}
                {!seatedPlayer && (
                  <text
                    x={box.x + 3}
                    y={box.y + 3.12}
                    textAnchor="middle"
                    fill="rgba(148,163,184,0.28)"
                    fontSize="0.45"
                    fontWeight="600"
                    fontFamily="Outfit, sans-serif"
                  >
                    OPEN
                  </text>
                )}
              </g>
            );
          })}

          {/* Center 3x3 Home Crown Triangles */}
          <g>
            {/* Left (Red) */}
            <polygon points="6,6 7.5,7.5 6,9" fill="#EF4444" fillOpacity="0.88" />
            {/* Top (Green) */}
            <polygon points="6,6 9,6 7.5,7.5" fill="#22C55E" fillOpacity="0.88" />
            {/* Right (Yellow) */}
            <polygon points="9,6 9,9 7.5,7.5" fill="#F59E0B" fillOpacity="0.88" />
            {/* Bottom (Blue) */}
            <polygon points="6,9 9,9 7.5,7.5" fill="#3B82F6" fillOpacity="0.88" />
            <rect
              x="6"
              y="6"
              width="3"
              height="3"
              fill="none"
              stroke="#0B0E18"
              strokeWidth="0.1"
            />
            <circle cx="7.5" cy="7.5" r="0.48" fill="#0B0E18" stroke="#F8FAFC" strokeWidth="0.06" />
            <StarPath cx={7.5} cy={7.5} r={0.26} fill="#F8FAFC" />
          </g>

          {/* Interactive Player Tokens */}
          {renderList.map((tok) => {
            const meta = FACTION_META[tok.color];
            const tx = tok.x + tok.dx;
            const ty = tok.y + tok.dy;
            const radius = 0.36 * tok.scale;

            return (
              <g
                key={`${tok.playerId}_${tok.tokenId}`}
                style={{
                  transform: `translate(${tx}px, ${ty}px)`,
                  transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                  cursor: tok.isValidMove ? 'pointer' : 'default',
                }}
                onClick={() => {
                  if (tok.isValidMove) {
                    onSelectToken(tok.tokenId);
                  }
                }}
                role={tok.isValidMove ? 'button' : undefined}
                tabIndex={tok.isValidMove ? 0 : undefined}
                aria-label={
                  tok.isValidMove
                    ? `Move ${meta.label} token ${tok.tokenId + 1}`
                    : `${meta.label} token ${tok.tokenId + 1}`
                }
                onKeyDown={(e) => {
                  if (tok.isValidMove && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectToken(tok.tokenId);
                  }
                }}
              >
                {/* Pulsing selection ring for legal moves */}
                {tok.isValidMove && (
                  <circle
                    cx={0}
                    cy={0}
                    r={radius + 0.22}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={0.09}
                    className="animate-token-halo"
                  />
                )}

                {/* Enlarged touch hitbox for legal moves */}
                {tok.isValidMove && <circle cx={0} cy={0} r={0.72} fill="transparent" />}

                {/* Subtle drop shadow */}
                <circle cx={0} cy={0.07} r={radius} fill="rgba(0,0,0,0.52)" />

                {/* Token outer rim */}
                <circle
                  cx={0}
                  cy={0}
                  r={radius}
                  fill={meta.hex}
                  stroke={tok.isValidMove ? '#FFFFFF' : meta.lightHex}
                  strokeWidth={tok.isValidMove ? 0.08 : 0.055}
                />

                {/* Token inner sculpted core */}
                <circle cx={0} cy={-0.02} r={radius * 0.68} fill={meta.darkHex} fillOpacity="0.45" />

                {/* Accessible shape emblem */}
                <text
                  x={0}
                  y={radius * 0.34}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize={radius * 0.92}
                  fontWeight="700"
                  fontFamily="Outfit, sans-serif"
                  pointerEvents="none"
                >
                  {meta.emblem}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Player Row: Blue (Bottom-Left, Seat 3) and Yellow (Bottom-Right, Seat 2) */}
      <div className="flex items-center gap-2">
        <PlayerCornerTag
          player={bySeat(3)}
          isActive={activePlayer?.seatIndex === 3}
          isMe={bySeat(3)?.id === myUserId}
          tokensToWin={room.tokensToWin}
          align="left"
        />
        <PlayerCornerTag
          player={bySeat(2)}
          isActive={activePlayer?.seatIndex === 2}
          isMe={bySeat(2)?.id === myUserId}
          tokensToWin={room.tokensToWin}
          align="right"
        />
      </div>
    </div>
  );
}
