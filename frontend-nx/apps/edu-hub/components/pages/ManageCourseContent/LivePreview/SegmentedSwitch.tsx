import { ReactNode } from 'react';

interface SegmentedSwitchProps<T extends string> {
  label: string;
  options: { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** Two or three choices in one pill, one of them active. */
export const SegmentedSwitch = <T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: SegmentedSwitchProps<T>) => (
  <div role="group" aria-label={label} className={`flex rounded-full border border-border-primary p-1 ${className}`}>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={option.value === value}
        onClick={() => onChange(option.value)}
        className={`flex min-h-9 flex-1 touch-manipulation items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
          option.value === value ? 'bg-label-primary text-fill-primary' : 'text-label-primary hover:text-brand-light'
        }`}
      >
        {option.icon}
        {option.label}
      </button>
    ))}
  </div>
);
