import { Bot, Dices, ExternalLink, Send, Users } from 'lucide-react';
import { useState } from 'react';
import type { GameMode } from '../shared/ludoTypes.ts';
import { CornerDecor } from './CornerDecor.tsx';

interface HomeLauncherProps {
  botUsername: string;
  playerName: string;
  isTelegram: boolean;
  connecting: boolean;
  joinError: string | null;
  onStartInTelegramChat: () => void;
  onPlayVsBots: (mode: GameMode, totalPlayers: 2 | 4) => void;
}

export function HomeLauncher({
  botUsername,
  playerName,
  isTelegram,
  connecting,
  joinError,
  onStartInTelegramChat,
  onPlayVsBots,
}: HomeLauncherProps) {
  const [mode, setMode] = useState<GameMode>('QUICK');
  const [botTableSize, setBotTableSize] = useState<2 | 4>(2);

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-hidden px-5 pt-8 pb-5">
      <CornerDecor />

      <div className="relative z-10 mx-auto flex w-full max-w-[348px] flex-1 flex-col justify-center gap-4">
        {/* Brand Title */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-2.5 flex h-13 w-13 items-center justify-center rounded-2xl border border-white/12 bg-[#161E34] text-blue-400 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
            {joinError ? <Users className="h-6 w-6 text-amber-400" /> : <Dices className="h-6 w-6" />}
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            {joinError ? 'Game Unavailable' : 'Ludo Arena'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            {joinError ? joinError : `Welcome, ${playerName} · Roll & race to Home`}
          </p>
        </div>

        {/* Card 1: Play with Friends in Telegram */}
        <div className="rounded-3xl border border-white/10 bg-[#12182B]/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-white">Play with Friends</span>
            <span className="text-[11px] text-slate-400">2P DM · 4P Group</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Drop a game card in any Telegram chat. Friends tap Join on a first-come, first-served basis.
          </p>

          {isTelegram ? (
            <button
              type="button"
              onClick={onStartInTelegramChat}
              className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-sm font-semibold text-white whitespace-nowrap shadow-[0_8px_22px_rgba(37,99,235,0.4)] transition-all hover:bg-blue-500 active:scale-[0.98]"
            >
              <Send className="h-4 w-4" />
              Send Game to a Chat
            </button>
          ) : (
            <a
              href={`https://t.me/${botUsername}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-sm font-semibold text-white whitespace-nowrap shadow-[0_8px_22px_rgba(37,99,235,0.4)] transition-all hover:bg-blue-500 active:scale-[0.98]"
            >
              <Send className="h-4 w-4" />
              Play in Telegram (@{botUsername})
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>
          )}
        </div>

        {/* Card 2: Instant Solo Match vs Smart Ludo Bots */}
        <div className="rounded-3xl border border-white/10 bg-[#12182B]/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-emerald-400" />
              <span className="text-sm font-semibold text-white">Play vs Bots</span>
            </div>
            <span className="text-[11px] text-slate-400">Solo mode</span>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Ruleset</span>
              <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                {(['QUICK', 'CLASSIC'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                      mode === m ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m === 'QUICK' ? 'Quick' : 'Classic'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">Opponents</span>
              <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                <button
                  type="button"
                  onClick={() => setBotTableSize(2)}
                  className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                    botTableSize === 2
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  1 Bot (1v1)
                </button>
                <button
                  type="button"
                  onClick={() => setBotTableSize(4)}
                  className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                    botTableSize === 4
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  3 Bots (4P)
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={connecting}
              onClick={() => onPlayVsBots(mode, botTableSize)}
              className="mt-1 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white whitespace-nowrap shadow-[0_8px_22px_rgba(16,185,129,0.32)] transition-all hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50"
            >
              <Bot className="h-4 w-4" />
              Start vs {botTableSize === 2 ? '1 Bot' : '3 Bots'}
            </button>
          </div>
        </div>
      </div>

      <div className="relative z-10 mt-3 text-center text-xs font-medium text-slate-400">
        @{botUsername}
      </div>
    </div>
  );
}
