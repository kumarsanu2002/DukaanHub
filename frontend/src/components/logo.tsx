import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" role="img" aria-label="DukaanHub" className={cn('h-8 w-8', className)}>
      <rect width="32" height="32" rx="9" fill="hsl(var(--primary))" />
      <path
        d="M9 12.5h14l-1.3 10.1a1.6 1.6 0 0 1-1.6 1.4H11.9a1.6 1.6 0 0 1-1.6-1.4L9 12.5Z"
        fill="hsl(var(--primary-foreground))"
        fillOpacity="0.95"
      />
      <path
        d="M12.4 13.3v-1.9a3.6 3.6 0 0 1 7.2 0v1.9"
        stroke="hsl(var(--primary-foreground))"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="16" cy="18.4" r="1.7" fill="hsl(var(--primary))" />
    </svg>
  );
}

export function Logo({ className, to = '/' }: { className?: string; to?: string }) {
  return (
    <Link to={to} className={cn('flex items-center gap-2.5', className)} aria-label="DukaanHub home">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight">
        Dukaan<span className="text-primary">Hub</span>
      </span>
    </Link>
  );
}
