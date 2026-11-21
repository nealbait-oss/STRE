import React from 'react';

interface FieldGroupProps {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export const FieldGroup: React.FC<FieldGroupProps> = ({
  label,
  hint,
  error,
  required,
  children,
}) => (
  <div>
    <label className="ent-label">
      {label}
      {required && <span className="ml-0.5 text-[#F5F5F5]">*</span>}
    </label>
    {children}
    {error ? (
      <p className="mt-1 text-[11px] text-[#C75B5B]">{error}</p>
    ) : hint ? (
      <p className="mt-1 text-[11px] text-[#707070]">{hint}</p>
    ) : null}
  </div>
);

interface SwitchToggleProps {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  ariaLabel: string;
}

export const SwitchToggle: React.FC<SwitchToggleProps> = ({
  checked,
  disabled = false,
  onChange,
  ariaLabel,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={onChange}
    className={`relative h-5 w-9 shrink-0 rounded-[3px] border transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
      checked
        ? 'border-[#FFFFFF] bg-[#FFFFFF]'
        : 'border-[#3A3A3A] bg-[#0D0D0D]'
    }`}
  >
    <span
      className={`block h-3.5 w-3.5 rounded-[2px] transition-transform duration-150 ${
        checked ? 'translate-x-[17px] bg-[#0A0A0A]' : 'translate-x-[2px] bg-[#707070]'
      }`}
    />
  </button>
);
