// PROTOTYPE — throwaway. Three structurally different Ticket tabs for the
// organizer (ADR 0010): A editor next to a live preview, B step by step,
// C edit directly in the buyer's view. State is in memory only.
import { FC, ReactNode, useState } from 'react';
import {
  COURSE,
  Option,
  Question,
  QUESTION_TYPE_LABEL,
  QuestionType,
  Ticket,
  VAT_LABEL,
  Vat,
  checks,
  emptyOption,
  emptyQuestion,
  euro,
  fromPrice,
  isPaid,
  left,
  nameOf,
  problems,
} from './stub';
import { BUYER_VARIANTS, StatePanel } from './BuyerVariants';

export type OrganizerProps = { ticket: Ticket; setTicket: (t: Ticket) => void };

// ---------- shared field editors ----------

const input = 'rounded border border-border-primary bg-transparent px-2 py-1 text-sm';

const PriceInput: FC<{ value: number; onChange: (n: number) => void }> = ({ value, onChange }) => (
  <span className="inline-flex items-center rounded border border-border-primary">
    <input
      inputMode="decimal"
      className="w-20 bg-transparent px-2 py-1 text-right text-sm"
      defaultValue={value.toString().replace('.', ',')}
      onBlur={(e) => onChange(Math.round(parseFloat(e.target.value.replace(',', '.') || '0') * 100) / 100)}
    />
    <span className="pr-2 text-sm text-label-secondary">€</span>
  </span>
);

const Sales: FC<{ o: Option }> = ({ o }) => {
  if (!o.sold && !o.inCheckout) return null;
  const l = left(o);
  return (
    <span className="text-xs text-label-secondary">
      {o.sold} sold{o.inCheckout ? ` · ${o.inCheckout} in checkout` : ''}
      {l !== null ? ` · ${l === 0 ? 'sold out' : `${l} left`}` : ''}
    </span>
  );
};

const OnlyWith: FC<{
  ticket: Ticket;
  selfId: string;
  value: string[];
  onChange: (v: string[]) => void;
  noun: string;
}> = ({ ticket, selfId, value, onChange, noun }) => {
  const choices = [...ticket.tiers, ...ticket.addons].filter((o) => o.id !== selfId);
  return (
    <div>
      <p className="text-xs text-label-secondary">Show this {noun} only to buyers who chose …</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {choices.map((o) => {
          const on = value.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
              className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-border-primary'}`}
            >
              {o.name || '(unnamed)'}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-label-secondary">{value.length === 0 ? 'Nothing chosen: shown to everyone.' : 'Any one of these is enough.'}</p>
    </div>
  );
};

const MoreOptions: FC<{ ticket: Ticket; o: Option; set: (o: Option) => void; kind: 'tier' | 'addon' }> = ({
  ticket,
  o,
  set,
  kind,
}) => (
  <div className="mt-2 space-y-3 rounded bg-bg-secondary p-3">
    <label className="block text-xs">
      Info for buyers (shown behind an (i))
      <input className={`${input} mt-1 w-full`} value={o.description} onChange={(e) => set({ ...o, description: e.target.value })} />
    </label>
    <label className="block text-xs">
      VAT
      <select className={`${input} ml-2 bg-bg-secondary`} value={o.vat} onChange={(e) => set({ ...o, vat: e.target.value as Vat })}>
        {(Object.keys(VAT_LABEL) as Vat[]).map((v) => (
          <option key={v} value={v}>
            {VAT_LABEL[v]}
          </option>
        ))}
      </select>
    </label>
    {kind === 'addon' && (
      <OnlyWith ticket={ticket} selfId={o.id} value={o.onlyWith} onChange={(v) => set({ ...o, onlyWith: v })} noun="extra" />
    )}
    <label className="flex items-center gap-2 text-xs">
      <input type="checkbox" checked={o.hidden} onChange={(e) => set({ ...o, hidden: e.target.checked })} />
      Hidden: new buyers can no longer choose it
    </label>
  </div>
);

const OptionRow: FC<{
  ticket: Ticket;
  o: Option;
  set: (o: Option) => void;
  remove: () => void;
  kind: 'tier' | 'addon';
  layout?: 'row' | 'stack';
}> = ({ ticket, o, set, remove, kind, layout = 'row' }) => {
  const [more, setMore] = useState(false);
  const paid = isPaid(ticket);
  return (
    <div className={`rounded border border-border-primary p-3 ${o.hidden ? 'opacity-60' : ''}`}>
      <div className={`flex gap-3 ${layout === 'row' ? 'flex-wrap items-center' : 'flex-col'}`}>
        <input
          className={`${input} min-w-[12rem] flex-1`}
          placeholder={kind === 'tier' ? 'e.g. Student' : 'e.g. Closing dinner'}
          value={o.name}
          onChange={(e) => set({ ...o, name: e.target.value })}
        />
        <PriceInput value={o.price} onChange={(price) => set({ ...o, price, freeConfirmed: false })} />
        <label className="flex items-center gap-1 text-xs text-label-secondary">
          Limit
          <input
            className={`${input} w-16`}
            placeholder="none"
            value={o.capacity ?? ''}
            onChange={(e) => set({ ...o, capacity: e.target.value ? parseInt(e.target.value, 10) || 0 : null })}
          />
        </label>
        <button className="text-xs underline" onClick={() => setMore(!more)}>
          {more ? 'Fewer options' : 'More options'}
        </button>
        {o.sold > 0 ? (
          <span className="text-xs text-label-secondary" title="Sold options can be hidden, not deleted">
            🔒
          </span>
        ) : (
          <button className="text-xs text-error" onClick={remove} aria-label="Delete">
            Delete
          </button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-3">
        <Sales o={o} />
        {o.hidden && <span className="text-xs text-cta-text">Hidden</span>}
        {o.onlyWith.length > 0 && (
          <span className="text-xs text-label-secondary">Only with: {o.onlyWith.map((id) => nameOf(ticket, id)).join(' or ')}</span>
        )}
        {o.vat !== 'org' && <span className="text-xs text-label-secondary">VAT {VAT_LABEL[o.vat]}</span>}
      </div>
      {kind === 'tier' && paid && o.price === 0 && (
        <label className="mt-2 flex items-center gap-2 text-xs text-cta-text">
          <input type="checkbox" checked={!!o.freeConfirmed} onChange={(e) => set({ ...o, freeConfirmed: e.target.checked })} />
          This ticket type is free on purpose
        </label>
      )}
      {more && <MoreOptions ticket={ticket} o={o} set={set} kind={kind} />}
    </div>
  );
};

const QuestionRow: FC<{ ticket: Ticket; q: Question; set: (q: Question) => void; remove: () => void }> = ({
  ticket,
  q,
  set,
  remove,
}) => {
  const [more, setMore] = useState(false);
  const choice = q.type === 'single' || q.type === 'multi';
  return (
    <div className="rounded border border-border-primary p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${input} min-w-[12rem] flex-1`}
          placeholder="e.g. T-shirt size"
          value={q.label}
          onChange={(e) => set({ ...q, label: e.target.value })}
        />
        <select className={`${input} bg-bg-secondary`} value={q.type} onChange={(e) => set({ ...q, type: e.target.value as QuestionType })}>
          {(Object.keys(QUESTION_TYPE_LABEL) as QuestionType[]).map((t) => (
            <option key={t} value={t}>
              {QUESTION_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={q.required} onChange={(e) => set({ ...q, required: e.target.checked })} />
          Required
        </label>
        <button className="text-xs underline" onClick={() => setMore(!more)}>
          {more ? 'Fewer options' : 'More options'}
        </button>
        <button className="text-xs text-error" onClick={remove}>
          Delete
        </button>
      </div>
      {choice && (
        <input
          className={`${input} mt-2 w-full`}
          placeholder="Answers, separated by commas: S, M, L, XL"
          defaultValue={q.options.join(', ')}
          onBlur={(e) => set({ ...q, options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
        />
      )}
      {q.onlyWith.length > 0 && (
        <p className="mt-1 text-xs text-label-secondary">Only with: {q.onlyWith.map((id) => nameOf(ticket, id)).join(' or ')}</p>
      )}
      {more && (
        <div className="mt-2 rounded bg-bg-secondary p-3">
          <OnlyWith ticket={ticket} selfId={q.id} value={q.onlyWith} onChange={(v) => set({ ...q, onlyWith: v })} noun="question" />
        </div>
      )}
    </div>
  );
};

// helpers to update the ticket immutably
const ops = (ticket: Ticket, setTicket: (t: Ticket) => void) => ({
  setTier: (o: Option) => setTicket({ ...ticket, tiers: ticket.tiers.map((x) => (x.id === o.id ? o : x)) }),
  setAddon: (o: Option) => setTicket({ ...ticket, addons: ticket.addons.map((x) => (x.id === o.id ? o : x)) }),
  setQuestion: (q: Question) => setTicket({ ...ticket, questions: ticket.questions.map((x) => (x.id === q.id ? q : x)) }),
  removeTier: (id: string) => setTicket({ ...ticket, tiers: ticket.tiers.filter((x) => x.id !== id) }),
  removeAddon: (id: string) => setTicket({ ...ticket, addons: ticket.addons.filter((x) => x.id !== id) }),
  removeQuestion: (id: string) => setTicket({ ...ticket, questions: ticket.questions.filter((x) => x.id !== id) }),
  addTier: () => setTicket({ ...ticket, tiers: [...ticket.tiers, emptyOption('t')] }),
  addAddon: () => setTicket({ ...ticket, addons: [...ticket.addons, emptyOption('a')] }),
  addQuestion: () => setTicket({ ...ticket, questions: [...ticket.questions, emptyQuestion()] }),
});

const Checklist: FC<{ ticket: Ticket; compact?: boolean }> = ({ ticket, compact }) => {
  const all = checks(ticket);
  const bad = all.filter((c) => !c.ok);
  return (
    <div className={`rounded border p-3 text-sm ${bad.length ? 'border-warning' : 'border-brand'}`}>
      {bad.length === 0 ? (
        <p className="text-brand">✓ Ready to publish</p>
      ) : (
        <>
          <p className="font-semibold text-cta-text">
            {bad.length} thing{bad.length > 1 ? 's' : ''} to fix before publishing
          </p>
          {!compact && (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {bad.map((c) => (
                <li key={c.text}>{c.text}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};

const PublishButton: FC<{ ticket: Ticket }> = ({ ticket }) => {
  const [published, setPublished] = useState(COURSE.published);
  const bad = problems(ticket).length;
  return (
    <button
      disabled={bad > 0 && !published}
      onClick={() => setPublished(!published)}
      className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-40"
      title={bad ? 'Fix the listed problems first' : ''}
    >
      {published ? 'Published ✓ (click to unpublish)' : 'Publish course'}
    </button>
  );
};

const PreviewPicker: FC<{ ticket: Ticket }> = ({ ticket }) => {
  const [k, setK] = useState('A');
  const V = BUYER_VARIANTS.find((v) => v.key === k)!.C;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-label-secondary">What buyers see</p>
        <select className={`${input} bg-bg-secondary text-xs`} value={k} onChange={(e) => setK(e.target.value)}>
          {BUYER_VARIANTS.map((v) => (
            <option key={v.key} value={v.key}>
              Buyer {v.key}: {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="pointer-events-auto rounded-lg border border-dashed border-border-primary p-2">
        <V ticket={ticket} compact />
      </div>
    </div>
  );
};

const Section: FC<{ title: string; hint: string; children: ReactNode; action?: ReactNode }> = ({ title, hint, children, action }) => (
  <section className="space-y-2">
    <div className="flex items-end justify-between">
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="text-xs text-label-secondary">{hint}</p>
      </div>
      {action}
    </div>
    {children}
  </section>
);

const AddButton: FC<{ onClick: () => void; children: ReactNode }> = ({ onClick, children }) => (
  <button onClick={onClick} className="w-full rounded border border-dashed border-border-primary py-2 text-sm hover:border-brand">
    + {children}
  </button>
);

const TiersEditor: FC<OrganizerProps> = ({ ticket, setTicket }) => {
  const o = ops(ticket, setTicket);
  return (
    <>
      {ticket.tiers.map((t) => (
        <OptionRow key={t.id} ticket={ticket} o={t} set={o.setTier} remove={() => o.removeTier(t.id)} kind="tier" />
      ))}
      <AddButton onClick={o.addTier}>Add ticket type</AddButton>
    </>
  );
};
const AddonsEditor: FC<OrganizerProps> = ({ ticket, setTicket }) => {
  const o = ops(ticket, setTicket);
  return (
    <>
      {ticket.addons.map((a) => (
        <OptionRow key={a.id} ticket={ticket} o={a} set={o.setAddon} remove={() => o.removeAddon(a.id)} kind="addon" />
      ))}
      <AddButton onClick={o.addAddon}>Add extra</AddButton>
    </>
  );
};
const QuestionsEditor: FC<OrganizerProps> = ({ ticket, setTicket }) => {
  const o = ops(ticket, setTicket);
  return (
    <>
      {ticket.questions.map((q) => (
        <QuestionRow key={q.id} ticket={ticket} q={q} set={o.setQuestion} remove={() => o.removeQuestion(q.id)} />
      ))}
      <AddButton onClick={o.addQuestion}>Add question</AddButton>
    </>
  );
};

const HINT = {
  tiers: 'Buyers pick exactly one. Its price is what they pay for taking part.',
  addons: 'Optional extras bought on top of the ticket, e.g. a dinner or a printed certificate.',
  questions: 'Information you need from buyers. Answers never change the price.',
};

// ---------- A: editor next to a live preview ----------

export const OrganizerA: FC<OrganizerProps> = (p) => (
  <div className="grid gap-8 lg:grid-cols-[1fr_28rem]">
    <div className="space-y-8">
      <Section title="Ticket types" hint={HINT.tiers}>
        <TiersEditor {...p} />
      </Section>
      <Section title="Extras" hint={HINT.addons}>
        <AddonsEditor {...p} />
      </Section>
      <Section title="Questions" hint={HINT.questions}>
        <QuestionsEditor {...p} />
      </Section>
    </div>
    <aside className="space-y-4 lg:sticky lg:top-4 lg:h-fit">
      <Checklist ticket={p.ticket} />
      <PublishButton ticket={p.ticket} />
      <PreviewPicker ticket={p.ticket} />
    </aside>
  </div>
);

// ---------- B: step by step ----------

const STEPS = [
  { key: 'tiers', title: 'Ticket types', q: 'Which tickets can people buy?', ex: 'One ticket type is enough. Add more if prices differ, e.g. Student / Regular / Supporter.' },
  { key: 'addons', title: 'Extras', q: 'Can people add anything on top?', ex: 'Skip this step if there are no extras.' },
  { key: 'questions', title: 'Questions', q: 'What do you need to know from buyers?', ex: 'Skip this step if you need nothing beyond name and email.' },
  { key: 'check', title: 'Check and publish', q: 'Does this look right to a buyer?', ex: 'Try buying a ticket in the preview.' },
] as const;

export const OrganizerB: FC<OrganizerProps> = (p) => {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  const bad = problems(p.ticket);
  const badHere = (k: string) => bad.filter((c) => c.where === k).length;
  return (
    <div className="mx-auto max-w-3xl">
      <ol className="mb-6 grid grid-cols-4 gap-2 text-sm">
        {STEPS.map((st, n) => (
          <li key={st.key}>
            <button
              onClick={() => setI(n)}
              className={`w-full rounded px-2 py-2 text-left ${n === i ? 'bg-brand text-white' : 'bg-bg-secondary'}`}
            >
              <span className="block text-xs opacity-70">Step {n + 1}</span>
              {st.title}
              {st.key !== 'check' && badHere(st.key) > 0 && <span className="ml-1 text-cta-text">●</span>}
            </button>
          </li>
        ))}
      </ol>
      <h3 className="text-xl font-semibold">{s.q}</h3>
      <p className="mb-4 text-sm text-label-secondary">{s.ex}</p>
      <div className="space-y-2">
        {s.key === 'tiers' && <TiersEditor {...p} />}
        {s.key === 'addons' && <AddonsEditor {...p} />}
        {s.key === 'questions' && <QuestionsEditor {...p} />}
        {s.key === 'check' && (
          <div className="space-y-4">
            <Checklist ticket={p.ticket} />
            <p className="text-sm">
              On the course page: <strong>{p.ticket.tiers.filter((t) => !t.hidden).length <= 3
                ? p.ticket.tiers.filter((t) => !t.hidden).map((t) => `${t.name} ${euro(t.price)}`).join(' · ')
                : `from ${euro(fromPrice(p.ticket))}`}</strong>
            </p>
            <PreviewPicker ticket={p.ticket} />
            <PublishButton ticket={p.ticket} />
          </div>
        )}
      </div>
      {s.key !== 'check' && (
        <div className="mt-6 flex justify-between">
          <button className="text-sm underline disabled:invisible" disabled={i === 0} onClick={() => setI(i - 1)}>
            Back
          </button>
          <button className="rounded bg-brand px-4 py-2 font-semibold text-white" onClick={() => setI(i + 1)}>
            Next: {STEPS[i + 1].title}
          </button>
        </div>
      )}
    </div>
  );
};

// ---------- C: edit directly in the buyer's view ----------

type Editing = { kind: 'tier' | 'addon' | 'question'; id: string } | null;

export const OrganizerC: FC<OrganizerProps> = (p) => {
  const { ticket } = p;
  const [editing, setEditing] = useState<Editing>(null);
  const o = ops(ticket, p.setTicket);
  const bad = problems(ticket);

  const card = (kind: 'tier' | 'addon', x: Option) => (
    <button
      key={x.id}
      onClick={() => setEditing({ kind, id: x.id })}
      className={`group relative w-full rounded border p-3 text-left hover:border-brand ${
        editing?.id === x.id ? 'border-brand ring-2 ring-brand' : 'border-border-primary'
      } ${x.hidden ? 'opacity-50' : ''}`}
    >
      <span className="absolute right-2 top-2 text-xs text-label-secondary group-hover:text-brand">✎ Edit</span>
      <span className="font-medium">{x.name || <em className="text-cta-text">Name missing</em>}</span>
      <span className="ml-2">{kind === 'addon' ? '+ ' : ''}{x.price === 0 ? 'Free' : euro(x.price)}</span>
      {x.description && <span className="block text-xs text-label-secondary">{x.description}</span>}
      <span className="mt-1 flex flex-wrap gap-3">
        <Sales o={x} />
        {x.onlyWith.length > 0 && <span className="text-xs text-label-secondary">Only with {x.onlyWith.map((id) => nameOf(ticket, id)).join(' or ')}</span>}
      </span>
    </button>
  );

  const edited =
    editing?.kind === 'tier'
      ? ticket.tiers.find((x) => x.id === editing.id)
      : editing?.kind === 'addon'
      ? ticket.addons.find((x) => x.id === editing.id)
      : undefined;
  const editedQ = editing?.kind === 'question' ? ticket.questions.find((q) => q.id === editing.id) : undefined;

  return (
    <div className="relative">
      <div className={`mb-4 flex items-center justify-between rounded p-3 text-sm ${bad.length ? 'bg-bg-secondary border border-warning' : 'bg-bg-secondary border border-brand'}`}>
        <span>{bad.length ? `Before publishing: ${bad.map((b) => b.text).join(' · ')}` : '✓ Ready to publish'}</span>
        <PublishButton ticket={ticket} />
      </div>
      <p className="mb-4 text-sm text-label-secondary">This is what buyers see. Click anything to change it.</p>
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6 rounded-lg border border-border-primary bg-bg-modal p-5">
          <h2 className="text-lg font-bold">{COURSE.title}</h2>
          <div className="space-y-2">
            <h3 className="font-semibold">Choose your ticket</h3>
            {ticket.tiers.map((t) => card('tier', t))}
            <AddButton onClick={() => { o.addTier(); }}>Add ticket type</AddButton>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold">Extras</h3>
            {ticket.addons.map((a) => card('addon', a))}
            <AddButton onClick={o.addAddon}>Add extra</AddButton>
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold">A few questions</h3>
            {ticket.questions.map((q) => (
              <button
                key={q.id}
                onClick={() => setEditing({ kind: 'question', id: q.id })}
                className={`w-full rounded border p-3 text-left hover:border-brand ${
                  editing?.id === q.id ? 'border-brand ring-2 ring-brand' : 'border-border-primary'
                }`}
              >
                <span className="font-medium">{q.label || <em className="text-cta-text">Text missing</em>}</span>
                {q.required && <span className="text-brand"> *</span>}
                <span className="block text-xs text-label-secondary">
                  {QUESTION_TYPE_LABEL[q.type]}
                  {q.options.length ? `: ${q.options.join(', ')}` : ''}
                  {q.onlyWith.length ? ` · only with ${q.onlyWith.map((id) => nameOf(ticket, id)).join(' or ')}` : ''}
                </span>
              </button>
            ))}
            <AddButton onClick={o.addQuestion}>Add question</AddButton>
          </div>
        </div>
        <aside className="lg:sticky lg:top-4 lg:h-fit">
          {!editing && (
            <div className="rounded border border-dashed border-border-primary p-4 text-sm text-label-secondary">
              Click a ticket type, extra or question to edit it here.
            </div>
          )}
          {edited && (
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-wide text-label-secondary">{editing?.kind === 'tier' ? 'Ticket type' : 'Extra'}</p>
              <OptionRow
                ticket={ticket}
                o={edited}
                set={editing?.kind === 'tier' ? o.setTier : o.setAddon}
                remove={() => {
                  if (editing?.kind === 'tier') o.removeTier(edited.id);
                  else o.removeAddon(edited.id);
                  setEditing(null);
                }}
                kind={editing!.kind as 'tier' | 'addon'}
                layout="stack"
              />
              <button className="text-sm underline" onClick={() => setEditing(null)}>
                Done
              </button>
            </div>
          )}
          {editedQ && (
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-wide text-label-secondary">Question</p>
              <QuestionRow
                ticket={ticket}
                q={editedQ}
                set={o.setQuestion}
                remove={() => {
                  o.removeQuestion(editedQ.id);
                  setEditing(null);
                }}
              />
              <button className="text-sm underline" onClick={() => setEditing(null)}>
                Done
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export const ORGANIZER_VARIANTS = [
  { key: 'A', name: 'Editor next to a live preview', C: OrganizerA },
  { key: 'B', name: 'Step by step', C: OrganizerB },
  { key: 'C', name: 'Edit in the buyer view', C: OrganizerC },
];

export { StatePanel };
