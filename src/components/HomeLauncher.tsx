import { ArrowRight, Dices, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { GameMode } from '../shared/ludoTypes.ts';
import { CornerDecor } from './CornerDecor.tsx';

interface HomeLauncherProps {
  botUsername: string;
  playerName: string;
  connecting: boolean;
  onCreateRoom: (mode: GameMode, maxPlayers: 2 | 3 | 4) => void;
  onJoinRoom: (roomCode: string) => void;
}

export function HomeLauncher({
  botUsername,
  playerName,
  connecting,
  onCreateRoom,
  onJoinRoom,
}: HomeLauncherProps) {
  const [mode, setMode] = useState<GameMode>('CLASSIC');
  const [maxPlayers, setMaxPlayers] = useState<2 | 3 | 4>(4);
  const [joinCode, setJoinCode] = useState('');

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length >= 4) {
      onJoinRoom(cleaned);
    }
  };

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-hidden px-5 pt-10 pb-6">
      <CornerDecor />

      <div className="relative z-10 mx-auto flex w-full max-w-[340px] flex-1 flex-col justify-center">
        {/* Brand Title */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#161C30] text-blue-400 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            <Dices className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            Ludo Arena
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Playing as <span className="font-semibold text-slate-200">{playerName}</span> · 2–4 online players
          </p>
        </div>

        {/* Create Room Card */}
        <div className="rounded-3xl border border-white/8 bg-[#121728]/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Ruleset</span>
              <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                {(['CLASSIC', 'QUICK'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                      mode === m ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m === 'CLASSIC' ? 'Classic' : 'Quick'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Max Players</span>
              <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                {([2, 3, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setMaxPlayers(n)}
                    className={`min-h-[34px] min-w-[40px] rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                      maxPlayers === n ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {n}P
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-slate-400">
              {mode === 'QUICK'
                ? 'Quick: 1 token starts deployed · First to 2 Home wins.'
                : 'Classic: Roll 6 to deploy · Safe stars · First to 4 Home wins.'}
            </p>

            <button
              type="button"
              disabled={connecting}
              onClick={() => onCreateRoom(mode, maxPlayers)}
              className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-sm font-semibold text-white whitespace-nowrap shadow-[0_8px_24px_rgba(37,99,235,0.4)] transition-all hover:bg-blue-500 active:scale-[0.98] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Create Room
            </button>
          </div>
        </div>

        {/* Join Existing Room by Code */}
        <form onSubmit={handleJoinSubmit} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            placeholder="Enter room code"
            aria-label="Room code"
            className="min-h-[46px] flex-1 rounded-2xl border border-white/10 bg-[#121728] px-4 font-mono text-sm tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={connecting || joinCode.trim().length < 4}
            className="flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#182038] px-4 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#222D4D] disabled:opacity-45"
          >
            Join
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="relative z-10 mt-4 text-center text-xs font-medium text-slate-400">
        @{botUsername}
      </div>
    </div>
  );
}
