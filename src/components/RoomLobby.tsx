import { Bot, Check, Crown, Loader2, Users } from 'lucide-react';
import { FACTION_META, type GameMode, type RoomSnapshot } from '../shared/ludoTypes.ts';
import { CornerDecor } from './CornerDecor.tsx';

interface RoomLobbyProps {
  room: RoomSnapshot;
  myUserId: string;
  botUsername: string;
  onConfigure: (config: { mode?: GameMode; maxPlayers?: 2 | 3 | 4 }) => void;
  onAddBot: () => void;
  onStartMatch: () => void;
}

export function RoomLobby({
  room,
  myUserId,
  botUsername,
  onConfigure,
  onAddBot,
  onStartMatch,
}: RoomLobbyProps) {
  const isHost = room.hostId === myUserId;
  const canStart = isHost && room.players.length >= 2;
  const openSeats = room.maxPlayers - room.players.length;
  const isAutoStarting = openSeats === 0 && room.players.length >= 2;

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-hidden px-5 pt-10 pb-6">
      <CornerDecor />

      {/* Center Lobby Column */}
      <div className="relative z-10 mx-auto flex w-full max-w-[340px] flex-1 flex-col justify-center">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/8 text-slate-100">
            <Users className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">ROOM</h1>
          <p className="mt-1 text-xs text-slate-400">
            {room.mode === 'QUICK' ? 'Quick Mode · First to 2 Home' : 'Classic Mode · First to 4 Home'}
          </p>
        </div>

        {/* Elevated Dark Roster Card */}
        <div className="rounded-3xl border border-white/10 bg-[#12182B]/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
          <div className="mb-3 flex items-center justify-between border-b border-white/8 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-slate-300">
                {isAutoStarting ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
                )}
              </div>
              <span className="text-sm text-slate-300">
                {isAutoStarting
                  ? 'All seats filled — starting...'
                  : openSeats === 1
                    ? 'Waiting for a player...'
                    : 'Waiting for players...'}
              </span>
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-white">
              {room.players.length} / {room.maxPlayers}
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {room.players.map((player) => {
              const meta = FACTION_META[player.color];
              const isMe = player.id === myUserId;
              const isPlayerHost = player.id === room.hostId;

              return (
                <div
                  key={player.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {player.avatarUrl ? (
                      <img
                        src={player.avatarUrl}
                        alt={player.name}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 shrink-0 rounded-full object-cover ring-2"
                        style={{ '--tw-ring-color': meta.hex } as React.CSSProperties}
                      />
                    ) : (
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                        style={{ backgroundColor: meta.hex }}
                      >
                        {player.isBot ? (
                          <Bot className="h-4 w-4" />
                        ) : (
                          player.name.slice(0, 1).toUpperCase()
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-white">
                          {isMe ? 'You' : player.name}
                        </span>
                        {isPlayerHost && (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Host" />
                        )}
                      </div>
                      <div className="text-xs text-slate-400">
                        {meta.label}
                        {player.isBot ? ' · AI Bot' : !player.connected ? ' · Reconnecting' : ''}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Host Ruleset Toggle & Add Bot option */}
        {isHost && !isAutoStarting && (
          <div className="mt-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#12182B]/90 px-3.5 py-2.5">
              <span className="text-xs font-medium text-slate-400">Ruleset</span>
              <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                {(['CLASSIC', 'QUICK'] as const).map((modeOption) => (
                  <button
                    key={modeOption}
                    type="button"
                    onClick={() => onConfigure({ mode: modeOption })}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                      room.mode === modeOption
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {modeOption === 'CLASSIC' ? 'Classic' : 'Quick'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {openSeats > 0 && (
                <button
                  type="button"
                  onClick={onAddBot}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#172038] px-3.5 text-xs font-semibold text-slate-100 whitespace-nowrap transition-colors hover:bg-[#1F2B4B] active:scale-[0.98]"
                >
                  <Bot className="h-4 w-4 text-emerald-400" />
                  Add Bot
                </button>
              )}

              {canStart && (
                <button
                  type="button"
                  onClick={onStartMatch}
                  className="min-h-[44px] flex-1 rounded-2xl bg-blue-600 px-4 text-xs font-semibold text-white whitespace-nowrap shadow-[0_6px_18px_rgba(37,99,235,0.4)] transition-all hover:bg-blue-500 active:scale-[0.98]"
                >
                  Start Now ({room.players.length}P)
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 text-center">
          <p className="text-xs font-semibold text-slate-200">
            {room.maxPlayers === 2
              ? 'Want to play with more people?'
              : 'First to tap Join gets a seat!'}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {room.maxPlayers === 2
              ? 'Start new game in a group!'
              : 'Match starts automatically when full.'}
          </p>
        </div>
      </div>

      <div className="relative z-10 mt-3 text-center text-xs font-medium text-slate-400">
        @{botUsername}
      </div>
    </div>
  );
}
