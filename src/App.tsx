import { ChevronLeft, Copy, Check } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { DiceControl } from './components/DiceControl.tsx';
import { HomeLauncher } from './components/HomeLauncher.tsx';
import { LudoBoard } from './components/LudoBoard.tsx';
import { PreviewCompanion, type TelegramBotStatus } from './components/PreviewCompanion.tsx';
import { RoomLobby } from './components/RoomLobby.tsx';
import { VictoryModal } from './components/VictoryModal.tsx';
import { soundFx } from './lib/soundFx.ts';
import {
  initTelegramMiniApp,
  openTelegramInvitePicker,
  savePreviewName,
  triggerHaptic,
} from './lib/telegram.ts';
import type { GameMode, RoomSnapshot } from './shared/ludoTypes.ts';

interface SessionUser {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  isTelegramUser: boolean;
}

export default function App() {
  const launchCtx = useMemo(() => initTelegramMiniApp(), []);
  const [user, setUser] = useState<SessionUser>({
    id: `prev_${launchCtx.previewId}`,
    name: launchCtx.previewName,
    isTelegramUser: launchCtx.isTelegram,
  });
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [botStatus, setBotStatus] = useState<TelegramBotStatus>({
    botConfigured: false,
    webhookSecretConfigured: false,
    botUsername: 'LudoArenaBot',
    appShortName: 'play',
    appUrl: typeof window !== 'undefined' ? window.location.origin : '',
  });

  const socketRef = useRef<Socket | null>(null);
  const lastSeqRef = useRef<number>(0);
  const autoJoinedRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setErrorBanner(msg);
    setTimeout(() => {
      setErrorBanner((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Load non-secret bot status for invite links and BotFather setup console
  useEffect(() => {
    fetch('/api/telegram/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TelegramBotStatus | null) => {
        if (data) setBotStatus(data);
      })
      .catch(() => {});
  }, []);

  // Initialize Socket.IO connection
  useEffect(() => {
    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: {
        initData: launchCtx.initData,
        previewId: launchCtx.previewId,
        previewName: launchCtx.previewName,
      },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      // Auto-join deep-linked room from Telegram start_param or ?room= query param
      if (launchCtx.initialRoomCode && !autoJoinedRef.current) {
        autoJoinedRef.current = true;
        socket.emit(
          'room:join',
          { roomId: launchCtx.initialRoomCode },
          (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
            if (res.ok && res.room) {
              setRoom(res.room);
            } else if (res.error) {
              showToast(res.error);
            }
          },
        );
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('session:ready', (payload: { user?: SessionUser }) => {
      if (payload?.user) {
        setUser(payload.user);
      }
    });

    socket.on('room:state', (snapshot: RoomSnapshot) => {
      setRoom(snapshot);
      setIsRolling(false);
    });

    socket.on('room:error', (payload: { message?: string }) => {
      if (payload?.message) showToast(payload.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [launchCtx, showToast]);

  // Keep browser URL synced with current room code for easy reload & sharing
  useEffect(() => {
    if (launchCtx.isTelegram || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (room?.roomId) {
      url.searchParams.set('room', room.roomId);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, [room?.roomId, launchCtx.isTelegram]);

  // Play synthesized Web Audio & Telegram Haptics on game state transitions
  useEffect(() => {
    const act = room?.lastAction;
    if (!act || act.seq <= lastSeqRef.current) return;
    lastSeqRef.current = act.seq;

    switch (act.type) {
      case 'ROLLED':
      case 'NO_MOVES':
      case 'TRIPLE_SIX_FORFEIT':
        soundFx.playDiceRoll();
        triggerHaptic('light');
        break;
      case 'MOVED':
        soundFx.playTokenHop();
        triggerHaptic('light');
        break;
      case 'CAPTURED':
        soundFx.playCapture();
        triggerHaptic('heavy');
        break;
      case 'TOKEN_HOME':
        soundFx.playHomeFinish();
        triggerHaptic('success');
        break;
      case 'MATCH_FINISHED':
        soundFx.playVictory();
        triggerHaptic('success');
        break;
      default:
        break;
    }
  }, [room?.lastAction]);

  // Live per-second turn countdown timer
  useEffect(() => {
    if (!room || room.status !== 'PLAYING' || !room.turnDeadline) {
      setSecondsLeft(null);
      return;
    }

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((room.turnDeadline! - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 300);
    return () => clearInterval(interval);
  }, [room?.status, room?.turnDeadline]);

  const inviteUrl = useMemo(() => {
    if (!room) return typeof window !== 'undefined' ? window.location.origin : '';
    if (launchCtx.isTelegram && botStatus.botUsername) {
      return `https://t.me/${botStatus.botUsername}/${botStatus.appShortName}?startapp=${encodeURIComponent(room.roomId)}`;
    }
    const base = typeof window !== 'undefined' ? window.location.origin : botStatus.appUrl;
    return `${base}/?room=${encodeURIComponent(room.roomId)}`;
  }, [room, launchCtx.isTelegram, botStatus]);

  const copyToClipboard = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        triggerHaptic('light');
        setTimeout(() => setCopied(false), 1800);
      } catch {
        showToast('Could not copy automatically — copy the code manually.');
      }
    },
    [showToast],
  );

  const handleCreateRoom = useCallback(
    (mode: GameMode, maxPlayers: 2 | 3 | 4) => {
      socketRef.current?.emit(
        'room:create',
        { mode, maxPlayers },
        (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
          if (res.ok && res.room) {
            setRoom(res.room);
            triggerHaptic('medium');
          } else if (res.error) {
            showToast(res.error);
          }
        },
      );
    },
    [showToast],
  );

  const handleJoinRoom = useCallback(
    (roomCode: string) => {
      socketRef.current?.emit(
        'room:join',
        { roomId: roomCode },
        (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
          if (res.ok && res.room) {
            setRoom(res.room);
            triggerHaptic('medium');
          } else if (res.error) {
            showToast(res.error);
          }
        },
      );
    },
    [showToast],
  );

  const handleConfigureRoom = useCallback(
    (config: { mode?: GameMode; maxPlayers?: 2 | 3 | 4 }) => {
      if (!room) return;
      socketRef.current?.emit(
        'room:configure',
        { roomId: room.roomId, ...config },
        (res: { ok: boolean; error?: string }) => {
          if (!res.ok && res.error) showToast(res.error);
        },
      );
    },
    [room, showToast],
  );

  const handleStartMatch = useCallback(() => {
    if (!room) return;
    socketRef.current?.emit(
      'room:start',
      { roomId: room.roomId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok && res.error) showToast(res.error);
      },
    );
  }, [room, showToast]);

  const handleRollDice = useCallback(() => {
    if (!room || isRolling) return;
    setIsRolling(true);
    triggerHaptic('medium');
    socketRef.current?.emit(
      'game:roll',
      { roomId: room.roomId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok) {
          setIsRolling(false);
          if (res.error) showToast(res.error);
        }
      },
    );
  }, [room, isRolling, showToast]);

  const handleSelectToken = useCallback(
    (tokenId: number) => {
      if (!room) return;
      socketRef.current?.emit(
        'game:move',
        { roomId: room.roomId, tokenId },
        (res: { ok: boolean; error?: string }) => {
          if (!res.ok && res.error) showToast(res.error);
        },
      );
    },
    [room, showToast],
  );

  const handleRematch = useCallback(() => {
    if (!room) return;
    socketRef.current?.emit(
      'room:rematch',
      { roomId: room.roomId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok && res.error) showToast(res.error);
      },
    );
  }, [room, showToast]);

  const handleLeaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    setRoom(null);
  }, []);

  const handleInviteFriends = useCallback(() => {
    if (!room) return;
    if (launchCtx.isTelegram) {
      const opened = openTelegramInvitePicker(
        room.roomId,
        botStatus.botUsername,
        botStatus.appShortName,
      );
      if (opened) return;
    }
    void copyToClipboard(inviteUrl);
  }, [room, launchCtx.isTelegram, botStatus, inviteUrl, copyToClipboard]);

  const handleUpdatePreviewName = useCallback((nextName: string) => {
    savePreviewName(nextName);
    socketRef.current?.emit(
      'profile:update',
      { name: nextName },
      (res: { ok: boolean; user?: SessionUser }) => {
        if (res.ok && res.user) {
          setUser(res.user);
        }
      },
    );
  }, []);

  const handleRegisterWebhook = useCallback(async () => {
    try {
      const response = await fetch('/api/telegram/register-webhook', { method: 'POST' });
      const data = (await response.json()) as {
        ok: boolean;
        description?: string;
        webhookUrl?: string;
      };
      return data;
    } catch {
      return { ok: false, description: 'Network error while registering webhook.' };
    }
  }, []);

  const activePlayer = room && room.status === 'PLAYING' ? room.players[room.turnIndex] : undefined;
  const isMyTurn = Boolean(activePlayer && activePlayer.id === user.id);

  const turnStatusMessage = useMemo(() => {
    if (!room) return '';
    if (isRolling) return 'Rolling the dice...';
    if (room.lastAction && room.turnPhase === 'AWAIT_ROLL') {
      if (
        room.lastAction.type === 'CAPTURED' ||
        room.lastAction.type === 'TOKEN_HOME' ||
        room.lastAction.type === 'TRIPLE_SIX_FORFEIT' ||
        room.lastAction.type === 'NO_MOVES'
      ) {
        return room.lastAction.message;
      }
    }
    if (isMyTurn) {
      return room.turnPhase === 'AWAIT_ROLL'
        ? 'Tap Roll dice to take your turn'
        : `Rolled ${room.currentDice} — tap a glowing token`;
    }
    return room.turnPhase === 'AWAIT_MOVE'
      ? `${activePlayer?.name ?? 'Player'} rolled ${room.currentDice} — choosing move`
      : `Waiting for ${activePlayer?.name ?? 'player'} to roll`;
  }, [room, isRolling, isMyTurn, activePlayer]);

  // Mini App Shell Content (identical inside Telegram and inside Desktop Preview Frame)
  const miniAppContent = (
    <div className="relative flex h-full min-h-[640px] w-full flex-col overflow-hidden bg-[#0B0E18] text-slate-50">
      {/* Compact Telegram-Style Mini App Top Header (<= 52px) */}
      <header className="relative z-20 flex h-13 shrink-0 items-center justify-between border-b border-white/6 bg-[#0E1220]/95 px-4">
        <div className="flex items-center gap-2 min-w-0">
          {room && (
            <button
              type="button"
              onClick={handleLeaveRoom}
              aria-label="Leave room"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/8 hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
            Play Ludo Arena
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {room && (
            <button
              type="button"
              onClick={() => void copyToClipboard(inviteUrl)}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-white/6 px-2.5 font-mono text-xs font-semibold text-slate-200 transition-colors hover:bg-white/12"
            >
              <span>{room.roomId}</span>
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-slate-400" />}
            </button>
          )}
        </div>
      </header>

      {/* Non-intrusive Error Toast */}
      {errorBanner && (
        <div
          role="alert"
          className="absolute top-15 left-4 right-4 z-40 rounded-xl border border-red-500/30 bg-[#27121A]/95 px-3.5 py-2.5 text-xs font-medium text-red-200 shadow-lg backdrop-blur-sm"
        >
          {errorBanner}
        </div>
      )}

      {/* Main View Switcher: Home -> Room Lobby -> Active Ludo Board */}
      {!room ? (
        <HomeLauncher
          botUsername={botStatus.botUsername}
          playerName={user.name}
          connecting={!connected}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      ) : room.status === 'WAITING' ? (
        <RoomLobby
          room={room}
          myUserId={user.id}
          botUsername={botStatus.botUsername}
          copied={copied}
          onConfigure={handleConfigureRoom}
          onStartMatch={handleStartMatch}
          onInviteFriends={handleInviteFriends}
          onCopyCode={() => void copyToClipboard(room.roomId)}
          onLeaveRoom={handleLeaveRoom}
        />
      ) : (
        <main className="relative flex flex-1 flex-col justify-between gap-3 px-3.5 py-3">
          {/* Mode & Turn Info Bar */}
          <div className="flex items-center justify-between px-1 text-xs text-slate-400">
            <span>
              {room.mode === 'QUICK' ? 'Quick Mode' : 'Classic Mode'} · First to {room.tokensToWin} Home
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {room.players.length} Players
            </span>
          </div>

          {/* Dominant Visual Focal Anchor: 15x15 Ludo Board */}
          <div className="my-auto flex w-full items-center justify-center">
            <LudoBoard room={room} myUserId={user.id} onSelectToken={handleSelectToken} />
          </div>

          {/* Ergonomic Thumb-Zone Dice Control */}
          <DiceControl
            activePlayer={activePlayer}
            isMyTurn={isMyTurn}
            turnPhase={room.turnPhase}
            diceValue={room.currentDice}
            isRolling={isRolling}
            secondsLeft={secondsLeft}
            statusMessage={turnStatusMessage}
            muted={muted}
            onToggleMute={() => {
              const next = !muted;
              soundFx.muted = next;
              setMuted(next);
            }}
            onRoll={handleRollDice}
          />

          {/* Victory Podium Modal */}
          {room.status === 'FINISHED' && (
            <VictoryModal
              room={room}
              myUserId={user.id}
              onRematch={handleRematch}
              onLeave={handleLeaveRoom}
            />
          )}
        </main>
      )}
    </div>
  );

  // Inside real Telegram Mini App: render full-bleed 100dvh mobile sheet
  if (launchCtx.isTelegram) {
    return <div className="h-[100dvh] w-full overflow-hidden bg-[#0B0E18]">{miniAppContent}</div>;
  }

  // Outside Telegram (Browser Preview Mode):
  // Mobile viewports show full-screen Mini App; desktop viewports expand to a balanced 2-column workspace
  return (
    <div className="min-h-[100dvh] w-full bg-[#070911] text-slate-50">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col lg:grid lg:grid-cols-[440px_1fr] lg:items-center lg:gap-10 lg:px-8 lg:py-8">
        {/* Left Column: Playable Telegram Mini App Sheet */}
        <section
          aria-label="Ludo Arena Mini App"
          className="flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#0B0E18] lg:min-h-[760px] lg:max-h-[840px] lg:rounded-[30px] lg:border lg:border-white/10 lg:shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        >
          {miniAppContent}
        </section>

        {/* Right Column (Desktop Companion): Live Telegram Challenge Card + BotFather Setup */}
        <div className="hidden lg:block">
          <PreviewCompanion
            room={room}
            playerName={user.name}
            botStatus={botStatus}
            inviteUrl={inviteUrl}
            copied={copied}
            onCopyInvite={() => void copyToClipboard(inviteUrl)}
            onUpdatePreviewName={handleUpdatePreviewName}
            onRegisterWebhook={handleRegisterWebhook}
          />
        </div>
      </div>
    </div>
  );
}
