import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ compact = false, className = '' }: BrandLogoProps) {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width={compact ? 30 : 34}
        height={compact ? 30 : 34}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="10" fill="url(#ov_grad)" />
        <path
          d="M11.5 18C11.5 14.9624 13.9624 12.5 17 12.5C19.2 12.5 20.5 14.4 21.5 18C22.5 21.6 23.8 23.5 26 23.5C27.933 23.5 29.5 21.0376 29.5 18"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M24.5 18C24.5 14.9624 22.0376 12.5 19 12.5C16.8 12.5 15.5 14.4 14.5 18C13.5 21.6 12.2 23.5 10 23.5C8.067 23.5 6.5 21.0376 6.5 18"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="ov_grad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7666F5" />
            <stop offset="1" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
      </svg>
      {!compact && (
        <div className="flex flex-col leading-[1.08] whitespace-nowrap">
          <span className="font-display text-[13px] font-bold tracking-[0.04em] text-[var(--text-primary)]">
            ONE VISION.
          </span>
          <span className="font-display text-[10px] font-semibold tracking-[0.08em] text-[var(--text-secondary)]">
            MULTIPLE INNOVATIONS.
          </span>
        </div>
      )}
    </div>
  );
}
