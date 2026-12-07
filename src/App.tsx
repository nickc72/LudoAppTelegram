import { LogOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { EmojiReactionBar } from './components/EmojiReactionBar.tsx';
import { HomeLauncher } from './components/HomeLauncher.tsx';
import { LudoBoard } from './components/LudoBoard.tsx';
import { PreviewCompanion, type TelegramBotStatus } from './components/PreviewCompanion.tsx';
import { RoomLobby } from './components/RoomLobby.tsx';
import { VictoryModal } from './components/VictoryModal.tsx';
import { soundFx } from './lib/soundFx.ts';
import {
  buildCleanTelegramDeepLink,
  initTelegramMiniApp,
  openTelegramChatPicker,
  savePreviewName,
  triggerHaptic,
} from './lib/telegram.ts';
import type { AllowedEmoji, EmojiReactionEvent, GameMode, RoomSnapshot } from './shared/ludoTypes.ts';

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
  const [joinError, setJoinError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const [muted, setMuted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [reactions, setReactions] = useState<EmojiReactionEvent[]>([]);
  const [botStatus, setBotStatus] = useState<TelegramBotStatus>({
    botConfigured: false,
    webhookSecretConfigured: false,
    botUsername: 'LudoPlayGameBot',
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

  const pushReaction = useCallback((event: EmojiReactionEvent) => {
    soundFx.playEmojiPop();
    triggerHaptic('light');
    setReactions((prev) => [...prev.slice(-6), event]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== event.id));
    }, 1850);
  }, []);

  useEffect(() => {
    fetch('/api/telegram/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TelegramBotStatus | null) => {
        if (data) setBotStatus(data);
      })
      .catch(() => {});
  }, []);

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
      if (launchCtx.initialRoomCode && !autoJoinedRef.current) {
        autoJoinedRef.current = true;
        socket.emit(
          'room:join',
          { roomId: launchCtx.initialRoomCode },
          (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
            if (res.ok && res.room) {
              setJoinError(null);
              setRoom(res.room);
            } else if (res.error) {
              setJoinError(res.error);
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

    socket.on('room:emoji', (event: EmojiReactionEvent) => {
      pushReaction(event);
    });

    socket.on('room:error', (payload: { message?: string }) => {
      if (payload?.message) showToast(payload.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [launchCtx, showToast, pushReaction]);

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

  // Sound FX, Haptics, and contextual Bot emoji reactions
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
      case 'CAPTURED': {
        soundFx.playCapture();
        triggerHaptic('heavy');
        const actor = room.players.find((p) => p.id === act.actorId);
        const victim = room.players.find((p) => p.color === act.capturedColor);
        if (actor?.isBot) {
          pushReaction({
            id: `bot_cap_${act.seq}`,
            playerId: actor.id,
            playerName: actor.name,
            color: actor.color,
            seatIndex: actor.seatIndex,
            emoji: '😎',
            timestamp: Date.now(),
          });
        } else if (victim?.isBot) {
          pushReaction({
            id: `bot_vic_${act.seq}`,
            playerId: victim.id,
            playerName: victim.name,
            color: victim.color,
            seatIndex: victim.seatIndex,
            emoji: '😱',
            timestamp: Date.now(),
          });
        }
        break;
      }
      case 'TOKEN_HOME': {
        soundFx.playHomeFinish();
        triggerHaptic('success');
        const actor = room.players.find((p) => p.id === act.actorId);
        if (actor?.isBot) {
          pushReaction({
            id: `bot_home_${act.seq}`,
            playerId: actor.id,
            playerName: actor.name,
            color: actor.color,
            seatIndex: actor.seatIndex,
            emoji: '🔥',
            timestamp: Date.now(),
          });
        }
        break;
      }
      case 'MATCH_FINISHED':
        soundFx.playVictory();
        triggerHaptic('success');
        break;
      default:
        break;
    }
  }, [room, pushReaction]);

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
    if (launchCtx.isTelegram) {
      return buildCleanTelegramDeepLink(room.roomId, botStatus.botUsername, botStatus.appShortName);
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
        showToast('Could not copy automatically.');
      }
    },
    [showToast],
  );

  const handlePlayVsBots = useCallback(
    (mode: GameMode, totalPlayers: 2 | 4) => {
      setJoinError(null);
      socketRef.current?.emit(
        'room:createBotMatch',
        { mode, totalPlayers },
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

  const handleAddBot = useCallback(() => {
    if (!room) return;
    socketRef.current?.emit(
      'room:addBot',
      { roomId: room.roomId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok && res.error) showToast(res.error);
      },
    );
  }, [room, showToast]);

  const handleStartInTelegramChat = useCallback(() => {
    openTelegramChatPicker(botStatus.botUsername);
  }, [botStatus.botUsername]);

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
    const safetyTimer = setTimeout(() => {
      setIsRolling(false);
    }, 2500);
    socketRef.current?.emit(
      'game:roll',
      { roomId: room.roomId },
      (res: { ok: boolean; error?: string }) => {
        clearTimeout(safetyTimer);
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

  const handleSendEmoji = useCallback(
    (emoji: AllowedEmoji) => {
      if (!room) return;
      socketRef.current?.emit('room:emoji', { roomId: room.roomId, emoji });
    },
    [room],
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
    setJoinError(null);
    setReactions([]);
  }, []);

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

    if (isMyTurn) {
      return room.turnPhase === 'AWAIT_ROLL'
        ? 'Your turn — tap the die to roll!'
        : `You rolled ${room.currentDice} — tap a glowing pawn`;
    }

    const oppName = activePlayer?.name ?? 'Opponent';
    return room.turnPhase === 'AWAIT_MOVE'
      ? `${oppName} rolled ${room.currentDice} — moving...`
      : `${oppName}'s turn...`;
  }, [room, isRolling, isMyTurn, activePlayer]);

  const miniAppContent = (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0A0D16] text-slate-50">
      {!launchCtx.isTelegram && (
        <header className="relative z-20 flex h-12 shrink-0 items-center justify-between border-b border-white/8 bg-[#0E1322] px-4">
          <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap truncate">
            Ludo Arena
          </span>
          {room && (
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-white/6 px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/12 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit
            </button>
          )}
        </header>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="absolute top-3 left-4 right-4 z-40 rounded-xl border border-red-500/35 bg-[#27121A]/95 px-3.5 py-2.5 text-xs font-medium text-red-200 shadow-lg backdrop-blur-sm"
        >
          {errorBanner}
        </div>
      )}

      {!room ? (
        <HomeLauncher
          botUsername={botStatus.botUsername}
          playerName={user.name}
          isTelegram={launchCtx.isTelegram}
          connecting={!connected}
          joinError={joinError}
          onStartInTelegramChat={handleStartInTelegramChat}
          onPlayVsBots={handlePlayVsBots}
        />
      ) : room.status === 'WAITING' ? (
        <RoomLobby
          room={room}
          myUserId={user.id}
          botUsername={botStatus.botUsername}
          onConfigure={handleConfigureRoom}
          onAddBot={handleAddBot}
          onStartMatch={handleStartMatch}
        />
      ) : (
        <main className="relative flex flex-1 flex-col justify-between gap-2 px-3 py-2">
          {/* Compact match header */}
          <div className="flex items-center justify-between px-1 text-xs text-slate-400">
            <span>
              {room.mode === 'QUICK' ? 'Quick' : 'Classic'} · First to {room.tokensToWin} Home
            </span>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition-colors hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave
            </button>
          </div>

          {/* Board with Per-Player Corner Dice, Center Roll Pop & Emoji Bursts */}
          <div className="my-auto flex w-full items-center justify-center">
            <LudoBoard
              room={room}
              myUserId={user.id}
              isRolling={isRolling}
              secondsLeft={secondsLeft}
              reactions={reactions}
              onRoll={handleRollDice}
              onSelectToken={handleSelectToken}
            />
          </div>

          {/* Live Emoji Reaction Bar + Audio Mute */}
          <EmojiReactionBar
            statusText={turnStatusMessage}
            muted={muted}
            onToggleMute={() => {
              const next = !muted;
              soundFx.muted = next;
              setMuted(next);
            }}
            onSendEmoji={handleSendEmoji}
          />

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

  if (launchCtx.isTelegram) {
    return <div className="h-[100dvh] w-full overflow-hidden bg-[#0A0D16]">{miniAppContent}</div>;
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#070911] text-slate-50">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col lg:grid lg:grid-cols-[440px_1fr] lg:items-center lg:gap-10 lg:px-8 lg:py-8">
        <section
          aria-label="Ludo Arena Mini App"
          className="flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#0A0D16] lg:min-h-[760px] lg:max-h-[840px] lg:rounded-[30px] lg:border lg:border-white/10 lg:shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        >
          {miniAppContent}
        </section>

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
