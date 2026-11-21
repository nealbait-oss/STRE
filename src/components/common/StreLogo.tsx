import React from 'react';

interface StreLogoProps {
  size?: number;
  showWordmark?: boolean;
  stacked?: boolean;
  className?: string;
}

export const StreLogo: React.FC<StreLogoProps> = ({
  size = 24,
  showWordmark = true,
  stacked = false,
  className = '',
}) => {
  return (
    <div
      className={`inline-flex items-center text-[#FFFFFF] ${
        stacked ? 'flex-col gap-3' : 'flex-row gap-2'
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
        <path
          d="M53 66L27 43L43 24H57L70 37"
          stroke="currentColor"
          strokeWidth="6.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M47 34L73 57L57 76H43L30 63"
          stroke="currentColor"
          strokeWidth="6.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      </svg>

      {showWordmark && (
        <span
          className={`font-sans font-semibold leading-none tracking-[0.16em] text-[#FFFFFF] ${
            stacked ? 'text-lg pl-[0.16em]' : 'text-[13px]'
          }`}
        >
          STRE
        </span>
      )}
    </div>
  );
};
