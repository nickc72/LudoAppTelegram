import { RotateCcw, Trophy } from 'lucide-react';
import { FACTION_META, type RoomSnapshot } from '../shared/ludoTypes.ts';

interface VictoryModalProps {
  room: RoomSnapshot;
  myUserId: string;
  onRematch: () => void;
  onLeave: () => void;
}

export function VictoryModal({ room, myUserId, onRematch, onLeave }: VictoryModalProps) {
  const rankedPlayers = room.winnerOrder
    .map((id) => room.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const champion = rankedPlayers[0];
  const champMeta = champion ? FACTION_META[champion.color] : FACTION_META.yellow;

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      <div className="w-full max-w-[340px] rounded-3xl border border-white/12 bg-[#14192B] p-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <div
          className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl text-white"
          style={{ backgroundColor: `${champMeta.hex}26`, border: `1px solid ${champMeta.hex}88` }}
        >
          <Trophy className="h-7 w-7" style={{ color: champMeta.lightHex }} />
        </div>

        <h2 id="victory-title" className="font-display text-2xl font-extrabold text-white">
          {champion ? `${champion.name} Wins!` : 'Match Complete'}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {room.mode === 'QUICK' ? 'Quick Mode' : 'Classic Mode'} · Room {room.roomId}
        </p>

        {/* Podium Standings */}
        <div className="mt-5 flex flex-col gap-2 text-left">
          {rankedPlayers.map((player, idx) => {
            const meta = FACTION_META[player.color];
            const finished = player.tokens.filter((t) => t.progress === 56).length;

            return (
              <div
                key={player.id}
                className="flex items-center justify-between rounded-2xl border border-white/6 bg-[#0E1220] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-5 font-mono text-xs font-bold tabular-nums text-slate-400">
                    #{idx + 1}
                  </span>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: meta.hex }}
                  >
                    {meta.emblem}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {player.name}
                      {player.id === myUserId ? ' (You)' : ''}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {finished}/{room.tokensToWin} home · {player.captures} captures
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onRematch}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-500 active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" />
            Play Again
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[44px] w-full rounded-2xl border border-white/8 bg-transparent px-4 text-sm font-medium text-slate-300 whitespace-nowrap transition-colors hover:bg-white/5"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
