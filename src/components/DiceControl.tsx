import { Volume2, VolumeX } from 'lucide-react';
import { FACTION_META, type PlayerState, type TurnPhase } from '../shared/ludoTypes.ts';

interface DiceControlProps {
  activePlayer: PlayerState | undefined;
  isMyTurn: boolean;
  turnPhase: TurnPhase;
  diceValue: number | null;
  isRolling: boolean;
  secondsLeft: number | null;
  statusMessage: string;
  muted: boolean;
  onToggleMute: () => void;
  onRoll: () => void;
}

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function DiceFace({ value, isRolling, accentHex }: { value: number | null; isRolling: boolean; accentHex: string }) {
  const displayVal = value ?? 6;
  const pips = PIP_POSITIONS[displayVal] ?? PIP_POSITIONS[6];

  return (
    <div
      className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-50 shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_-3px_0_rgba(15,23,42,0.16)] transition-transform duration-150 ${
        isRolling ? 'animate-dice-tumble' : ''
      }`}
      style={{
        outline: value ? `2px solid ${accentHex}` : '2px solid rgba(255,255,255,0.2)',
        outlineOffset: '2px',
      }}
    >
      <svg viewBox="0 0 100 100" className="h-12 w-12" aria-hidden="true">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={displayVal === 1 ? 12 : 9.5}
            fill={displayVal === 6 ? accentHex : '#0F172A'}
          />
        ))}
      </svg>
    </div>
  );
}

export function DiceControl({
  activePlayer,
  isMyTurn,
  turnPhase,
  diceValue,
  isRolling,
  secondsLeft,
  statusMessage,
  muted,
  onToggleMute,
  onRoll,
}: DiceControlProps) {
  const meta = activePlayer ? FACTION_META[activePlayer.color] : FACTION_META.blue;
  const canRoll = isMyTurn && turnPhase === 'AWAIT_ROLL' && !isRolling;

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#141929] px-3.5 py-3">
      {/* Left: Tactile Die + Turn readout */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onRoll}
          disabled={!canRoll}
          aria-label={canRoll ? 'Roll dice' : 'Dice'}
          className={`rounded-2xl transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
            canRoll ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-default'
          }`}
        >
          <DiceFace value={diceValue} isRolling={isRolling} accentHex={meta.hex} />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className={`font-semibold ${meta.textClass}`}>
              {meta.emblem} {isMyTurn ? 'Your turn' : activePlayer?.name ?? 'Waiting'}
            </span>
            {secondsLeft !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono tabular-nums ${
                    secondsLeft <= 7 ? 'text-red-400 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {secondsLeft}s
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 truncate text-sm font-medium text-slate-100">{statusMessage}</p>
        </div>
      </div>

      {/* Right: Primary Roll CTA + Mute button */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onRoll}
          disabled={!canRoll}
          className={`min-h-[46px] rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
            canRoll
              ? 'bg-blue-600 text-white shadow-[0_4px_16px_rgba(37,99,235,0.4)] hover:bg-blue-500 active:scale-[0.97]'
              : 'bg-white/6 text-slate-400 cursor-not-allowed'
          }`}
        >
          {isRolling
            ? 'Rolling...'
            : isMyTurn && turnPhase === 'AWAIT_MOVE'
              ? 'Pick token'
              : 'Roll dice'}
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/8 bg-white/4 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
