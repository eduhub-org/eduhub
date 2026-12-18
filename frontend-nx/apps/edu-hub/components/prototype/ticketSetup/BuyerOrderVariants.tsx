// PROTOTYPE — throwaway. Buyer variant C extended to several Tickets in one
// Order (ADR 0010, decided 2026-12-18). D: one block per person. E: pick how
// many of each ticket first, then name the people. State is in memory only.
import { FC, useState } from 'react';
import { COURSE, Option, Selection, Ticket, emptySelection, euro, isSoldOut, left, total, visibleAddons, visibleQuestions } from './stub';
import { Availability, BUYER_VARIANTS, InfoTip, QuestionField, StatePanel, missingRequired, tidy, toggleAddon } from './BuyerVariants';

const MAX_PER_ORDER = 10;

type Person = Selection & { key: number; name: string; email: string };
type Order = { buyerAttends: boolean; people: Person[] };

let personKey = 0;
const newPerson = (tierId: string | null = null): Person => ({
  ...emptySelection(),
  tierId,
  key: ++personKey,
  name: '',
  email: '',
});

const isBuyer = (order: Order, i: number) => order.buyerAttends && i === 0;
const personLabel = (order: Order, i: number) =>
  isBuyer(order, i) ? 'You' : order.people[i].name.trim() || `Person ${i + 1}`;

/** How often an option is chosen in this order, leaving out one person. */
const usedInOrder = (order: Order, id: string, except: number) =>
  order.people.filter((p, i) => i !== except && (p.tierId === id || p.addonIds.includes(id))).length;

/** Places left for this person, after what the rest of the order already takes. */
const leftFor = (order: Order, o: Option, i: number) => {
  const l = left(o);
  return l === null ? null : l - usedInOrder(order, o.id, i);
};

const orderTotal = (t: Ticket, order: Order) => order.people.reduce((s, p) => s + total(t, p), 0);

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

/** Everything still missing before the buyer can continue, per person. */
const orderMissing = (t: Ticket, order: Order) =>
  order.people.flatMap((p, i) => {
    const who = personLabel(order, i);
    const out: string[] = [];
    if (!p.tierId) out.push(`${who}: ticket`);
    if (!isBuyer(order, i)) {
      if (!p.name.trim()) out.push(`${who}: name`);
      if (!emailOk(p.email)) out.push(`${who}: email`);
    }
    missingRequired(t, p).forEach((q) => out.push(`${who}: ${q.label}`));
    return out;
  });

const OptionRow: FC<{
  o: Option;
  chosen: boolean;
  onClick: () => void;
  kind: 'tier' | 'addon';
  placesLeft: number | null;
}> = ({ o, chosen, onClick, kind, placesLeft }) => {
  const out = isSoldOut(o) || (!chosen && placesLeft !== null && placesLeft <= 0);
  return (
    <div
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border-primary py-3 ${out ? 'opacity-50' : ''}`}
    >
      <div className="basis-full sm:basis-0 sm:flex-1">
        <p className="font-medium">
          {o.name || '(unnamed)'}
          <InfoTip text={o.description} />{' '}
          {!isSoldOut(o) && out ? (
            <span className="rounded bg-fill-disabled px-2 py-0.5 text-xs text-label-secondary">None left</span>
          ) : (
            <Availability o={o} />
          )}
        </p>
      </div>
      <p className="ml-auto whitespace-nowrap text-right sm:ml-0 sm:w-20">
        {kind === 'addon' ? '+ ' : ''}
        {o.price === 0 ? 'Free' : euro(o.price)}
      </p>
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

const input = 'w-full rounded border border-border-primary bg-transparent px-3 py-2 text-base';

const NameFields: FC<{ p: Person; set: (p: Person) => void }> = ({ p, set }) => (
  <div className="grid gap-3 sm:grid-cols-2">
    <label className="block text-sm font-medium">
      Name
      <input className={`${input} mt-1`} value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
    </label>
    <label className="block text-sm font-medium">
      Email
      <input
        type="email"
        className={`${input} mt-1`}
        value={p.email}
        onChange={(e) => set({ ...p, email: e.target.value })}
      />
    </label>
  </div>
);

const Extras: FC<{ t: Ticket; order: Order; i: number; set: (p: Person) => void }> = ({ t, order, i, set }) => {
  const p = order.people[i];
  const addons = visibleAddons(t, p);
  if (!addons.length) return null;
  return (
    <>
      <h3 className="mt-4 font-semibold">Extras</h3>
      {addons.map((a) => (
        <OptionRow
          key={a.id}
          o={a}
          kind="addon"
          chosen={p.addonIds.includes(a.id)}
          placesLeft={leftFor(order, a, i)}
          onClick={() => set(toggleAddon(t, p, a.id) as Person)}
        />
      ))}
    </>
  );
};

const Questions: FC<{ t: Ticket; p: Person; you: boolean; set: (p: Person) => void }> = ({ t, p, you, set }) => {
  const qs = visibleQuestions(t, p);
  if (!qs.length) return null;
  return (
    <>
      <h3 className="mb-3 mt-4 font-semibold">{you ? 'About you' : `About ${p.name.trim() || 'this person'}`}</h3>
      <div className="space-y-4">
        {qs.map((q) => (
          <QuestionField key={q.id} q={q} sel={p} set={(s) => set(s as Person)} />
        ))}
      </div>
    </>
  );
};

const OrderSummary: FC<{
  t: Ticket;
  order: Order;
  cta: string;
  onCta: () => void;
  ctaDisabled: boolean;
  missing: string[];
}> = ({ t, order, cta, onCta, ctaDisabled, missing }) => (
  <aside className="h-fit rounded-lg bg-bg-secondary p-4 md:sticky md:top-4">
    <h2 className="mb-3 font-semibold">Your order</h2>
    {order.people.every((p) => !p.tierId) && <p className="text-sm text-label-secondary">No ticket chosen yet.</p>}
    {order.people.map((p, i) => {
      const tier = t.tiers.find((x) => x.id === p.tierId);
      if (!tier) return null;
      return (
        <div key={p.key} className="mb-2 text-sm">
          <p className="font-medium">{personLabel(order, i)}</p>
          <p className="flex justify-between">
            <span>{tier.name}</span>
            <span>{euro(tier.price)}</span>
          </p>
          {visibleAddons(t, p)
            .filter((a) => p.addonIds.includes(a.id))
            .map((a) => (
              <p key={a.id} className="flex justify-between">
                <span>{a.name}</span>
                <span>{euro(a.price)}</span>
              </p>
            ))}
        </div>
      );
    })}
    <p className="mt-3 flex justify-between border-t border-border-primary pt-3 text-lg font-bold">
      <span>Total</span>
      <span>{euro(orderTotal(t, order))}</span>
    </p>
    {missing.length > 0 && order.people.some((p) => p.tierId) && (
      <p className="mt-2 text-xs text-cta-text">
        Still needed: {missing.slice(0, 3).join(', ')}
        {missing.length > 3 ? ` and ${missing.length - 3} more` : ''}
      </p>
    )}
    <button
      disabled={ctaDisabled}
      onClick={onCta}
      className="mt-4 w-full rounded bg-brand py-2 font-semibold text-white disabled:opacity-40"
    >
      {cta}
    </button>
  </aside>
);

const OrderSimulation: FC<{ t: Ticket; order: Order; onBack: () => void }> = ({ t, order, onBack }) => {
  const others = order.people.filter((_, i) => !isBuyer(order, i));
  return (
    <aside className="h-fit space-y-3 rounded-lg bg-bg-secondary p-4 text-sm md:sticky md:top-4">
      <p className="text-base font-semibold">Simulated next steps</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Log in or create an account (Keycloak). The order is kept across the redirect.</li>
        <li>Accept the terms, then pay {euro(orderTotal(t, order))} with Stripe.</li>
        {others.length > 0 && (
          <li>
            {others.map((p) => p.name).join(', ')} {others.length === 1 ? 'gets' : 'get'} an email: &quot;You have been
            registered for {COURSE.title}&quot;.
          </li>
        )}
      </ol>
      <button className="underline" onClick={onBack}>
        ← Back to the order
      </button>
    </aside>
  );
};

const AttendCheckbox: FC<{ order: Order; setOrder: (o: Order) => void }> = ({ order, setOrder }) => (
  <label className="mb-4 flex items-center gap-2 text-sm">
    <input
      type="checkbox"
      checked={order.buyerAttends}
      onChange={(e) => setOrder({ ...order, buyerAttends: e.target.checked })}
    />
    I&apos;m taking part myself
  </label>
);

const useOrder = (start: Person[]) => {
  const [order, setOrder] = useState<Order>({ buyerAttends: true, people: start });
  const setPerson = (i: number) => (p: Person) =>
    setOrder((o) => ({ ...o, people: o.people.map((x, j) => (j === i ? p : x)) }));
  return { order, setOrder, setPerson };
};

// ---------- D: one block per person ----------

export const BuyerD: FC<{ ticket: Ticket }> = ({ ticket: t }) => {
  const { order, setOrder, setPerson } = useOrder([newPerson()]);
  const [done, setDone] = useState(false);
  const missing = orderMissing(t, order);
  const tiers = t.tiers.filter((x) => !x.hidden);

  return (
    <div className="mx-auto max-w-5xl p-6 text-label-primary">
      <h1 className="mb-6 text-2xl font-bold">{COURSE.title}</h1>
      <div className="grid gap-8 md:grid-cols-[1fr_18rem]">
        <div>
          <AttendCheckbox order={order} setOrder={setOrder} />
          {order.people.map((p, i) => (
            <section key={p.key} className="mb-6 rounded-lg border border-border-primary p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-lg font-semibold">{personLabel(order, i)}</h2>
                {order.people.length > 1 && (
                  <button
                    className="text-sm text-label-secondary underline"
                    onClick={() => setOrder({ ...order, people: order.people.filter((_, j) => j !== i) })}
                  >
                    Remove
                  </button>
                )}
              </div>
              {!isBuyer(order, i) && <NameFields p={p} set={setPerson(i)} />}
              <h3 className="mt-4 font-semibold">Ticket</h3>
              {tiers.map((x) => (
                <OptionRow
                  key={x.id}
                  o={x}
                  kind="tier"
                  chosen={p.tierId === x.id}
                  placesLeft={leftFor(order, x, i)}
                  onClick={() => setPerson(i)(tidy(t, { ...p, tierId: x.id }) as Person)}
                />
              ))}
              <Extras t={t} order={order} i={i} set={setPerson(i)} />
              <Questions t={t} p={p} you={isBuyer(order, i)} set={setPerson(i)} />
            </section>
          ))}
          {order.people.length < MAX_PER_ORDER && (
            <button
              className="w-full rounded-lg border border-dashed border-border-primary py-3 text-sm"
              onClick={() => setOrder({ ...order, people: [...order.people, newPerson()] })}
            >
              + Add a person
            </button>
          )}
        </div>
        {done ? (
          <OrderSimulation t={t} order={order} onBack={() => setDone(false)} />
        ) : (
          <OrderSummary
            t={t}
            order={order}
            cta="Continue to login"
            onCta={() => setDone(true)}
            ctaDisabled={missing.length > 0}
            missing={missing}
          />
        )}
      </div>
      <StatePanel value={order} />
    </div>
  );
};

// ---------- E: how many first, then who ----------

export const BuyerE: FC<{ ticket: Ticket }> = ({ ticket: t }) => {
  const { order, setOrder, setPerson } = useOrder([]);
  const [step, setStep] = useState<'count' | 'people' | 'done'>('count');
  const tiers = t.tiers.filter((x) => !x.hidden);
  const count = (id: string) => order.people.filter((p) => p.tierId === id).length;

  const change = (id: string, d: number) => {
    if (d > 0) {
      setOrder({ ...order, people: [...order.people, newPerson(id)] });
    } else {
      const last = order.people.map((p) => p.tierId).lastIndexOf(id);
      if (last >= 0) setOrder({ ...order, people: order.people.filter((_, j) => j !== last) });
    }
  };

  // Keep tickets grouped by tier, in the order the tiers are listed.
  const people = [...order.people].sort(
    (a, b) => tiers.findIndex((x) => x.id === a.tierId) - tiers.findIndex((x) => x.id === b.tierId)
  );
  const sorted: Order = { ...order, people };
  const missing = orderMissing(t, sorted);
  const indexOf = (p: Person) => order.people.indexOf(p);

  return (
    <div className="mx-auto max-w-5xl p-6 text-label-primary">
      <h1 className="mb-6 text-2xl font-bold">{COURSE.title}</h1>
      <div className="grid gap-8 md:grid-cols-[1fr_18rem]">
        <div>
          {step === 'count' ? (
            <>
              <h2 className="text-lg font-semibold">Tickets</h2>
              {tiers.map((x) => {
                const l = left(x);
                const atMax = order.people.length >= MAX_PER_ORDER || (l !== null && count(x.id) >= l);
                return (
                  <div
                    key={x.id}
                    className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border-primary py-3 ${
                      isSoldOut(x) ? 'opacity-50' : ''
                    }`}
                  >
                    <p className="basis-full font-medium sm:basis-0 sm:flex-1">
                      {x.name}
                      <InfoTip text={x.description} /> <Availability o={x} />
                    </p>
                    <p className="ml-auto whitespace-nowrap sm:ml-0 sm:w-20 sm:text-right">
                      {x.price === 0 ? 'Free' : euro(x.price)}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        aria-label={`One ${x.name} ticket less`}
                        disabled={count(x.id) === 0}
                        onClick={() => change(x.id, -1)}
                        className="h-9 w-9 rounded border border-brand text-brand disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="w-8 text-center tabular-nums">{count(x.id)}</span>
                      <button
                        aria-label={`One ${x.name} ticket more`}
                        disabled={atMax || isSoldOut(x)}
                        onClick={() => change(x.id, 1)}
                        className="h-9 w-9 rounded border border-brand text-brand disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="mt-4">
                <AttendCheckbox order={order} setOrder={setOrder} />
              </div>
            </>
          ) : (
            <>
              <button className="mb-4 text-sm underline" onClick={() => setStep('count')}>
                ← Change tickets
              </button>
              {people.map((p, i) => {
                const tier = t.tiers.find((x) => x.id === p.tierId);
                return (
                  <section key={p.key} className="mb-6 rounded-lg border border-border-primary p-4">
                    <h2 className="mb-2 text-lg font-semibold">
                      {personLabel(sorted, i)} <span className="font-normal text-label-secondary">· {tier?.name}</span>
                    </h2>
                    {!isBuyer(sorted, i) && <NameFields p={p} set={setPerson(indexOf(p))} />}
                    <Extras t={t} order={order} i={indexOf(p)} set={setPerson(indexOf(p))} />
                    <Questions t={t} p={p} you={isBuyer(sorted, i)} set={setPerson(indexOf(p))} />
                  </section>
                );
              })}
            </>
          )}
        </div>
        {step === 'done' ? (
          <OrderSimulation t={t} order={sorted} onBack={() => setStep('people')} />
        ) : step === 'count' ? (
          <OrderSummary
            t={t}
            order={sorted}
            cta={order.people.length > 1 || !order.buyerAttends ? 'Next: who is coming' : 'Next: about you'}
            onCta={() => setStep('people')}
            ctaDisabled={order.people.length === 0}
            missing={[]}
          />
        ) : (
          <OrderSummary
            t={t}
            order={sorted}
            cta="Continue to login"
            onCta={() => setStep('done')}
            ctaDisabled={missing.length > 0}
            missing={missing}
          />
        )}
      </div>
      <StatePanel value={sorted} />
    </div>
  );
};

/** All buyer variants for the buying page; the organizer's preview keeps A–C. */
export const ALL_BUYER_VARIANTS = [
  ...BUYER_VARIANTS,
  { key: 'D', name: 'Several tickets: one block per person', C: BuyerD },
  { key: 'E', name: 'Several tickets: how many, then who', C: BuyerE },
];
