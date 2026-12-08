import { useState } from 'react';

export function Avatar({ src, name = '', size = 'md', className = '' }) {
  const [imgError, setImgError] = useState(false);

  const sizes = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-16 h-16 text-base',
    xl: 'w-20 h-20 text-lg',
  };

  const initials = String(name || 'M')
    .replace(/^Dr\.\s*|^د\.\s*/i, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizes[size] || sizes.md} rounded-xl object-cover border border-[#E4EAF1] shrink-0 bg-[#EAF3FB] ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizes[size] || sizes.md} rounded-xl bg-[#EAF3FB] text-[#1769AA] border border-[#D4E6F6] font-semibold flex items-center justify-center shrink-0 select-none ${className}`}
      aria-label={name}
    >
      {initials || 'MB'}
    </div>
  );
}
