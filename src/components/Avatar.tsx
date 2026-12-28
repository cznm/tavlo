import { useState } from 'react';
import { getInitial } from '../lib/utils';

interface AvatarProps {
  src?: string | null;
  displayName?: string | null;
  username?: string | null;
  color?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({
  src,
  displayName,
  username,
  color,
  size = 'md',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;
  const bg = color || '#3b82f6';

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full select-none ${SIZE_CLASSES[size]} ${className}`}
      style={showImage ? undefined : { backgroundColor: bg }}
      aria-label={displayName || username || 'Avatar'}
    >
      {showImage ? (
        <img
          src={src!}
          alt={displayName || username || 'avatar'}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          loading="lazy"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-semibold text-white">
          {getInitial(displayName, username)}
        </span>
      )}
    </div>
  );
}
