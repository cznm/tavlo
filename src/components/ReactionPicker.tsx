import { useState } from 'react';
import { Plus } from 'lucide-react';

const QUICK_EMOJIS = ['❤️', '😂', '😮', '😢', '🙏', '👍'];
const EXTRA_EMOJIS = [
  '🔥',
  '🎉',
  '💯',
  '✨',
  '😍',
  '🤔',
  '👀',
  '👏',
  '🙌',
  '💀',
  '🤝',
  '😎',
  '🥰',
  '😭',
  '🥳',
  '⚡',
  '❤️‍🔥',
  '🚀',
];

interface ReactionPickerProps {
  myEmojis: Set<string>;
  align: 'left' | 'right';
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function ReactionPicker({ myEmojis, align, onSelect, onClose }: ReactionPickerProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`absolute bottom-full z-40 mb-1.5 ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="rounded-2xl border border-zinc-700/80 bg-[#18181e]/95 p-1.5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-0.5">
          {QUICK_EMOJIS.map((emoji) => {
            const active = myEmojis.has(emoji);
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSelect(emoji);
                  onClose();
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition hover:scale-115 hover:bg-zinc-700/70 ${
                  active ? 'bg-zinc-700/80 ring-1 ring-zinc-500' : ''
                }`}
              >
                {emoji}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label="More reactions"
            className={`flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-700/70 hover:text-zinc-100 ${
              expanded ? 'bg-zinc-700/70 text-zinc-100' : ''
            }`}
          >
            <Plus className={`h-4 w-4 transition-transform ${expanded ? 'rotate-45' : ''}`} />
          </button>
        </div>

        {expanded && (
          <div className="mt-1.5 grid grid-cols-6 gap-0.5 border-t border-zinc-800 pt-1.5">
            {EXTRA_EMOJIS.map((emoji) => {
              const active = myEmojis.has(emoji);
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSelect(emoji);
                    onClose();
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition hover:scale-110 hover:bg-zinc-700/70 ${
                    active ? 'bg-zinc-700/80 ring-1 ring-zinc-500' : ''
                  }`}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
