import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import { ALLOWED_EMOJIS, type AllowedEmoji } from '../shared/ludoTypes.ts';

interface EmojiReactionBarProps {
  statusText: string;
  muted: boolean;
  onToggleMute: () => void;
  onSendEmoji: (emoji: AllowedEmoji) => void;
}

export function EmojiReactionBar({
  statusText,
  muted,
  onToggleMute,
  onSendEmoji,
}: EmojiReactionBarProps) {
  const [cooldown, setCooldown] = useState(false);
  const [recentEmoji, setRecentEmoji] = useState<AllowedEmoji | null>(null);

  const handleTap = (emoji: AllowedEmoji) => {
    if (cooldown) return;
    setRecentEmoji(emoji);
    setCooldown(true);
    onSendEmoji(emoji);
    setTimeout(() => setRecentEmoji(null), 260);
    setTimeout(() => setCooldown(false), 900);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {/* Subtle 1-line turn guidance */}
      <div className="px-1 text-center text-xs font-medium text-slate-300">{statusText}</div>

      {/* Live Emoji Reaction Tray + Audio Toggle */}
      <div className="flex items-center justify-between gap-1.5 rounded-2xl border border-white/10 bg-[#13192B] px-2.5 py-2 shadow-[0_10px_28px_rgba(0,0,0,0.4)]">
        <div className="flex flex-1 items-center justify-around gap-1">
          {ALLOWED_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={cooldown}
              onClick={() => handleTap(emoji)}
              aria-label={`Send ${emoji} reaction`}
              className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl transition-transform duration-150 hover:bg-white/8 active:scale-125 disabled:opacity-55 ${
                recentEmoji === emoji ? 'scale-125 bg-white/12' : 'bg-white/[0.03]'
              }`}
            >
              <span aria-hidden="true">{emoji}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
