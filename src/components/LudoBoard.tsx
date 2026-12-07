import { Bot } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { soundFx } from '../lib/soundFx.ts';
import {
  FACTION_META,
  HOME_COLUMNS,
  MAIN_TRACK,
  STAR_TRACK_INDICES,
  START_OFFSET_BY_COLOR,
  YARD_TOKEN_CENTERS,
  getTokenBoardCenter,
  type EmojiReactionEvent,
  type PlayerColor,
  type PlayerState,
  type RoomSnapshot,
} from '../shared/ludoTypes.ts';
import { DiceGlyph } from './DiceGlyph.tsx';

interface LudoBoardProps {
  room: RoomSnapshot;
  myUserId: string;
  isRolling: boolean;
  secondsLeft: number | null;
  reactions: EmojiReactionEvent[];
  onRoll: () => void;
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
  isHopping: boolean;
}

interface ActiveHopState {
  playerId: string;
  tokenId: number;
  progress: number;
  hopping: boolean;
}

interface CenterDiceRoll {
  seq: number;
  actorId: string;
  actorName: string;
  color: PlayerColor;
  dice: number;
  subtitle?: string;
  landed: boolean;
}

const YARD_BOXES: Record<
  PlayerColor,
  {
    x: number;
    y: number;
    innerBg: string;
    innerBorder: string;
    padFill: string;
    padStroke: string;
  }
> = {
  red: {
    x: 0,
    y: 0,
    innerBg: '#FFF5F6',
    innerBorder: '#FECDD3',
    padFill: '#FFE4E8',
    padStroke: '#E11D48',
  },
  green: {
    x: 9,
    y: 0,
    innerBg: '#F2FCF7',
    innerBorder: '#A7F3D0',
    padFill: '#D1FAE5',
    padStroke: '#059669',
  },
  yellow: {
    x: 9,
    y: 9,
    innerBg: '#FFFBF0',
    innerBorder: '#FDE68A',
    padFill: '#FEF3C7',
    padStroke: '#D97706',
  },
  blue: {
    x: 0,
    y: 9,
    innerBg: '#F3F8FF',
    innerBorder: '#BFDBFE',
    padFill: '#DBEAFE',
    padStroke: '#2563EB',
  },
};

const START_CELL_COLORS: Record<number, PlayerColor> = {
  [START_OFFSET_BY_COLOR.red]: 'red',
  [START_OFFSET_BY_COLOR.green]: 'green',
  [START_OFFSET_BY_COLOR.yellow]: 'yellow',
  [START_OFFSET_BY_COLOR.blue]: 'blue',
};

const STACK_OFFSETS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.2, -0.05],
    [0.2, 0.05],
  ],
  3: [
    [-0.2, -0.15],
    [0.2, -0.15],
    [0, 0.18],
  ],
  4: [
    [-0.2, -0.18],
    [0.2, -0.18],
    [-0.2, 0.18],
    [0.2, 0.18],
  ],
};

// Anchors floating emoji bursts right over each player's corner yard
const SEAT_EMOJI_POSITION: Record<number, string> = {
  0: 'top-[14%] left-[12%]', // Red TL
  1: 'top-[14%] right-[12%]', // Green TR
  2: 'bottom-[14%] right-[12%]', // Yellow BR
  3: 'bottom-[14%] left-[12%]', // Blue BL
};

function StarPath({
  cx,
  cy,
  r = 0.3,
  fill,
}: {
  cx: number;
  cy: number;
  r?: number;
  fill: string;
}) {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.44;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(`${cx + radius * Math.cos(angle)},${cy + radius * Math.sin(angle)}`);
  }
  return <polygon points={points.join(' ')} fill={fill} />;
}

/**
 * Sculpted 3D Ludo Pawn SVG (conical body + glossy head + drop shadow)
 */
function LudoPawnGlyph({
  color,
  scale,
  isValidMove,
  isHopping,
}: {
  color: PlayerColor;
  scale: number;
  isValidMove: boolean;
  isHopping: boolean;
}) {
  const meta = FACTION_META[color];
  const liftY = isHopping ? -0.34 : isValidMove ? -0.09 : 0;

  return (
    <g
      style={{
        transform: `translateY(${liftY}px) scale(${scale})`,
        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Crisp high-contrast pulsing selection halo */}
      {isValidMove && (
        <g className="animate-token-halo">
          <circle
            cx={0}
            cy={0.05}
            r={0.56}
            fill={`${meta.hex}36`}
            stroke="#FFFFFF"
            strokeWidth={0.12}
          />
          <circle
            cx={0}
            cy={0.05}
            r={0.46}
            fill="none"
            stroke={meta.hex}
            strokeWidth={0.08}
          />
        </g>
      )}

      {/* Soft tabletop ground shadow */}
      <ellipse
        cx={0}
        cy={0.23}
        rx={isHopping ? 0.22 : 0.33}
        ry={isHopping ? 0.09 : 0.14}
        fill="rgba(15,23,42,0.34)"
      />

      {/* Pawn conical base + body */}
      <path
        d="M -0.29 0.19 C -0.27 -0.02, -0.14 -0.14, 0 -0.24 C 0.14 -0.14, 0.27 -0.02, 0.29 0.19 C 0.29 0.26, -0.29 0.26, -0.29 0.19 Z"
        fill={meta.hex}
        stroke="#FFFFFF"
        strokeWidth={isValidMove ? 0.08 : 0.055}
        strokeLinejoin="round"
      />

      {/* Inner shade */}
      <path
        d="M 0 -0.2 C 0.11 -0.1, 0.2 0.01, 0.22 0.18 C 0.1 0.21, 0.02 0.21, 0 0.21 Z"
        fill={meta.darkHex}
        fillOpacity={0.38}
      />

      {/* Pawn spherical head */}
      <circle
        cx={0}
        cy={-0.25}
        r={0.2}
        fill={meta.hex}
        stroke="#FFFFFF"
        strokeWidth={isValidMove ? 0.08 : 0.055}
      />

      {/* Glossy highlight */}
      <circle cx={-0.065} cy={-0.31} r={0.055} fill="#FFFFFF" fillOpacity={0.72} />
    </g>
  );
}

/**
 * Per-Player Corner Pod with built-in animated Dice Box right on the board edge
 */
function PlayerCornerDock({
  player,
  isActive,
  isMe,
  canRoll,
  preRolling,
  rollKey,
  displayedDice,
  secondsLeft,
  tokensToWin,
  align,
  onRoll,
}: {
  player: PlayerState | undefined;
  isActive: boolean;
  isMe: boolean;
  canRoll: boolean;
  preRolling: boolean;
  rollKey: number;
  displayedDice: number | null;
  secondsLeft: number | null;
  tokensToWin: number;
  align: 'left' | 'right';
  onRoll: () => void;
}) {
  if (!player) {
    return <div className="h-14 flex-1" />;
  }

  const meta = FACTION_META[player.color];
  const finished = player.tokens.filter((t) => t.progress === 56).length;

  return (
    <div
      className={`flex h-14 min-w-0 flex-1 items-center gap-2 rounded-2xl border px-2.5 transition-colors duration-150 ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      } ${
        isActive
          ? 'bg-[#19223B] shadow-[0_6px_20px_rgba(0,0,0,0.45)]'
          : 'border-white/8 bg-[#121728]'
      }`}
      style={isActive ? { borderColor: meta.hex } : undefined}
    >
      {/* Inline Per-Player 3D Dice Box */}
      <button
        type="button"
        onClick={canRoll ? onRoll : undefined}
        disabled={!canRoll}
        aria-label={canRoll ? 'Roll your dice' : `${player.name}'s dice`}
        className={`relative shrink-0 rounded-xl transition-transform duration-150 ${
          canRoll
            ? 'cursor-pointer ring-2 ring-white ring-offset-2 ring-offset-[#19223B] hover:scale-105 active:scale-95'
            : 'cursor-default'
        }`}
      >
        <DiceGlyph
          value={displayedDice}
          rollKey={rollKey}
          preRolling={preRolling}
          accentHex={isActive ? meta.hex : '#64748B'}
          size="sm"
        />
        {canRoll && (
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded bg-blue-600 px-1 py-px text-[9px] font-bold tracking-wide text-white shadow">
            ROLL
          </span>
        )}
      </button>

      {/* Player Name, Home Count & Timer */}
      <div className="min-w-0 flex-1">
        <div
          className={`flex items-center gap-1.5 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
            style={{ backgroundColor: meta.hex }}
          >
            {player.isBot ? <Bot className="h-2.5 w-2.5" /> : player.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate text-xs font-semibold text-white">
            {isMe ? 'You' : player.name}
          </span>
        </div>

        <div
          className={`mt-0.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-400 ${
            align === 'right' ? 'justify-end' : 'justify-start'
          }`}
        >
          <span>
            {finished}/{tokensToWin}
          </span>
          {isActive && secondsLeft !== null && !player.isBot && (
            <>
              <span aria-hidden="true">·</span>
              <span className={secondsLeft <= 7 ? 'font-semibold text-red-400' : 'text-slate-300'}>
                {secondsLeft}s
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function LudoBoard({
  room,
  myUserId,
  isRolling,
  secondsLeft,
  reactions,
  onRoll,
  onSelectToken,
}: LudoBoardProps) {
  const activePlayer = room.players[room.turnIndex];
  const isMyTurn = activePlayer?.id === myUserId;
  const canIRoll = isMyTurn && room.turnPhase === 'AWAIT_ROLL' && !isRolling;

  // Remember each player's last rolled die & roll sequence for smooth 3D cube deceleration
  const [lastDiceByPlayer, setLastDiceByPlayer] = useState<Record<string, number>>({});
  const [rollKeyByPlayer, setRollKeyByPlayer] = useState<Record<string, number>>({});
  const [activeRoll, setActiveRoll] = useState<CenterDiceRoll | null>(null);

  // Step-by-step square-by-square hop animation (managed strictly via refs so hopAnim NEVER gets stuck!)
  const [hopAnim, setHopAnim] = useState<ActiveHopState | null>(null);
  const lastAnimSeqRef = useRef<number>(0);
  const landTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hopMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hopSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHopTimers = () => {
    if (hopMoveTimerRef.current) {
      clearTimeout(hopMoveTimerRef.current);
      hopMoveTimerRef.current = null;
    }
    if (hopSettleTimerRef.current) {
      clearTimeout(hopSettleTimerRef.current);
      hopSettleTimerRef.current = null;
    }
  };

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      if (landTimerRef.current) clearTimeout(landTimerRef.current);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      clearHopTimers();
    };
  }, []);

  // Safety guard: whenever turn switches back to AWAIT_ROLL for me, ensure no stale roll overlay blocks TAP TO ROLL
  useEffect(() => {
    if (isMyTurn && room.turnPhase === 'AWAIT_ROLL' && activeRoll && activeRoll.actorId !== myUserId) {
      if (landTimerRef.current) {
        clearTimeout(landTimerRef.current);
        landTimerRef.current = null;
      }
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      setActiveRoll(null);
    }
  }, [isMyTurn, room.turnPhase, activeRoll, myUserId]);

  // React to server dice rolls & pawn moves
  useEffect(() => {
    const act = room.lastAction;
    if (!act || act.seq <= lastAnimSeqRef.current) return;
    lastAnimSeqRef.current = act.seq;

    // 1. Smooth 1.15s 3D Cube Dice Roll for ANY player (you, friend, or bot!)
    if (
      (act.type === 'ROLLED' || act.type === 'NO_MOVES' || act.type === 'TRIPLE_SIX_FORFEIT') &&
      act.actorId &&
      act.actorColor &&
      typeof act.dice === 'number'
    ) {
      // Immediately clear any in-progress hop so it can NEVER lock out the new turn!
      clearHopTimers();
      setHopAnim(null);

      if (landTimerRef.current) clearTimeout(landTimerRef.current);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);

      const rolledVal = act.dice;
      const actorId = act.actorId;
      const actorColor = act.actorColor;
      const actorName = act.actorId === myUserId ? 'You' : act.actorName ?? 'Player';
      const subtitle =
        act.type === 'TRIPLE_SIX_FORFEIT'
          ? 'Three 6s — skipped'
          : act.type === 'NO_MOVES'
            ? 'No legal moves'
            : rolledVal === 6
              ? 'Bonus roll!'
              : undefined;

      setLastDiceByPlayer((prev) => ({ ...prev, [actorId]: rolledVal }));
      setRollKeyByPlayer((prev) => ({ ...prev, [actorId]: act.seq }));
      setActiveRoll({
        seq: act.seq,
        actorId,
        actorName,
        color: actorColor,
        dice: rolledVal,
        subtitle,
        landed: false,
      });

      landTimerRef.current = setTimeout(() => {
        setActiveRoll((curr) => (curr?.seq === act.seq ? { ...curr, landed: true } : curr));
        landTimerRef.current = null;
      }, 1150);

      bannerTimerRef.current = setTimeout(() => {
        setActiveRoll((curr) => (curr?.seq === act.seq ? null : curr));
        bannerTimerRef.current = null;
      }, 2150);
      return;
    }

    // 2. Deliberate, Smooth Step-by-Step Hop Animation along the Ludo track
    if (
      (act.type === 'MOVED' || act.type === 'CAPTURED' || act.type === 'TOKEN_HOME') &&
      act.actorId &&
      typeof act.tokenId === 'number' &&
      typeof act.fromProgress === 'number' &&
      typeof act.toProgress === 'number'
    ) {
      // Clear center dice showcase as soon as the pawn starts hopping
      if (landTimerRef.current) {
        clearTimeout(landTimerRef.current);
        landTimerRef.current = null;
      }
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      setActiveRoll(null);
      clearHopTimers();

      const steps: number[] = [];
      if (act.fromProgress === -1 && act.toProgress === 0) {
        steps.push(0);
      } else if (act.fromProgress >= 0 && act.toProgress > act.fromProgress) {
        for (let p = act.fromProgress + 1; p <= act.toProgress; p++) {
          steps.push(p);
        }
      }

      if (steps.length === 0) {
        setHopAnim(null);
        return;
      }

      let stepIndex = 0;
      const actorId = act.actorId;
      const tokenId = act.tokenId;

      const runNextStep = () => {
        const nextProgress = steps[stepIndex];
        setHopAnim({
          playerId: actorId,
          tokenId,
          progress: nextProgress,
          hopping: true,
        });
        soundFx.playTokenHop();

        hopSettleTimerRef.current = setTimeout(() => {
          setHopAnim((curr) =>
            curr && curr.playerId === actorId && curr.tokenId === tokenId
              ? { ...curr, hopping: false }
              : curr,
          );
          hopSettleTimerRef.current = null;
        }, 145);

        stepIndex += 1;
        if (stepIndex < steps.length) {
          hopMoveTimerRef.current = setTimeout(runNextStep, 265);
        } else {
          hopMoveTimerRef.current = setTimeout(() => {
            setHopAnim(null);
            hopMoveTimerRef.current = null;
          }, 270);
        }
      };

      setHopAnim({
        playerId: actorId,
        tokenId,
        progress: act.fromProgress,
        hopping: false,
      });
      hopMoveTimerRef.current = setTimeout(runNextStep, 45);
      return;
    }

    // Any other state transition (TURN_TIMEOUT, MATCH_STARTED, etc.): guarantee animations clear cleanly
    clearHopTimers();
    setHopAnim(null);
  }, [room.lastAction, myUserId]);

  const bySeat = (seatIndex: number) => room.players.find((p) => p.seatIndex === seatIndex);

  const getPlayerDisplayedDice = (player: PlayerState | undefined): number | null => {
    if (!player) return null;
    if (activePlayer?.id === player.id && room.currentDice !== null) {
      return room.currentDice;
    }
    return lastDiceByPlayer[player.id] ?? null;
  };

  // Only suppress glow while MY own roll is still mid-spin; pawns remain 100% selectable once landed (and never locked by hopAnim!)
  const isMyDiceSpinning = Boolean(
    activeRoll && activeRoll.actorId === myUserId && !activeRoll.landed,
  );

  const rawTokens: PositionedToken[] = [];
  for (const player of room.players) {
    const isThisActive = activePlayer?.id === player.id;
    for (const token of player.tokens) {
      const isAnimatingThis = hopAnim?.playerId === player.id && hopAnim?.tokenId === token.id;
      const visualProgress = isAnimatingThis ? hopAnim.progress : token.progress;
      const center = getTokenBoardCenter(player.color, token.id, visualProgress);

      const isValidMove =
        !isMyDiceSpinning &&
        isMyTurn &&
        isThisActive &&
        room.turnPhase === 'AWAIT_MOVE' &&
        room.validTokenIds.includes(token.id);

      rawTokens.push({
        playerId: player.id,
        color: player.color,
        tokenId: token.id,
        progress: visualProgress,
        x: center.x,
        y: center.y,
        isValidMove,
        isActivePlayer: isThisActive,
        isHopping: Boolean(isAnimatingThis && hopAnim.hopping),
      });
    }
  }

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

  const renderList: Array<PositionedToken & { dx: number; dy: number; scale: number }> = [];
  for (const group of cellGroups.values()) {
    const offsets = STACK_OFFSETS[Math.min(group.length, 4)] ?? STACK_OFFSETS[4];
    const scale = group.length === 1 ? 1.04 : group.length === 2 ? 0.88 : 0.78;
    group.forEach((tok, idx) => {
      const [dx, dy] = offsets[idx % offsets.length];
      renderList.push({ ...tok, dx, dy, scale });
    });
  }
  renderList.sort((a, b) => {
    const prioA = (a.isHopping ? 2 : 0) + (a.isValidMove ? 1 : 0);
    const prioB = (b.isHopping ? 2 : 0) + (b.isValidMove ? 1 : 0);
    return prioA - prioB;
  });

  const seat0 = bySeat(0);
  const seat1 = bySeat(1);
  const seat2 = bySeat(2);
  const seat3 = bySeat(3);

  return (
    <div className="flex w-full flex-col gap-2">
      {/* Top Player Docks with built-in 3D Dice: Red (TL) & Green (TR) */}
      <div className="flex items-center gap-2">
        <PlayerCornerDock
          player={seat0}
          isActive={activePlayer?.seatIndex === 0}
          isMe={seat0?.id === myUserId}
          canRoll={Boolean(canIRoll && seat0?.id === myUserId)}
          preRolling={Boolean(isRolling && seat0?.id === activePlayer?.id)}
          rollKey={seat0 ? rollKeyByPlayer[seat0.id] ?? 0 : 0}
          displayedDice={getPlayerDisplayedDice(seat0)}
          secondsLeft={secondsLeft}
          tokensToWin={room.tokensToWin}
          align="left"
          onRoll={onRoll}
        />
        <PlayerCornerDock
          player={seat1}
          isActive={activePlayer?.seatIndex === 1}
          isMe={seat1?.id === myUserId}
          canRoll={Boolean(canIRoll && seat1?.id === myUserId)}
          preRolling={Boolean(isRolling && seat1?.id === activePlayer?.id)}
          rollKey={seat1 ? rollKeyByPlayer[seat1.id] ?? 0 : 0}
          displayedDice={getPlayerDisplayedDice(seat1)}
          secondsLeft={secondsLeft}
          tokensToWin={room.tokensToWin}
          align="right"
          onRoll={onRoll}
        />
      </div>

      {/* Luxury Jewel-Toned Tabletop Ludo Board + On-Board Dice & Emoji Overlays */}
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-[#2A3654] bg-[#151D31] p-1.5 shadow-[0_20px_52px_rgba(0,0,0,0.65)]">
        <svg
          viewBox="0 0 15 15"
          className="h-full w-full select-none rounded-xl bg-[#1D2740] outline-none"
          role="img"
          aria-label="Ludo game board"
        >
          <defs>
            <linearGradient id="yard-red" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="100%" stopColor="#BE123C" />
            </linearGradient>
            <linearGradient id="yard-green" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
            <linearGradient id="yard-yellow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="yard-blue" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="15" height="15" fill="#232E47" />

          {/* 52 Warm Ivory Outer Ring Track Squares */}
          {MAIN_TRACK.map((cell, idx) => {
            const startColor = START_CELL_COLORS[idx];
            const isStar = STAR_TRACK_INDICES.includes(idx);

            const fill = startColor
              ? FACTION_META[startColor].hex
              : isStar
                ? '#FEF0C7'
                : '#F4F1EA';

            return (
              <g key={`track_${idx}`}>
                <rect
                  x={cell.col + 0.045}
                  y={cell.row + 0.045}
                  width={0.91}
                  height={0.91}
                  rx={0.16}
                  fill={fill}
                  stroke={startColor ? 'rgba(255,255,255,0.28)' : '#CBD5E1'}
                  strokeWidth={0.04}
                />
                {startColor && (
                  <StarPath cx={cell.col + 0.5} cy={cell.row + 0.5} r={0.28} fill="#FFFFFF" />
                )}
                {isStar && (
                  <StarPath cx={cell.col + 0.5} cy={cell.row + 0.5} r={0.31} fill="#D97706" />
                )}
              </g>
            );
          })}

          {/* Four Jewel-Toned Home Columns */}
          {(Object.keys(HOME_COLUMNS) as PlayerColor[]).map((color) =>
            HOME_COLUMNS[color].map((cell, idx) => (
              <g key={`home_${color}_${idx}`}>
                <rect
                  x={cell.col + 0.045}
                  y={cell.row + 0.045}
                  width={0.91}
                  height={0.91}
                  rx={0.16}
                  fill={FACTION_META[color].hex}
                  stroke="rgba(255,255,255,0.25)"
                  strokeWidth={0.04}
                />
                <circle
                  cx={cell.col + 0.5}
                  cy={cell.row + 0.5}
                  r={0.11}
                  fill="#FFFFFF"
                  fillOpacity={0.5}
                />
              </g>
            )),
          )}

          {/* Four 6x6 Corner Home Yards (Warm Pearl Inner Pads — no harsh black patches!) */}
          {(Object.keys(YARD_BOXES) as PlayerColor[]).map((color) => {
            const box = YARD_BOXES[color];
            const seatedPlayer = room.players.find((p) => p.color === color);
            const isTurnYard = activePlayer?.color === color;

            return (
              <g key={`yard_${color}`} opacity={seatedPlayer ? 1 : 0.48}>
                <rect
                  x={box.x + 0.07}
                  y={box.y + 0.07}
                  width={5.86}
                  height={5.86}
                  rx={0.55}
                  fill={`url(#yard-${color})`}
                  stroke={isTurnYard ? '#FFFFFF' : 'rgba(255,255,255,0.2)'}
                  strokeWidth={isTurnYard ? 0.14 : 0.06}
                />
                {/* Luminous pearl-tinted inner court */}
                <rect
                  x={box.x + 0.84}
                  y={box.y + 0.84}
                  width={4.32}
                  height={4.32}
                  rx={0.52}
                  fill={box.innerBg}
                  stroke={box.innerBorder}
                  strokeWidth={0.06}
                />
                {/* Soft pastel circular pawn sockets */}
                {YARD_TOKEN_CENTERS[color].map((pt, slotIdx) => (
                  <circle
                    key={`pad_${color}_${slotIdx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={0.58}
                    fill={box.padFill}
                    stroke={box.padStroke}
                    strokeWidth={0.075}
                  />
                ))}
              </g>
            );
          })}

          {/* Center 3x3 Home Finish Crown */}
          <g>
            <polygon points="6,6 7.5,7.5 6,9" fill="#E11D48" stroke="#F8FAFC" strokeWidth="0.05" />
            <polygon points="6,6 9,6 7.5,7.5" fill="#10B981" stroke="#F8FAFC" strokeWidth="0.05" />
            <polygon points="9,6 9,9 7.5,7.5" fill="#F59E0B" stroke="#F8FAFC" strokeWidth="0.05" />
            <polygon points="6,9 9,9 7.5,7.5" fill="#2563EB" stroke="#F8FAFC" strokeWidth="0.05" />
            <circle cx="7.5" cy="7.5" r="0.56" fill="#1E293B" stroke="#FFFBEB" strokeWidth="0.09" />
            <StarPath cx={7.5} cy={7.5} r={0.31} fill="#FBBF24" />
          </g>

          {/* Interactive Sculpted Ludo Pawns (smooth 240ms glide per tile) */}
          {renderList.map((tok) => {
            const tx = tok.x + tok.dx;
            const ty = tok.y + tok.dy;

            return (
              <g
                key={`${tok.playerId}_${tok.tokenId}`}
                className="outline-none focus:outline-none"
                style={{
                  transform: `translate(${tx}px, ${ty}px)`,
                  transition: 'transform 240ms cubic-bezier(0.25, 0.85, 0.35, 1)',
                  cursor: tok.isValidMove ? 'pointer' : 'default',
                  outline: 'none',
                }}
                onClick={() => {
                  if (tok.isValidMove) {
                    onSelectToken(tok.tokenId);
                  }
                }}
              >
                {tok.isValidMove && <circle cx={0} cy={0} r={0.78} fill="transparent" />}
                <LudoPawnGlyph
                  color={tok.color}
                  scale={tok.scale}
                  isValidMove={tok.isValidMove}
                  isHopping={tok.isHopping}
                />
              </g>
            );
          })}
        </svg>

        {/* On-Board Center Glassy Roll Button when it's YOUR turn to roll */}
        {canIRoll && !activeRoll && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <button
              type="button"
              onClick={onRoll}
              className="pointer-events-auto relative flex flex-col items-center gap-2 rounded-3xl px-5 py-3.5 transition-transform duration-150 hover:scale-105 active:scale-95"
            >
              {/* Frosted glass backdrop rendered as sibling so 3D cube preserve-3d is untouched */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-3xl border border-white/35 bg-slate-900/35 shadow-[0_14px_38px_rgba(0,0,0,0.38),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-md"
              />
              <div className="relative z-10 flex flex-col items-center gap-2">
                <DiceGlyph
                  value={getPlayerDisplayedDice(activePlayer)}
                  accentHex={activePlayer ? FACTION_META[activePlayer.color].hex : '#3B82F6'}
                  size="md"
                />
                <span className="font-display text-xs font-bold tracking-wide text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  TAP TO ROLL
                </span>
              </div>
            </button>
          </div>
        )}

        {/* On-Board Center Glassy Smooth 3D Cube Roll Showcase for ANY player (you, friend, or bot) */}
        {(activeRoll || isRolling) && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div
              key={activeRoll ? `roll_${activeRoll.seq}` : 'preroll'}
              className="relative flex min-w-[148px] flex-col items-center gap-2.5 rounded-3xl px-5 py-4"
            >
              {/* Identical frosted glass backdrop (no transform/opacity animation parent so backdrop-blur works cleanly!) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-3xl border border-white/35 bg-slate-900/35 shadow-[0_14px_38px_rgba(0,0,0,0.38),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-md"
              />
              <div className="relative z-10 flex flex-col items-center gap-2.5">
                <DiceGlyph
                  value={activeRoll ? activeRoll.dice : null}
                  rollKey={activeRoll ? activeRoll.seq : 0}
                  preRolling={!activeRoll && isRolling}
                  accentHex={
                    activeRoll
                      ? FACTION_META[activeRoll.color].hex
                      : activePlayer
                        ? FACTION_META[activePlayer.color].hex
                        : '#3B82F6'
                  }
                  size="lg"
                />
                <div className="min-h-[30px] text-center">
                  <div className="text-xs font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] transition-opacity duration-200">
                    {activeRoll?.landed
                      ? `${activeRoll.actorName} rolled ${activeRoll.dice}`
                      : `${activeRoll?.actorName ?? (activePlayer?.id === myUserId ? 'You' : activePlayer?.name ?? 'Player')} rolling...`}
                  </div>
                  {activeRoll?.landed && activeRoll.subtitle && (
                    <div className="mt-0.5 text-[11px] font-bold text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                      {activeRoll.subtitle}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Live Animated Multi-Particle Emoji Bursts over each Player's Yard */}
        <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {reactions.map((rx) => {
            const posClass = SEAT_EMOJI_POSITION[rx.seatIndex] ?? 'top-[40%] left-[40%]';
            const meta = FACTION_META[rx.color];

            return (
              <div key={rx.id} className={`absolute ${posClass}`}>
                {/* 3 trailing emoji sparks */}
                <span className="animate-emoji-spark-left absolute -top-1 left-2 text-lg">
                  {rx.emoji}
                </span>
                <span className="animate-emoji-spark-right absolute -top-1 right-2 text-base">
                  {rx.emoji}
                </span>
                <span className="animate-emoji-spark-mid absolute -top-2 left-1/2 -translate-x-1/2 text-sm">
                  {rx.emoji}
                </span>

                {/* Main floating reaction bubble */}
                <div
                  className="animate-emoji-main flex items-center gap-1.5 rounded-2xl border bg-[#0E1426]/95 px-3 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
                  style={{ borderColor: meta.hex }}
                >
                  <span className="text-2xl leading-none">{rx.emoji}</span>
                  <span className="max-w-[76px] truncate text-[11px] font-semibold text-white">
                    {rx.playerId === myUserId ? 'You' : rx.playerName}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Player Docks with built-in 3D Dice: Blue (BL) & Yellow (BR) */}
      <div className="flex items-center gap-2">
        <PlayerCornerDock
          player={seat3}
          isActive={activePlayer?.seatIndex === 3}
          isMe={seat3?.id === myUserId}
          canRoll={Boolean(canIRoll && seat3?.id === myUserId)}
          preRolling={Boolean(isRolling && seat3?.id === activePlayer?.id)}
          rollKey={seat3 ? rollKeyByPlayer[seat3.id] ?? 0 : 0}
          displayedDice={getPlayerDisplayedDice(seat3)}
          secondsLeft={secondsLeft}
          tokensToWin={room.tokensToWin}
          align="left"
          onRoll={onRoll}
        />
        <PlayerCornerDock
          player={seat2}
          isActive={activePlayer?.seatIndex === 2}
          isMe={seat2?.id === myUserId}
          canRoll={Boolean(canIRoll && seat2?.id === myUserId)}
          preRolling={Boolean(isRolling && seat2?.id === activePlayer?.id)}
          rollKey={seat2 ? rollKeyByPlayer[seat2.id] ?? 0 : 0}
          displayedDice={getPlayerDisplayedDice(seat2)}
          secondsLeft={secondsLeft}
          tokensToWin={room.tokensToWin}
          align="right"
          onRoll={onRoll}
        />
      </div>
    </div>
  );
}
