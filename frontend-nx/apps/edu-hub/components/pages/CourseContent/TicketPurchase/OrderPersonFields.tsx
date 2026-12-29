import { FC } from 'react';
import { useTranslations } from 'next-intl';
import { MdDelete } from 'react-icons/md';
import type { Person } from '@opencampus/ticket-rules';

const inputClasses =
  'w-full rounded border border-border-primary bg-transparent px-2 py-1 text-sm text-label-primary focus:border-brand focus:outline-none';

interface OrderPersonFieldsProps {
  /** "You" or "Person 2": heads the block and names its remove button. */
  label: string;
  person: Person;
  /** Name and email: for everyone but the buyer, whose come from their account. */
  askContact: boolean;
  onChange: (change: Partial<Person>) => void;
  /** Absent when the person cannot be removed (the buyer, the only person). */
  onRemove?: () => void;
}

/**
 * The head of one person's block in an Order (#2337): who it is for and, for anyone but the buyer,
 * their name and email. Their tier (and add-ons, answers) follow below it in the buying page.
 */
export const OrderPersonFields: FC<OrderPersonFieldsProps> = ({ label, person, askContact, onChange, onRemove }) => {
  const t = useTranslations('course.TicketPurchase');
  return (
    <div className="mb-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">{label}</h4>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t('remove_person', { person: label })}
            title={t('remove_person', { person: label })}
            className="rounded p-1 text-lg text-label-secondary hover:text-label-primary"
          >
            <MdDelete />
          </button>
        )}
      </div>
      {askContact && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-label-secondary">{t('person_name')}</span>
            <input
              className={inputClasses}
              value={person.name}
              autoComplete="off"
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-label-secondary">{t('person_email')}</span>
            <input
              className={inputClasses}
              type="email"
              value={person.email}
              autoComplete="off"
              onChange={(e) => onChange({ email: e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
};
