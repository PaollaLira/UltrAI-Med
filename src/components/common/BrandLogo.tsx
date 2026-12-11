import React, { useState } from 'react';
import brandIconDataUrl from '../../assets/ultrai-brand-icon.png?inline';

interface BrandLogoProps {
  className?: string;
  alt?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = 'w-full h-full object-cover',
  alt = 'UltrAI Med',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full"
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={!alt || undefined}
      >
        <rect width="64" height="64" rx="14" fill="#09142B" />
        <path
          d="M30 8h4v6l2 4v12c0 3.5-1.5 6.5-4 6.5s-4-3-4-6.5V18l2-4V8z"
          fill="#E2E8F0"
        />
        <rect x="24" y="30" width="16" height="6" rx="3" fill="#CBD5E1" />
        <path
          d="M24 41c4.5 3.5 11.5 3.5 16 0"
          fill="none"
          stroke="#22D3EE"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M19 46c7.5 5 18.5 5 26 0"
          fill="none"
          stroke="#06B6D4"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M14 51c10.5 6.5 25.5 6.5 36 0"
          fill="none"
          stroke="#0891B2"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <img
      src={brandIconDataUrl}
      alt={alt}
      decoding="sync"
      loading="eager"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
