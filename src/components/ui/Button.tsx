import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
export type ButtonSize = 'xs' | 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#FFFFFF] text-[#0A0A0A] border border-[#FFFFFF] hover:bg-[#E5E5E5] hover:border-[#E5E5E5] active:bg-[#D4D4D4]',
  secondary:
    'bg-[#1A1A1A] text-[#F5F5F5] border border-[#303030] hover:bg-[#222222] hover:border-[#484848] active:bg-[#2A2A2A]',
  tertiary:
    'bg-transparent text-[#A0A0A0] border border-transparent hover:bg-[#202020] hover:text-[#F5F5F5]',
  destructive:
    'bg-[#1A1A1A] text-[#C75B5B] border border-[#4D2626] hover:bg-[#261616] hover:border-[#7A3838]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11.5px] gap-1.5',
  sm: 'h-8 px-3 text-[12px] gap-1.5',
  md: 'h-9 px-3.5 text-[12.5px] gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'sm',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center rounded-[4px] font-medium whitespace-nowrap transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.75} />}
      {children}
    </button>
  );
};
