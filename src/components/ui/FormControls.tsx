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
      {required && <span className="ml-0.5 text-[#EF4444]">*</span>}
    </label>
    {children}
    {error ? (
      <p className="mt-1 text-[11.5px] text-[#DC2626]">{error}</p>
    ) : hint ? (
      <p className="mt-1 text-[11.5px] text-[#64748B]">{hint}</p>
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
    className="inline-flex min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 shrink-0 items-center justify-center rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
  >
    <span
      className={`relative block h-5 w-9 rounded-full border transition-colors duration-150 ${
        checked
          ? 'border-[#2563EB] bg-[#2563EB]'
          : 'border-[#CBD5E1] bg-[#E2E8F0]'
      }`}
    >
      <span
        className={`mt-[2px] block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-[17px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);
