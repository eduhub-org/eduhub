// PROTOTYPE — throwaway. Three variants of the organizer's Ticket tab
// (ADR 0010), switchable via ?variant=A|B|C on /prototype/ticket-tab.
// Stub data in memory; nothing is saved. Not available in production.
import { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState } from 'react';
import { Page } from '../../components/layout/Page';
import { PrototypeSwitcher, ThemeScope, useVariant } from '../../components/prototype/PrototypeSwitcher';
import { ORGANIZER_VARIANTS, StatePanel } from '../../components/prototype/ticketSetup/OrganizerVariants';
import { COURSE, STUB_TICKET, Ticket } from '../../components/prototype/ticketSetup/stub';

export const getServerSideProps: GetServerSideProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} };

const TABS = ['Description', 'Sessions', 'Ticket', 'Participants', 'Applications'];

export default function TicketTabPrototype() {
  const variant = useVariant(ORGANIZER_VARIANTS.map((v) => v.key));
  const [ticket, setTicket] = useState<Ticket>(STUB_TICKET);
  const V = ORGANIZER_VARIANTS.find((v) => v.key === variant)!.C;
  return (
    <Page>
      <Head>
        <title>PROTOTYPE · Ticket tab</title>
      </Head>
      <div className="mx-auto max-w-screen-xl px-4 pb-24 pt-24 text-label-primary">
        <p className="mt-6 text-sm text-gray-400">
          {COURSE.program} · {COURSE.organization}
        </p>
        <h1 className="text-3xl font-bold">{COURSE.title}</h1>
        <nav className="my-6 flex gap-6 border-b border-border-primary text-sm">
          {TABS.map((t) => (
            <span key={t} className={`pb-2 ${t === 'Ticket' ? 'border-b-2 border-brand font-semibold' : 'text-gray-400'}`}>
              {t}
            </span>
          ))}
        </nav>
        <ThemeScope className="p-4">
          <V key={variant} ticket={ticket} setTicket={setTicket} />
        </ThemeScope>
        <div className="mt-6 flex gap-4 text-xs">
          <button className="underline" onClick={() => setTicket(STUB_TICKET)}>
            Reset stub data
          </button>
        </div>
        <StatePanel value={ticket} />
      </div>
      <PrototypeSwitcher variants={ORGANIZER_VARIANTS} />
    </Page>
  );
}
