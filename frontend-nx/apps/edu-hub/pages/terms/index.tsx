import { TERMS_SECTIONS, termsAsOf } from '@opencampus/legal-texts';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { FC, Fragment } from 'react';
import { Page } from '../../components/layout/Page';

/** `[[…]]` in the text links to the privacy policy. */
const withPrivacyLink = (text: string) =>
  text.split(/\[\[(.+?)\]\]/).map((part, index) =>
    index % 2 === 1 ? (
      <Link key={index} href="/privacy" className="underline hover:text-gray-300">
        {part}
      </Link>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    )
  );

/** The text lives in libs/legal-texts, which the mails about paid bookings use as well. */
const Terms: FC = () => {
  const { locale } = useRouter();
  const language = locale === 'en' ? 'en' : 'de';
  const title = language === 'en' ? 'Terms and Conditions' : 'Allgemeine Geschäftsbedingungen';

  return (
    <div className="max-w-screen-xl mx-auto mt-14">
      <Head>
        <title>{`${title} | EduHub | opencampus.sh`}</title>
        <link rel="icon" href="/favicon.png" />
      </Head>
      <Page className="text-white">
        <div className="flex flex-row text-white">
          <h1 className="min-w-0 break-words text-2xl font-bold px-4 pt-24 sm:text-4xl md:p-24 md:pb-0 md:pl-12">{title}</h1>
        </div>

        <div className="mx-4 break-words md:ml-12 md:mr-10">
          {TERMS_SECTIONS.map((section, index) => (
            <Fragment key={section.title.de}>
              <h2 id={section.id} className="text-2xl mt-6 mb-2 scroll-mt-24">
                § {index + 1} {section.title[language]}
              </h2>
              {section.paragraphs.map(({ text, strong }) => (
                <p key={text.de}>
                  {strong ? <strong>{text[language]}</strong> : withPrivacyLink(text[language])}
                </p>
              ))}
            </Fragment>
          ))}

          <div className="mt-12 mb-8">
            <p className="text-sm text-gray-400">{termsAsOf(language)}</p>
          </div>
        </div>
      </Page>
    </div>
  );
};

export default Terms;
