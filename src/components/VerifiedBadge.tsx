import type { VerificationType } from '../lib/types';

interface VerifiedBadgeProps {
  verified?: boolean;
  type?: VerificationType | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
};

function getLabel(type?: VerificationType | null): string {
  switch (type) {
    case 'staff':
      return 'Verified Staff';
    case 'official':
      return 'Official Account';
    case 'creator':
      return 'Verified Creator';
    case 'paid':
      return 'Verified Account';
    default:
      return 'Verified';
  }
}

function getFill(type?: VerificationType | null): string {
  switch (type) {
    case 'staff':
      return '#10b981'; // emerald for staff
    case 'official':
      return '#f59e0b'; // gold for official
    default:
      return '#0ea5e9'; // classic Instagram sky blue
  }
}

export function VerifiedBadge({
  verified,
  type,
  size = 'sm',
  className = '',
}: VerifiedBadgeProps) {
  if (!verified) return null;

  const label = getLabel(type);
  const fill = getFill(type);

  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      className={`inline-block shrink-0 align-middle ${SIZE_MAP[size]} ${className}`}
    >
      <title>{label}</title>
      <path
        fill={fill}
        d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
      />
      <path
        fill="#ffffff"
        d="M10.54 16.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"
      />
    </svg>
  );
}
