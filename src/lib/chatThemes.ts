import type { CSSProperties } from 'react';
import type { ChatThemeId } from './types';

export interface ChatTheme {
  id: ChatThemeId;
  name: string;
  bgStyle: CSSProperties;
  previewStyle: CSSProperties;
  ownBubbleClass: string;
  peerBubbleClass: string;
}

export const CHAT_THEMES: ChatTheme[] = [
  {
    id: 'classic',
    name: 'Classic Dark',
    bgStyle: {
      backgroundColor: '#09090b',
    },
    previewStyle: {
      backgroundColor: '#0f0f12',
    },
    ownBubbleClass: 'bg-zinc-100 text-zinc-950',
    peerBubbleClass: 'border border-zinc-800/90 bg-[#151519] text-zinc-100',
  },
  {
    id: 'midnight',
    name: 'Midnight Blue',
    bgStyle: {
      backgroundImage:
        'radial-gradient(circle at 20% 15%, rgba(37, 99, 235, 0.22), transparent 55%), radial-gradient(circle at 80% 85%, rgba(56, 189, 248, 0.14), transparent 55%), linear-gradient(180deg, #070c18 0%, #09090b 100%)',
    },
    previewStyle: {
      backgroundImage: 'linear-gradient(135deg, #172554 0%, #0c1324 100%)',
    },
    ownBubbleClass: 'bg-blue-600 text-white',
    peerBubbleClass: 'border border-blue-900/50 bg-[#11192d]/90 text-blue-50',
  },
  {
    id: 'emerald',
    name: 'Emerald Night',
    bgStyle: {
      backgroundImage:
        'radial-gradient(circle at 25% 20%, rgba(16, 185, 129, 0.20), transparent 55%), radial-gradient(circle at 85% 80%, rgba(20, 184, 166, 0.14), transparent 50%), linear-gradient(180deg, #05130e 0%, #090b0a 100%)',
    },
    previewStyle: {
      backgroundImage: 'linear-gradient(135deg, #064e3b 0%, #061510 100%)',
    },
    ownBubbleClass: 'bg-emerald-600 text-white',
    peerBubbleClass: 'border border-emerald-900/50 bg-[#0d1f19]/90 text-emerald-50',
  },
  {
    id: 'plum',
    name: 'Plum',
    bgStyle: {
      backgroundImage:
        'radial-gradient(circle at 20% 15%, rgba(168, 85, 247, 0.22), transparent 55%), radial-gradient(circle at 85% 85%, rgba(236, 72, 153, 0.14), transparent 55%), linear-gradient(180deg, #130b1c 0%, #09090b 100%)',
    },
    previewStyle: {
      backgroundImage: 'linear-gradient(135deg, #4c1d95 0%, #160c22 100%)',
    },
    ownBubbleClass: 'bg-purple-600 text-white',
    peerBubbleClass: 'border border-purple-900/50 bg-[#1c1329]/90 text-purple-50',
  },
  {
    id: 'sunset',
    name: 'Sunset Glow',
    bgStyle: {
      backgroundImage:
        'radial-gradient(circle at 18% 15%, rgba(249, 115, 22, 0.20), transparent 55%), radial-gradient(circle at 82% 85%, rgba(244, 63, 94, 0.18), transparent 55%), linear-gradient(180deg, #190d0f 0%, #0a0909 100%)',
    },
    previewStyle: {
      backgroundImage: 'linear-gradient(135deg, #9a3412 0%, #2a0f18 100%)',
    },
    ownBubbleClass: 'bg-gradient-to-br from-orange-500 to-rose-500 text-white',
    peerBubbleClass: 'border border-rose-950/70 bg-[#231417]/90 text-orange-50',
  },
  {
    id: 'grid',
    name: 'Subtle Grid',
    bgStyle: {
      backgroundColor: '#09090c',
      backgroundImage:
        'linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)',
      backgroundSize: '28px 28px',
    },
    previewStyle: {
      backgroundColor: '#0f0f13',
      backgroundImage:
        'linear-gradient(to right, rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.09) 1px, transparent 1px)',
      backgroundSize: '12px 12px',
    },
    ownBubbleClass: 'bg-zinc-100 text-zinc-950',
    peerBubbleClass: 'border border-zinc-700/80 bg-[#17171d]/95 text-zinc-100',
  },
];

export function getChatTheme(themeId?: string | null): ChatTheme {
  return CHAT_THEMES.find((t) => t.id === themeId) ?? CHAT_THEMES[0];
}
