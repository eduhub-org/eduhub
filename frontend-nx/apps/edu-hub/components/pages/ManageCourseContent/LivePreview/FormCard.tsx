import { FC, ReactNode } from 'react';

/** A group of fields in the form beside the preview. */
export const FormCard: FC<{ title: string; hint?: string; children: ReactNode }> = ({ title, hint, children }) => (
  <section className="rounded-2xl border border-border-primary bg-bg-card px-2 py-4 sm:px-4 sm:py-6">
    <div className="mb-4 px-2">
      <h2 className="text-lg font-bold text-label-primary">{title}</h2>
      {hint && <p className="text-sm text-label-secondary">{hint}</p>}
    </div>
    {children}
  </section>
);
