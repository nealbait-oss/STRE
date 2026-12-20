import React from 'react';

interface StreLogoProps {
  size?: number;
  showWordmark?: boolean;
  stacked?: boolean;
  variant?: 'dark' | 'light' | 'mono-dark' | 'mono-light';
  className?: string;
}

export const StreLogo: React.FC<StreLogoProps> = ({
  size = 28,
  showWordmark = true,
  stacked = false,
  variant = 'dark',
  className = '',
}) => {
  const isLightSurface = variant === 'light' || variant === 'mono-light';
  const topRibbonColor =
    variant === 'mono-dark'
      ? '#FFFFFF'
      : variant === 'mono-light'
        ? '#0F172A'
        : '#34D399';
  const bottomRibbonColor =
    variant === 'mono-dark'
      ? '#E2E8F0'
      : variant === 'mono-light'
        ? '#0F172A'
        : '#10B981';
  const wordmarkColor = isLightSurface ? 'text-[#0F172A]' : 'text-[#FFFFFF]';

  return (
    <div
      className={`inline-flex items-center select-none ${
        stacked ? 'flex-col gap-3' : 'flex-row gap-2.5'
      } ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="STRE"
        className="shrink-0"
      >
        {/* Top Diagonal Ribbon (exact two-ribbon S geometry) */}
        <path
          d="M20 57.5C15.5 51 18.2 41.5 26.8 37.8L73.5 18C79.2 15.6 83 21 78.5 26.4L65 42C62.2 45.2 58.5 47.2 54.2 49L27.5 59.8C24.2 61.1 21.6 59.8 20 57.5Z"
          fill={topRibbonColor}
        />
        {/* Bottom Diagonal Ribbon */}
        <path
          d="M80 42.5C84.5 49 81.8 58.5 73.2 62.2L26.5 82C20.8 84.4 17 79 21.5 73.6L35 58C37.8 54.8 41.5 52.8 45.8 51L72.5 40.2C75.8 38.9 78.4 40.2 80 42.5Z"
          fill={bottomRibbonColor}
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-sans font-extrabold leading-none tracking-[0.14em] ${wordmarkColor} ${
            stacked ? 'text-xl pl-[0.14em]' : 'text-[17px]'
          }`}
        >
          STRE
        </span>
      )}
    </div>
  );
};
