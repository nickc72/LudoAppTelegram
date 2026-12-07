import { Check, Copy, Crown, Loader2, Share2, Users } from 'lucide-react';
import { FACTION_META, type GameMode, type RoomSnapshot } from '../shared/ludoTypes.ts';
import { CornerDecor } from './CornerDecor.tsx';

interface RoomLobbyProps {
  room: RoomSnapshot;
  myUserId: string;
  botUsername: string;
  copied: boolean;
  onConfigure: (config: { mode?: GameMode; maxPlayers?: 2 | 3 | 4 }) => void;
  onStartMatch: () => void;
  onInviteFriends: () => void;
  onCopyCode: () => void;
  onLeaveRoom: () => void;
}

export function RoomLobby({
  room,
  myUserId,
  botUsername,
  copied,
  onConfigure,
  onStartMatch,
  onInviteFriends,
  onCopyCode,
  onLeaveRoom,
}: RoomLobbyProps) {
  const isHost = room.hostId === myUserId;
  const canStart = isHost && room.players.length >= 2;
  const openSeats = room.maxPlayers - room.players.length;

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-hidden px-5 pt-10 pb-6">
      <CornerDecor />

      {/* Center Lobby Column */}
      <div className="relative z-10 mx-auto flex w-full max-w-[340px] flex-1 flex-col justify-center">
        {/* Matcho-style Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/6 text-slate-100">
            <Users className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">ROOM</h1>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
            <span>Code</span>
            <button
              type="button"
              onClick={onCopyCode}
              className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tracking-wider text-slate-100 hover:text-blue-400 transition-colors"
            >
              {room.roomId}
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-slate-400" />}
            </button>
            <span aria-hidden="true">·</span>
            <span>{room.mode === 'QUICK' ? 'Quick' : 'Classic'}</span>
          </div>
        </div>

        {/* Elevated Dark Roster Card (inspired by Matcho) */}
        <div className="rounded-3xl border border-white/8 bg-[#121728]/95 p-4 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
          {/* Waiting Header Row */}
          <div className="mb-3 flex items-center justify-between border-b border-white/6 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-slate-300">
                {openSeats > 0 ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-300" />
                ) : (
                  <Check className="h-4 w-4 text-emerald-400" />
                )}
              </div>
              <span className="text-sm text-slate-300">
                {openSeats > 0 ? 'Waiting for players...' : 'Room ready to start'}
              </span>
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-white">
              {room.players.length} / {room.maxPlayers}
            </span>
          </div>

          {/* Joined Players List */}
          <div className="flex flex-col gap-2.5">
            {room.players.map((player) => {
              const meta = FACTION_META[player.color];
              const isMe = player.id === myUserId;
              const isPlayerHost = player.id === room.hostId;

              return (
                <div
                  key={player.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.03] px-3 py-2.5"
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
                        {player.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-white">
                          {isMe ? `${player.name} (You)` : player.name}
                        </span>
                        {isPlayerHost && (
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Host" />
                        )}
                      </div>
                      <div className="text-xs text-slate-400">
                        <span className={meta.textClass}>{meta.emblem}</span> {meta.label}
                        {!player.connected && ' · Reconnecting'}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Host Ruleset & Seat Controls */}
        <div className="mt-4 rounded-2xl border border-white/8 bg-[#121728]/90 p-3.5">
          {isHost ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">Ruleset</span>
                <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                  {(['CLASSIC', 'QUICK'] as const).map((modeOption) => (
                    <button
                      key={modeOption}
                      type="button"
                      onClick={() => onConfigure({ mode: modeOption })}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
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

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">Players</span>
                <div className="flex items-center gap-1 rounded-xl bg-[#0B0E18] p-1">
                  {([2, 3, 4] as const).map((seats) => {
                    const disabled = seats < room.players.length;
                    return (
                      <button
                        key={seats}
                        type="button"
                        disabled={disabled}
                        onClick={() => onConfigure({ maxPlayers: seats })}
                        className={`min-h-[34px] min-w-[40px] rounded-lg px-2.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                          room.maxPlayers === seats
                            ? 'bg-blue-600 text-white'
                            : disabled
                              ? 'text-slate-600 cursor-not-allowed'
                              : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {seats}P
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-slate-400">
                {room.mode === 'QUICK'
                  ? 'Quick: 1 token starts on the board · First to 2 Home wins.'
                  : 'Classic: Roll 6 to deploy · Safe star tiles · First to 4 Home wins.'}
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>
                {room.mode === 'QUICK' ? 'Quick Mode (2 tokens to win)' : 'Classic Mode (4 tokens to win)'}
              </span>
              <span className="font-mono text-slate-400">{room.maxPlayers} max</span>
            </div>
          )}
        </div>

        {/* Action Buttons (Ergonomic Thumb Zone) */}
        <div className="mt-4 flex flex-col gap-2.5">
          {isHost ? (
            <button
              type="button"
              onClick={onStartMatch}
              disabled={!canStart}
              className={`min-h-[48px] w-full rounded-2xl px-4 text-sm font-semibold whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 ${
                canStart
                  ? 'bg-blue-600 text-white shadow-[0_8px_24px_rgba(37,99,235,0.4)] hover:bg-blue-500 active:scale-[0.98]'
                  : 'bg-white/8 text-slate-400 cursor-not-allowed'
              }`}
            >
              {canStart ? `Start Match (${room.players.length} Players)` : 'Waiting for 1 more friend'}
            </button>
          ) : (
            <div className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-white/8 bg-white/4 text-sm font-medium text-slate-300">
              Waiting for host to start...
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onInviteFriends}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#171D32] px-4 text-sm font-semibold text-slate-100 whitespace-nowrap transition-colors hover:bg-[#1F2742] active:scale-[0.98]"
            >
              <Share2 className="h-4 w-4" />
              {copied ? 'Link Copied' : 'Invite Friends'}
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="min-h-[44px] rounded-2xl border border-white/8 bg-transparent px-4 text-sm font-medium text-slate-400 whitespace-nowrap transition-colors hover:bg-white/5 hover:text-slate-200"
            >
              Leave
            </button>
          </div>
        </div>

        {/* Matcho-style group chat tip */}
        <div className="mt-6 text-center">
          <p className="text-xs font-semibold text-slate-200">Want to play with more people?</p>
          <p className="mt-0.5 text-xs text-slate-400">Start a new game in a Telegram group!</p>
        </div>
      </div>

      {/* Bottom Bot Handle Bar */}
      <div className="relative z-10 mt-4 text-center text-xs font-medium text-slate-400">
        @{botUsername}
      </div>
    </div>
  );
}
