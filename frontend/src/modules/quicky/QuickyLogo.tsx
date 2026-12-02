import type { CSSProperties } from 'react';

interface QuickyLogoProps {
  theme?: string;
  height?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Renders the official Quicky wordmark (1.png) with exact proportions and gradient.
 * Automatically picks light/dark sparkle contrast treatment without recolouring lettering.
 */
export function QuickyLogo({ theme = 'light', height = 34, className = '', style }: QuickyLogoProps) {
  const isDark = theme === 'dark';
  return (
    <img
      src={isDark ? '/images/quicky-logo.png' : '/images/quicky-logo-light.png'}
      alt="Quicky"
      height={height}
      className={className}
      style={{
        height: `${height}px`,
        width: 'auto',
        display: 'block',
        objectFit: 'contain',
        flexShrink: 0,
        ...style,
      }}
    />
  );
}
