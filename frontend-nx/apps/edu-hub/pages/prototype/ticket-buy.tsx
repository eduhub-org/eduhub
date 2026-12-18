// PROTOTYPE — throwaway. Three variants of the buyer's ticket dialog
// (ADR 0010), switchable via ?variant=A|B|C on /prototype/ticket-buy.
// Stub data in memory; "Continue" only simulates login and Stripe.
import { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState } from 'react';
import { Page } from '../../components/layout/Page';
import { PrototypeSwitcher, ThemeScope, useVariant } from '../../components/prototype/PrototypeSwitcher';
import { ALL_BUYER_VARIANTS as BUYER_VARIANTS } from '../../components/prototype/ticketSetup/BuyerOrderVariants';
import { COURSE, STUB_TICKET, euro } from '../../components/prototype/ticketSetup/stub';

export const getServerSideProps: GetServerSideProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} };

export default function TicketBuyPrototype() {
  const variant = useVariant(BUYER_VARIANTS.map((v) => v.key));
  const [open, setOpen] = useState(true);
  const V = BUYER_VARIANTS.find((v) => v.key === variant)!.C;
  const tiers = STUB_TICKET.tiers.filter((t) => !t.hidden);
  const fullPage = ['C', 'D', 'E'].includes(variant);
  return (
    <Page>
      <Head>
        <title>PROTOTYPE · Buy a ticket</title>
      </Head>
      <div className="mx-auto max-w-screen-xl px-4 pb-24 pt-24 text-label-primary">
        {fullPage ? (
          <ThemeScope className="p-2">
            <V key={variant} ticket={STUB_TICKET} />
          </ThemeScope>
        ) : (
          <>
            <h1 className="mt-8 text-3xl font-bold">{COURSE.title}</h1>
            <p className="mt-2 text-gray-400">Five days of hands-on data science in Kiel.</p>
            <p className="mt-6 font-semibold">{tiers.map((t) => `${t.name} ${euro(t.price)}`).join(' · ')}</p>
            <button className="mt-4 rounded bg-brand px-6 py-3 font-semibold text-white" onClick={() => setOpen(true)}>
              Register
            </button>
            {open && (
              <ThemeScope>
                <V key={variant} ticket={STUB_TICKET} />
              </ThemeScope>
            )}
          </>
        )}
      </div>
      <PrototypeSwitcher variants={BUYER_VARIANTS} />
    </Page>
  );
}
