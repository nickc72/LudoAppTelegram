import { Check, Copy, ExternalLink, Gamepad2, MessageSquare, Settings, UserCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { RoomSnapshot } from '../shared/ludoTypes.ts';

export interface TelegramBotStatus {
  botConfigured: boolean;
  webhookSecretConfigured: boolean;
  botUsername: string;
  appShortName: string;
  appUrl: string;
}

interface PreviewCompanionProps {
  room: RoomSnapshot | null;
  playerName: string;
  botStatus: TelegramBotStatus;
  inviteUrl: string;
  copied: boolean;
  onCopyInvite: () => void;
  onUpdatePreviewName: (name: string) => void;
  onRegisterWebhook: () => Promise<{ ok: boolean; description?: string; webhookUrl?: string }>;
}

const BANNER_URL = '/src/assets/images/ludo_challenge_banner_1796661678547.jpg';

export function PreviewCompanion({
  room,
  playerName,
  botStatus,
  inviteUrl,
  copied,
  onCopyInvite,
  onUpdatePreviewName,
  onRegisterWebhook,
}: PreviewCompanionProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'setup'>('chat');
  const [nameInput, setNameInput] = useState(playerName);
  const [nameSaved, setNameSaved] = useState(false);
  const [bannerError, setBannerError] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookMsg, setWebhookMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveName = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    onUpdatePreviewName(cleaned);
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 1600);
  };

  const handleWebhookClick = async () => {
    setWebhookBusy(true);
    setWebhookMsg(null);
    const res = await onRegisterWebhook();
    setWebhookBusy(false);
    setWebhookMsg({
      ok: res.ok,
      text: res.ok
        ? `Webhook registered at ${res.webhookUrl}`
        : res.description || 'Could not register webhook.',
    });
  };

  const hostPlayer = room?.players.find((p) => p.id === room.hostId) ?? room?.players[0];
  const challengerName = hostPlayer?.name ?? playerName;
  const latestActivity = room?.activityLog[room.activityLog.length - 1] ?? `${playerName} opened Ludo Arena.`;

  return (
    <aside className="flex w-full flex-col gap-5">
      {/* Header + Mode Switcher */}
      <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white">Telegram Chat & Bot Console</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Browser preview mode · Real WebSocket multiplayer across tabs
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[#121728] p-1 border border-white/8">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'chat' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Chat Card
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('setup')}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'setup' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            Bot Setup
          </button>
        </div>
      </div>

      {activeTab === 'chat' ? (
        <div className="flex flex-col gap-5">
          {/* Simulated Telegram Group Chat Bubble (mirrors Matcho screenshot right panel) */}
          <div className="rounded-3xl border border-white/8 bg-[#0E1621] p-5">
            <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
              <span>Telegram Group Preview</span>
              <span className="font-mono">via @{botStatus.botUsername}</span>
            </div>

            <div className="ml-auto max-w-[400px]">
              {/* Telegram Message Bubble */}
              <div className="overflow-hidden rounded-2xl rounded-br-md bg-[#2B5278]/90 p-2.5 text-slate-100 shadow-lg">
                <div className="mb-2 px-1 text-xs font-semibold text-sky-300">
                  via @{botStatus.botUsername}
                </div>

                {/* Challenge Banner Artwork */}
                <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#0D111D]">
                  {!bannerError ? (
                    <img
                      src={BANNER_URL}
                      alt="Ludo Arena multiplayer challenge artwork"
                      referrerPolicy="no-referrer"
                      onError={() => setBannerError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#161E34] to-[#0B0E18] p-4 text-center">
                      <Gamepad2 className="mb-2 h-8 w-8 text-blue-400" />
                      <span className="font-display text-lg font-bold text-white">Ludo Arena</span>
                    </div>
                  )}
                </div>

                {/* Live Challenge Message Text */}
                <div className="mt-2.5 px-1 text-sm leading-snug text-slate-50">
                  <span className="font-semibold">{challengerName}</span> challenges you to play{' '}
                  <span className="font-semibold">Ludo Arena</span>
                  {room ? ` (${room.mode === 'QUICK' ? 'Quick' : 'Classic'})` : ''}
                </div>

                {/* Live-Edited Telegram Quote Box */}
                <div className="mt-2 rounded-lg bg-black/25 px-3 py-2 text-xs text-sky-100">
                  <div className="font-medium">{latestActivity}</div>
                  {room && (
                    <div className="mt-0.5 text-[11px] text-sky-200/80 font-mono tabular-nums">
                      Room {room.roomId} · {room.players.length}/{room.maxPlayers} players
                    </div>
                  )}
                </div>
              </div>

              {/* Telegram Inline Keyboard Action Button */}
              <div className="mt-1.5 flex gap-1.5">
                {room ? (
                  <a
                    href={inviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#243242] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#2E4054]"
                  >
                    <Gamepad2 className="h-4 w-4 text-sky-300" />
                    <span>Join the game (New Tab)</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                ) : (
                  <div className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#243242]/60 px-4 text-xs text-slate-300">
                    Create a room on the left to activate the live join button
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Multi-Tab Real Multiplayer Controls */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Tab Identity Editor */}
            <form
              onSubmit={handleSaveName}
              className="rounded-2xl border border-white/8 bg-[#121728] p-4"
            >
              <label htmlFor="preview-player-name" className="block text-xs font-semibold text-slate-300">
                Your Preview Display Name
              </label>
              <p className="mt-0.5 text-xs text-slate-400">
                Inside Telegram, this syncs automatically from your Telegram profile.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <input
                  id="preview-player-name"
                  type="text"
                  maxLength={24}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0B0E18] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-white/16"
                >
                  {nameSaved ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <UserCheck className="h-3.5 w-3.5" />}
                  {nameSaved ? 'Saved' : 'Update'}
                </button>
              </div>
            </form>

            {/* Test 2-4 Players Live */}
            <div className="rounded-2xl border border-white/8 bg-[#121728] p-4">
              <div className="text-xs font-semibold text-slate-300">Test 2–4 Human Players Live</div>
              <p className="mt-0.5 text-xs text-slate-400">
                Each browser tab gets its own unique seat over Socket.IO. Open the invite link in another tab to play right now.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  disabled={!room}
                  onClick={onCopyInvite}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-500 disabled:opacity-45"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Invite Copied' : 'Copy Invite Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Tab 2: Concrete @BotFather Deployment Guide */
        <div className="flex flex-col gap-4 rounded-3xl border border-white/8 bg-[#121728] p-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/8 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Connect to Your Telegram Bot</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Follow these 4 steps in @BotFather to launch Ludo Arena inside any Telegram chat.
              </p>
            </div>
            <div className="text-right text-xs font-mono text-slate-300">
              {botStatus.botConfigured ? 'Bot Token Ready' : 'Token Not Set'}
            </div>
          </div>

          <ol className="flex flex-col gap-3.5 text-xs text-slate-300 leading-relaxed">
            <li className="rounded-2xl bg-[#0B0E18]/80 p-3.5">
              <div className="font-semibold text-white">01. Create Bot & Enable Inline Mode</div>
              <p className="mt-1 text-slate-400">
                Open <span className="font-mono text-slate-200">@BotFather</span> in Telegram, run{' '}
                <span className="font-mono text-slate-200">/newbot</span>, then run{' '}
                <span className="font-mono text-slate-200">/setinline</span> and{' '}
                <span className="font-mono text-slate-200">/setinlinefeedback</span> (set to{' '}
                <span className="font-mono text-slate-200">100%</span>) so the server can live-update chat cards as friends join.
              </p>
            </li>

            <li className="rounded-2xl bg-[#0B0E18]/80 p-3.5">
              <div className="font-semibold text-white">02. Register Direct Link Mini App</div>
              <p className="mt-1 text-slate-400">
                In <span className="font-mono text-slate-200">@BotFather</span>, run{' '}
                <span className="font-mono text-slate-200">/newapp</span>, pick your bot, choose short name{' '}
                <span className="font-mono text-slate-200">{botStatus.appShortName}</span>, and set the Web App URL to:
              </p>
              <div className="mt-2 truncate rounded-lg bg-[#141A2E] px-2.5 py-1.5 font-mono text-[11px] text-sky-300">
                {botStatus.appUrl || window.location.origin}
              </div>
            </li>

            <li className="rounded-2xl bg-[#0B0E18]/80 p-3.5">
              <div className="font-semibold text-white">03. Set Server Environment Secrets</div>
              <p className="mt-1 text-slate-400">
                Add <span className="font-mono text-slate-200">TELEGRAM_BOT_TOKEN</span>,{' '}
                <span className="font-mono text-slate-200">TELEGRAM_BOT_USERNAME</span>,{' '}
                <span className="font-mono text-slate-200">TELEGRAM_APP_SHORT_NAME</span>, and a random{' '}
                <span className="font-mono text-slate-200">TELEGRAM_WEBHOOK_SECRET</span> in your deployment secrets.
              </p>
            </li>

            <li className="rounded-2xl bg-[#0B0E18]/80 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-white">04. Register Telegram Webhook</div>
                  <p className="mt-1 text-slate-400">
                    Points Telegram updates to <span className="font-mono text-slate-200">/api/telegram/webhook</span>.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={webhookBusy}
                  onClick={handleWebhookClick}
                  className="min-h-[40px] shrink-0 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  {webhookBusy ? 'Registering...' : 'Register Webhook'}
                </button>
              </div>
              {webhookMsg && (
                <p className={`mt-2 text-xs ${webhookMsg.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {webhookMsg.text}
                </p>
              )}
            </li>
          </ol>
        </div>
      )}
    </aside>
  );
}
