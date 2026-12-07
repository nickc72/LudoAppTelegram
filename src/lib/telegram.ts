export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: TelegramWebAppUser;
  };
  ready: () => void;
  expand: () => void;
  close: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  switchInlineQuery?: (
    query: string,
    chooseChatTypes?: Array<'users' | 'bots' | 'groups' | 'channels'>,
  ) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface ClientLaunchContext {
  isTelegram: boolean;
  initData: string;
  initialRoomCode: string | null;
  previewId: string;
  previewName: string;
}

const PREVIEW_NAMES = ['Nikhil', 'Aarav', 'Maya', 'Zoya', 'Kabir', 'Riya', 'Dev', 'Tara'];

export function sanitizeShortName(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/[^a-zA-Z0-9_]/g, '');
  return cleaned || 'play';
}

function getOrCreatePreviewIdentity(): { previewId: string; previewName: string } {
  const idKey = 'ludo_arena_preview_id';
  const nameKey = 'ludo_arena_preview_name';

  let previewId = '';
  let previewName = '';

  try {
    previewId = sessionStorage.getItem(idKey) ?? '';
    previewName = sessionStorage.getItem(nameKey) ?? '';
  } catch {
    // Ignore storage restriction in embedded iframes
  }

  if (!previewId) {
    const rand = Math.random().toString(36).slice(2, 10);
    previewId = `tab_${rand}`;
    try {
      sessionStorage.setItem(idKey, previewId);
    } catch {
      // Ignore
    }
  }

  if (!previewName) {
    const pick = PREVIEW_NAMES[Math.floor(Math.random() * PREVIEW_NAMES.length)];
    previewName = pick;
    try {
      sessionStorage.setItem(nameKey, previewName);
    } catch {
      // Ignore
    }
  }

  return { previewId, previewName };
}

export function savePreviewName(name: string): void {
  try {
    sessionStorage.setItem('ludo_arena_preview_name', name);
  } catch {
    // Ignore
  }
}

export function initTelegramMiniApp(): ClientLaunchContext {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
  const initData = tg?.initData ?? '';
  const isTelegram = Boolean(initData);

  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.setHeaderColor?.('#0B0E18');
      tg.setBackgroundColor?.('#0B0E18');
    } catch {
      // Ignore unsupported methods on older Telegram clients
    }
  }

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room') ?? params.get('startapp') ?? params.get('tgWebAppStartParam');
  const tgStartParam = tg?.initDataUnsafe?.start_param ?? null;
  const rawRoom = tgStartParam || urlRoom || null;
  const initialRoomCode = rawRoom
    ? rawRoom.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 12) || null
    : null;

  const { previewId, previewName } = getOrCreatePreviewIdentity();

  return {
    isTelegram,
    initData,
    initialRoomCode,
    previewId,
    previewName,
  };
}

export function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'warning'): void {
  const haptic = window.Telegram?.WebApp?.HapticFeedback;
  if (!haptic) return;
  try {
    if (type === 'success' || type === 'warning') {
      haptic.notificationOccurred(type);
    } else {
      haptic.impactOccurred(type);
    }
  } catch {
    // Ignore
  }
}

export function buildCleanTelegramDeepLink(
  roomId: string,
  botUsername: string,
  appShortName: string,
): string {
  const cleanBot = botUsername.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '') || 'LudoPlayGameBot';
  const cleanShort = sanitizeShortName(appShortName);
  return `https://t.me/${cleanBot}/${cleanShort}?startapp=${encodeURIComponent(roomId)}`;
}

export function openTelegramChatPicker(botUsername: string): boolean {
  const tg = window.Telegram?.WebApp;
  if (tg?.switchInlineQuery) {
    try {
      tg.switchInlineQuery('', ['users', 'groups']);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (tg?.openTelegramLink) {
    const cleanBot = botUsername.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '') || 'LudoPlayGameBot';
    tg.openTelegramLink(`https://t.me/${cleanBot}`);
    return true;
  }
  return false;
}

export function openTelegramInvitePicker(
  roomId: string,
  botUsername: string,
  appShortName: string,
): boolean {
  const tg = window.Telegram?.WebApp;
  const deepLink = buildCleanTelegramDeepLink(roomId, botUsername, appShortName);
  const shareText = 'Join my Ludo Arena game!';
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(deepLink)}&text=${encodeURIComponent(shareText)}`;

  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
    return true;
  }
  return false;
}
