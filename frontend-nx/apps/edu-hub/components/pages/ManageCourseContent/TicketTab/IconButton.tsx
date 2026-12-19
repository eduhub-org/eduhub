import { FC, ReactNode } from 'react';

/** A Ticket tab row's small icon action (move, delete), named for screen readers and on hover. */
export const IconButton: FC<{ label: string; disabled?: boolean; onClick: () => void; children: ReactNode }> = ({
  label,
  disabled,
  onClick,
  children,
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="rounded p-1 text-lg text-label-secondary hover:text-label-primary disabled:opacity-30"
  >
    {children}
  </button>
);
