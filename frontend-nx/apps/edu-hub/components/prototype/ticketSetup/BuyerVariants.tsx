// PROTOTYPE — throwaway. Three structurally different buyer dialogs for a
// Ticket (ADR 0010): A one scrolling dialog, B steps, C a shop-style page.
// Choosing happens before login; "Continue" only simulates login + Stripe.
import { FC, ReactNode, useEffect, useRef, useState } from 'react';
import {
  COURSE,
  Option,
  Question,
  Selection,
  Ticket,
  emptySelection,
  euro,
  isSoldOut,
  left,
  total,
  visibleAddons,
  visibleQuestions,
} from './stub';

export type BuyerProps = { ticket: Ticket; compact?: boolean };

// ---------- small shared bits (markup only, no layout) ----------

export const Availability: FC<{ o: Option }> = ({ o }) => {
  const l = left(o);
  if (l === null) return null;
  if (l === 0) return <span className="rounded bg-fill-disabled px-2 py-0.5 text-xs text-label-secondary">Sold out</span>;
  if (l <= 5) return <span className="text-xs text-cta-text">Only {l} left</span>;
  return null;
};

/** Optional explanation behind a small (i). Desktop: hover or focus. Touch:
 *  tap to open, tap again, tap elsewhere or Escape to close. */
export const InfoTip: FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  if (!text) return null;
  return (
    <span ref={ref} className="group relative inline-block align-middle">
      <button
        type="button"
        aria-label="More info"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="-m-1 inline-flex p-2"
      >
        <span className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-label-secondary text-[10px] font-semibold text-label-secondary">
          i
        </span>
      </button>
      <span
        role="tooltip"
        className={`absolute left-0 top-full z-10 w-56 max-w-[calc(100vw-2rem)] rounded border border-border-primary bg-bg-secondary p-2 text-xs font-normal text-label-primary shadow-lg ${
          open ? 'block' : 'hidden'
        } [@media(hover:hover)]:group-hover:block`}
      >
        {text}
      </span>
    </span>
  );
};

export const QuestionField: FC<{ q: Question; sel: Selection; set: (s: Selection) => void }> = ({ q, sel, set }) => {
  const value = sel.answers[q.id];
  const answer = (v: string | string[] | boolean) => set({ ...sel, answers: { ...sel.answers, [q.id]: v } });
  const label = (
    <span className="mb-1 block text-sm font-medium">
      {q.label || <em className="text-label-secondary">(question without text)</em>}
      {q.required ? <span className="text-brand"> *</span> : <span className="text-xs text-label-secondary"> (optional)</span>}
    </span>
  );
  const input = 'w-full rounded border border-border-primary bg-transparent px-3 py-2 text-sm';
  switch (q.type) {
    case 'short':
      return (
        <label className="block">
          {label}
          <input className={input} value={(value as string) ?? ''} onChange={(e) => answer(e.target.value)} />
        </label>
      );
    case 'long':
      return (
        <label className="block">
          {label}
          <textarea className={input} rows={3} value={(value as string) ?? ''} onChange={(e) => answer(e.target.value)} />
        </label>
      );
    case 'checkbox':
      return (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!value} onChange={(e) => answer(e.target.checked)} />
          {q.label}
          {q.required && <span className="text-brand">*</span>}
        </label>
      );
    case 'single':
      return (
        <fieldset>
          {label}
          <div className="flex flex-wrap gap-2">
            {q.options.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => answer(opt)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  value === opt ? 'border-brand bg-brand text-white' : 'border-border-primary'
                }`}
              >
                {opt || '…'}
              </button>
            ))}
          </div>
        </fieldset>
      );
    case 'multi': {
      const arr = (value as string[]) ?? [];
      return (
        <fieldset>
          {label}
          {q.options.map((opt) => (
            <label key={opt} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={arr.includes(opt)}
                onChange={(e) => answer(e.target.checked ? [...arr, opt] : arr.filter((x) => x !== opt))}
              />
              {opt || '…'}
            </label>
          ))}
        </fieldset>
      );
    }
  }
};

export const missingRequired = (t: Ticket, sel: Selection) =>
  visibleQuestions(t, sel).filter((q) => {
    if (!q.required) return false;
    const v = sel.answers[q.id];
    return v === undefined || v === '' || v === false || (Array.isArray(v) && v.length === 0);
  });

/** Drop add-ons whose condition no longer holds after a tier change. */
export const tidy = (t: Ticket, sel: Selection): Selection => {
  const ok = visibleAddons(t, sel).map((a) => a.id);
  return { ...sel, addonIds: sel.addonIds.filter((id) => ok.includes(id)) };
};

export const toggleAddon = (t: Ticket, sel: Selection, id: string) =>
  tidy(t, {
    ...sel,
    addonIds: sel.addonIds.includes(id) ? sel.addonIds.filter((x) => x !== id) : [...sel.addonIds, id],
  });

const ContinueSimulation: FC<{ ticket: Ticket; sel: Selection; onBack: () => void }> = ({ ticket, sel, onBack }) => (
  <div className="space-y-3 text-sm">
    <p className="text-base font-semibold">Simulated next steps</p>
    <ol className="list-decimal space-y-1 pl-5">
      <li>Log in or create an account (Keycloak). Your choice is kept across the redirect.</li>
      <li>Accept the terms, then pay {euro(total(ticket, sel))} with Stripe.</li>
      <li>Back on the course page, or with a widget: &quot;Back to {'{site}'}&quot;.</li>
    </ol>
    <button className="underline" onClick={onBack}>
      ← Back to the choice
    </button>
  </div>
);

export const StatePanel: FC<{ value: unknown }> = ({ value }) => (
  <details className="mt-6 rounded border border-dashed border-yellow-500 bg-black p-2 font-mono text-xs text-yellow-200">
    <summary className="cursor-pointer">Prototype state</summary>
    <pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(value, null, 2)}</pre>
  </details>
);

// ---------- A: one scrolling dialog ----------

export const BuyerA: FC<BuyerProps> = ({ ticket, compact }) => {
  const [sel, setSel] = useState<Selection>(emptySelection());
  const [done, setDone] = useState(false);
  const tiers = ticket.tiers.filter((x) => !x.hidden);
  const addons = visibleAddons(ticket, sel);
  const questions = visibleQuestions(ticket, sel);
  const missing = missingRequired(ticket, sel);
  const canGo = !!sel.tierId && missing.length === 0;

  const body = done ? (
    <ContinueSimulation ticket={ticket} sel={sel} onBack={() => setDone(false)} />
  ) : (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 font-semibold">Choose your ticket</h3>
        <div className="space-y-2">
          {tiers.map((t) => {
            const out = isSoldOut(t);
            return (
              <label
                key={t.id}
                className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${
                  sel.tierId === t.id ? 'border-brand' : 'border-border-primary'
                } ${out ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <input
                  type="radio"
                  disabled={out}
                  checked={sel.tierId === t.id}
                  onChange={() => setSel(tidy(ticket, { ...sel, tierId: t.id }))}
                  className="mt-1"
                />
                <span className="flex-1">
                  <span className="font-medium">{t.name || '(unnamed)'}</span> <Availability o={t} />
                  {t.description && <span className="block text-xs text-label-secondary">{t.description}</span>}
                </span>
                <span className="font-semibold">{t.price === 0 ? 'Free' : euro(t.price)}</span>
              </label>
            );
          })}
        </div>
      </section>
      {ticket.addons.some((a) => !a.hidden) && (
        <section>
          <h3 className="mb-2 font-semibold">Extras</h3>
          {addons.length === 0 && <p className="text-sm text-label-secondary">Choose a ticket to see the extras.</p>}
          <div className="space-y-2">
            {addons.map((a) => {
              const out = isSoldOut(a);
              return (
                <label
                  key={a.id}
                  className={`flex items-start gap-3 rounded border border-border-primary p-3 ${
                    out ? 'opacity-50' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={out}
                    checked={sel.addonIds.includes(a.id)}
                    onChange={() => setSel(toggleAddon(ticket, sel, a.id))}
                    className="mt-1"
                  />
                  <span className="flex-1">
                    <span className="font-medium">{a.name || '(unnamed)'}</span> <Availability o={a} />
                    {a.description && <span className="block text-xs text-label-secondary">{a.description}</span>}
                  </span>
                  <span>+ {euro(a.price)}</span>
                </label>
              );
            })}
          </div>
        </section>
      )}
      {questions.length > 0 && (
        <section className="space-y-4">
          <h3 className="font-semibold">A few questions</h3>
          {questions.map((q) => (
            <QuestionField key={q.id} q={q} sel={sel} set={setSel} />
          ))}
        </section>
      )}
    </div>
  );

  return (
    <div className={compact ? '' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4'}>
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border border-border-primary bg-bg-modal text-label-primary shadow-xl">
        <header className="border-b border-border-primary p-4">
          <p className="text-xs uppercase tracking-wide text-label-secondary">Register</p>
          <h2 className="text-lg font-bold">{COURSE.title}</h2>
        </header>
        <div className="flex-1 overflow-y-auto p-4">{body}</div>
        {!done && (
          <footer className="flex items-center justify-between border-t border-border-primary p-4">
            <span>
              <span className="text-xs text-label-secondary">Total</span>
              <span className="block text-xl font-bold">{euro(total(ticket, sel))}</span>
            </span>
            <button
              disabled={!canGo}
              onClick={() => setDone(true)}
              className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-40"
              title={!sel.tierId ? 'Choose a ticket first' : missing.length ? 'Answer the required questions' : ''}
            >
              Continue
            </button>
          </footer>
        )}
      </div>
      {!compact && <StatePanel value={sel} />}
    </div>
  );
};

// ---------- B: steps ----------

export const BuyerB: FC<BuyerProps> = ({ ticket, compact }) => {
  const [sel, setSel] = useState<Selection>(emptySelection());
  const hasExtras = ticket.addons.some((a) => !a.hidden);
  const steps = ['Ticket', ...(hasExtras ? ['Extras'] : []), ...(visibleQuestions(ticket, sel).length ? ['Questions'] : []), 'Summary'];
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const step = steps[Math.min(i, steps.length - 1)];
  const missing = missingRequired(ticket, sel);
  const canNext = step === 'Ticket' ? !!sel.tierId : step === 'Questions' ? missing.length === 0 : true;

  let content: ReactNode = null;
  if (done) content = <ContinueSimulation ticket={ticket} sel={sel} onBack={() => setDone(false)} />;
  else if (step === 'Ticket')
    content = (
      <div className="grid gap-3 sm:grid-cols-3">
        {ticket.tiers
          .filter((x) => !x.hidden)
          .map((t) => {
            const out = isSoldOut(t);
            return (
              <button
                key={t.id}
                disabled={out}
                onClick={() => setSel(tidy(ticket, { ...sel, tierId: t.id }))}
                className={`flex flex-col items-center rounded-lg border-2 p-4 text-center ${
                  sel.tierId === t.id ? 'border-brand bg-bg-secondary' : 'border-border-primary'
                } disabled:opacity-40`}
              >
                <span className="text-sm">{t.name || '(unnamed)'}</span>
                <span className="my-2 text-2xl font-bold">{t.price === 0 ? 'Free' : euro(t.price)}</span>
                <span className="text-xs text-label-secondary">{t.description}</span>
                <Availability o={t} />
              </button>
            );
          })}
      </div>
    );
  else if (step === 'Extras') {
    const list = visibleAddons(ticket, sel);
    content = (
      <ul className="divide-y divide-border-primary">
        {list.map((a) => {
          const on = sel.addonIds.includes(a.id);
          const out = isSoldOut(a);
          return (
            <li key={a.id} className={`flex items-center justify-between py-3 ${out ? 'opacity-50' : ''}`}>
              <span>
                <span className="font-medium">{a.name}</span> <Availability o={a} />
                <span className="block text-xs text-label-secondary">{a.description}</span>
              </span>
              <button
                disabled={out}
                onClick={() => setSel(toggleAddon(ticket, sel, a.id))}
                className={`min-w-[7rem] rounded border px-3 py-1 text-sm ${on ? 'border-brand bg-brand text-white' : 'border-border-primary'}`}
              >
                {on ? '✓ Added' : `Add ${euro(a.price)}`}
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="py-3 text-sm text-label-secondary">No extras for this ticket.</li>}
      </ul>
    );
  } else if (step === 'Questions')
    content = (
      <div className="space-y-4">
        {visibleQuestions(ticket, sel).map((q) => (
          <QuestionField key={q.id} q={q} sel={sel} set={setSel} />
        ))}
      </div>
    );
  else {
    const tier = ticket.tiers.find((t) => t.id === sel.tierId);
    content = (
      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td className="py-1">{tier?.name}</td>
            <td className="text-right">{euro(tier?.price ?? 0)}</td>
          </tr>
          {visibleAddons(ticket, sel)
            .filter((a) => sel.addonIds.includes(a.id))
            .map((a) => (
              <tr key={a.id}>
                <td className="py-1">{a.name}</td>
                <td className="text-right">{euro(a.price)}</td>
              </tr>
            ))}
          <tr className="border-t border-border-primary font-bold">
            <td className="py-2">Total</td>
            <td className="text-right">{euro(total(ticket, sel))}</td>
          </tr>
        </tbody>
      </table>
    );
  }

  return (
    <div className={compact ? '' : 'fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/60 p-4'}>
      <div className="w-full max-w-2xl rounded-lg border border-border-primary bg-bg-modal p-5 text-label-primary shadow-xl">
        <h2 className="text-lg font-bold">{COURSE.title}</h2>
        <ol className="my-4 flex gap-2 text-xs">
          {steps.map((s, n) => (
            <li
              key={s}
              className={`flex-1 border-t-4 pt-1 ${n <= i ? 'border-brand text-label-primary' : 'border-border-primary text-label-secondary'}`}
            >
              {n + 1}. {s}
            </li>
          ))}
        </ol>
        <div className="min-h-[12rem]">{content}</div>
        {!done && (
          <div className="mt-4 flex items-center justify-between">
            <button className="text-sm underline disabled:invisible" disabled={i === 0} onClick={() => setI(i - 1)}>
              Back
            </button>
            <span className="text-sm text-label-secondary">{euro(total(ticket, sel))}</span>
            {step === 'Summary' ? (
              <button onClick={() => setDone(true)} className="rounded bg-brand px-4 py-2 font-semibold text-white">
                Log in and pay
              </button>
            ) : (
              <button
                disabled={!canNext}
                onClick={() => setI(i + 1)}
                className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-40"
              >
                Next
              </button>
            )}
          </div>
        )}
      </div>
      {!compact && <StatePanel value={{ step, sel }} />}
    </div>
  );
};

// ---------- C: shop-style page with order summary ----------

export const BuyerC: FC<BuyerProps> = ({ ticket, compact }) => {
  const [sel, setSel] = useState<Selection>(emptySelection());
  const [done, setDone] = useState(false);
  const tier = ticket.tiers.find((t) => t.id === sel.tierId);
  const chosenAddons = visibleAddons(ticket, sel).filter((a) => sel.addonIds.includes(a.id));
  const missing = missingRequired(ticket, sel);

  const row = (o: Option, chosen: boolean, onClick: () => void, kind: 'tier' | 'addon') => {
    const out = isSoldOut(o);
    return (
      <div
        key={o.id}
        className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border-primary py-3 ${out ? 'opacity-50' : ''}`}
      >
        <div className="basis-full sm:basis-0 sm:flex-1">
          <p className="font-medium">
            {o.name || '(unnamed)'}
            <InfoTip text={o.description} /> <Availability o={o} />
          </p>
        </div>
        <p className="ml-auto whitespace-nowrap text-right sm:ml-0 sm:w-20">{kind === 'addon' ? '+ ' : ''}{o.price === 0 ? 'Free' : euro(o.price)}</p>
        <button
          disabled={out}
          onClick={onClick}
          className={`w-24 rounded px-3 py-1 text-sm ${chosen ? 'bg-brand text-white' : 'border border-brand text-brand'}`}
        >
          {chosen ? 'Selected' : 'Select'}
        </button>
      </div>
    );
  };

  return (
    <div className={`text-label-primary ${compact ? '' : 'mx-auto max-w-5xl p-6'}`}>
      <h1 className="mb-6 text-2xl font-bold">{COURSE.title}</h1>
      <div className={`grid gap-8 ${compact ? '' : 'md:grid-cols-[1fr_18rem]'}`}>
        <div>
          <h2 className="text-lg font-semibold">Ticket</h2>
          {ticket.tiers
            .filter((t) => !t.hidden)
            .map((t) => row(t, sel.tierId === t.id, () => setSel(tidy(ticket, { ...sel, tierId: t.id })), 'tier'))}
          {visibleAddons(ticket, sel).length > 0 && (
            <>
              <h2 className="mt-6 text-lg font-semibold">Extras</h2>
              {visibleAddons(ticket, sel).map((a) =>
                row(a, sel.addonIds.includes(a.id), () => setSel(toggleAddon(ticket, sel, a.id)), 'addon')
              )}
            </>
          )}
          {visibleQuestions(ticket, sel).length > 0 && (
            <>
              <h2 className="mb-3 mt-6 text-lg font-semibold">About you</h2>
              <div className="space-y-4">
                {visibleQuestions(ticket, sel).map((q) => (
                  <QuestionField key={q.id} q={q} sel={sel} set={setSel} />
                ))}
              </div>
            </>
          )}
        </div>
        <aside className="h-fit rounded-lg bg-bg-secondary p-4 md:sticky md:top-4">
          {done ? (
            <ContinueSimulation ticket={ticket} sel={sel} onBack={() => setDone(false)} />
          ) : (
            <>
              <h2 className="mb-3 font-semibold">Your order</h2>
              {!tier && <p className="text-sm text-label-secondary">No ticket chosen yet.</p>}
              {tier && (
                <p className="flex justify-between text-sm">
                  <span>{tier.name}</span>
                  <span>{euro(tier.price)}</span>
                </p>
              )}
              {chosenAddons.map((a) => (
                <p key={a.id} className="flex justify-between text-sm">
                  <span>{a.name}</span>
                  <span>{euro(a.price)}</span>
                </p>
              ))}
              <p className="mt-3 flex justify-between border-t border-border-primary pt-3 text-lg font-bold">
                <span>Total</span>
                <span>{euro(total(ticket, sel))}</span>
              </p>
              {missing.length > 0 && tier && (
                <p className="mt-2 text-xs text-cta-text">Still needed: {missing.map((q) => q.label).join(', ')}</p>
              )}
              <button
                disabled={!tier || missing.length > 0}
                onClick={() => setDone(true)}
                className="mt-4 w-full rounded bg-brand py-2 font-semibold text-white disabled:opacity-40"
              >
                Continue to login
              </button>
            </>
          )}
        </aside>
      </div>
      {!compact && <StatePanel value={sel} />}
    </div>
  );
};

export const BUYER_VARIANTS = [
  { key: 'A', name: 'One scrolling dialog', C: BuyerA },
  { key: 'B', name: 'Steps', C: BuyerB },
  { key: 'C', name: 'Shop page with order summary', C: BuyerC },
];
