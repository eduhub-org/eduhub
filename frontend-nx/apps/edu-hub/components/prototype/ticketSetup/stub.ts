// PROTOTYPE — throwaway. Branch prototype/ticket-setup, see ADR 0010.
// Question: what should the organizer's Ticket tab and the buyer's dialog
// look like? In-memory stub data only; nothing is saved or sent anywhere.

export type Vat = 'org' | '19' | '7' | '0';

export type Option = {
  id: string;
  name: string;
  description: string;
  price: number; // euros, gross
  capacity: number | null;
  sold: number;
  inCheckout: number;
  hidden: boolean;
  vat: Vat;
  freeConfirmed?: boolean;
  onlyWith: string[]; // ids of tiers/add-ons; empty = always shown
};

export type QuestionType = 'short' | 'long' | 'single' | 'multi' | 'checkbox';

export type Question = {
  id: string;
  label: string;
  type: QuestionType;
  options: string[];
  required: boolean;
  onlyWith: string[];
};

export type Ticket = {
  tiers: Option[];
  addons: Option[];
  questions: Question[];
};

export type Selection = {
  tierId: string | null;
  addonIds: string[];
  answers: Record<string, string | string[] | boolean>;
};

export const COURSE = {
  title: 'Data Science Summer School 2027',
  program: 'Events',
  organization: 'opencampus.sh',
  orgVatLabel: 'exempt (§4 Nr. 21 UStG)',
  published: false,
};

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  short: 'Short text',
  long: 'Long text',
  single: 'Pick one',
  multi: 'Pick several',
  checkbox: 'Yes/no checkbox',
};

export const VAT_LABEL: Record<Vat, string> = {
  org: `Like the organization (${COURSE.orgVatLabel})`,
  '19': '19 %',
  '7': '7 %',
  '0': 'Exempt',
};

let counter = 100;
export const newId = (prefix: string) => `${prefix}${++counter}`;

export const emptyOption = (prefix: 't' | 'a'): Option => ({
  id: newId(prefix),
  name: '',
  description: '',
  price: 0,
  capacity: null,
  sold: 0,
  inCheckout: 0,
  hidden: false,
  vat: 'org',
  onlyWith: [],
});

export const emptyQuestion = (): Question => ({
  id: newId('q'),
  label: '',
  type: 'short',
  options: [],
  required: false,
  onlyWith: [],
});

export const STUB_TICKET: Ticket = {
  tiers: [
    {
      id: 't1',
      name: 'Student',
      description: 'For students and trainees.',
      price: 49,
      capacity: null,
      sold: 8,
      inCheckout: 1,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
    {
      id: 't2',
      name: 'Regular',
      description: '',
      price: 99,
      capacity: 40,
      sold: 37,
      inCheckout: 2,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
    {
      id: 't3',
      name: 'Supporter',
      description: 'Pays for a free place for someone who cannot afford one.',
      price: 149,
      capacity: null,
      sold: 3,
      inCheckout: 0,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
  ],
  addons: [
    {
      id: 'a1',
      name: 'Certificate of attendance (printed)',
      description: 'Sent by post after the event.',
      price: 15,
      capacity: null,
      sold: 11,
      inCheckout: 0,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
    {
      id: 'a2',
      name: 'Closing dinner',
      description: 'Friday, 7 pm, at the harbour.',
      price: 35,
      capacity: 30,
      sold: 30,
      inCheckout: 0,
      hidden: false,
      vat: '19',
      onlyWith: ['t2', 't3'],
    },
    {
      id: 'a3',
      name: 'Workshop: Deep learning in practice',
      description: 'Saturday morning, 20 places.',
      price: 25,
      capacity: 20,
      sold: 14,
      inCheckout: 1,
      hidden: false,
      vat: 'org',
      onlyWith: [],
    },
  ],
  questions: [
    {
      id: 'q1',
      label: 'T-shirt size',
      type: 'single',
      options: ['S', 'M', 'L', 'XL'],
      required: true,
      onlyWith: [],
    },
    {
      id: 'q2',
      label: 'Dietary needs for the dinner',
      type: 'short',
      options: [],
      required: false,
      onlyWith: ['a2'],
    },
  ],
};

export const emptySelection = (): Selection => ({ tierId: null, addonIds: [], answers: {} });

export const euro = (n: number) =>
  n.toLocaleString('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 ? 2 : 0 });

export const left = (o: Option) => (o.capacity === null ? null : Math.max(0, o.capacity - o.sold - o.inCheckout));
export const isSoldOut = (o: Option) => left(o) === 0;

export const isPaid = (t: Ticket) => [...t.tiers, ...t.addons].some((o) => o.price > 0);

export const nameOf = (t: Ticket, id: string) =>
  [...t.tiers, ...t.addons].find((o) => o.id === id)?.name || '(unnamed)';

/** An add-on or question is shown when it has no condition or one of its ids is chosen. */
export const conditionMet = (onlyWith: string[], sel: Selection) =>
  onlyWith.length === 0 || onlyWith.some((id) => id === sel.tierId || sel.addonIds.includes(id));

export const visibleAddons = (t: Ticket, sel: Selection) =>
  t.addons.filter((a) => !a.hidden && conditionMet(a.onlyWith, sel));

export const visibleQuestions = (t: Ticket, sel: Selection) =>
  t.questions.filter((q) => conditionMet(q.onlyWith, sel));

export const total = (t: Ticket, sel: Selection) => {
  const tier = t.tiers.find((x) => x.id === sel.tierId);
  const addons = visibleAddons(t, sel).filter((a) => sel.addonIds.includes(a.id));
  return (tier?.price ?? 0) + addons.reduce((s, a) => s + a.price, 0);
};

export const fromPrice = (t: Ticket) => {
  const prices = t.tiers.filter((x) => !x.hidden).map((x) => x.price);
  return prices.length ? Math.min(...prices) : 0;
};

export type Check = { ok: boolean; text: string; where: 'tiers' | 'addons' | 'questions' };

/** The checks that must pass before the course can be published (ADR 0010). */
export const checks = (t: Ticket): Check[] => {
  const paid = isPaid(t);
  const out: Check[] = [];
  out.push({ ok: t.tiers.some((x) => !x.hidden), text: 'At least one ticket type buyers can choose', where: 'tiers' });
  t.tiers.forEach((x, i) => {
    if (!x.name.trim()) out.push({ ok: false, text: `Ticket type ${i + 1} needs a name`, where: 'tiers' });
    if (paid && x.price === 0 && !x.freeConfirmed)
      out.push({ ok: false, text: `"${x.name || `Ticket type ${i + 1}`}" is free. Confirm that this is intended`, where: 'tiers' });
  });
  t.addons.forEach((x, i) => {
    if (!x.name.trim()) out.push({ ok: false, text: `Extra ${i + 1} needs a name`, where: 'addons' });
  });
  t.questions.forEach((q, i) => {
    if (!q.label.trim()) out.push({ ok: false, text: `Question ${i + 1} needs a text`, where: 'questions' });
    if ((q.type === 'single' || q.type === 'multi') && q.options.filter((o) => o.trim()).length < 2)
      out.push({ ok: false, text: `"${q.label || `Question ${i + 1}`}" needs at least two answers to pick from`, where: 'questions' });
  });
  return out;
};

export const problems = (t: Ticket) => checks(t).filter((c) => !c.ok);
