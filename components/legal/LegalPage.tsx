// The frame of a legal page: the logo in a bar that stays, the list of sections
// beside the text on a wide window, and the text.

import Link from 'next/link';
import SiteFooter from '@/components/SiteFooter';
import Wordmark from '@/components/Wordmark';
import SectionNav from './SectionNav';

export type LegalSection = { id: string; title: string; content: React.ReactNode };

const showDate = (date: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));

export default function LegalPage({ title, effective, sections }: {
  title: string;
  /** The day it takes effect, as YYYY-MM-DD. */
  effective: string;
  sections: LegalSection[];
}) {
  return (
    // --legal-header is the logo bar's height. The section list sticks, and a
    // section jumped to lands, 2rem below it.
    <div className="min-h-svh w-full self-start bg-background text-foreground [--legal-header:4rem]">
      <header className="sticky top-0 z-30 flex h-(--legal-header) items-center bg-background px-4 md:px-6">
        <Link href="/" aria-label="formpad home"
          className="flex items-center rounded-md outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring">
          <Wordmark />
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-12 px-5 pt-4 pb-12 sm:px-8 sm:pt-8 sm:pb-16 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16 lg:pt-16 lg:pb-20">
        <aside className="sticky top-[calc(var(--legal-header)+2rem)] hidden max-h-[calc(100svh-var(--legal-header)-4rem)] self-start overflow-y-auto pl-px lg:block">
          <SectionNav title={title} sections={sections.map((section) => ({ id: section.id, title: section.title }))} />
        </aside>

        <article className="max-w-3xl min-w-0">
          <div className="border-b border-border pb-10">
            <h1 className="text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">{title}</h1>
            <dl className="mt-7 flex gap-2 text-sm">
              <dt className="text-muted-foreground">Effective</dt>
              <dd className="font-medium"><time dateTime={effective}>{showDate(effective)}</time></dd>
            </dl>
          </div>

          <div className="divide-y divide-border">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-[calc(var(--legal-header)+2rem)] py-10 sm:py-12">
                <h2 className="text-2xl leading-tight font-semibold tracking-tight">{section.title}</h2>
                <div className="mt-5 space-y-4 text-[15px] leading-7 text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a]:hover:decoration-foreground [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-2">
                  {section.content}
                </div>
              </section>
            ))}
          </div>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
