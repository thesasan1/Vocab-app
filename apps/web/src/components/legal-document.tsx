'use client';

import Link from 'next/link';
import { LEGAL_CONTACT, LEGAL_DRAFT, LEGAL_UPDATED } from '@/lib/legal';
import { useI18n } from '@/lib/i18n';

type Doc = 'privacy' | 'terms';

/** A privacy policy or terms page in the current language. */
export function LegalDocument({ doc }: { doc: Doc }) {
  const { t, fmt } = useI18n();
  const sections = t.legal[doc];
  const other: Doc = doc === 'privacy' ? 'terms' : 'privacy';
  return (
    <article data-testid={`legal-${doc}`}>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{doc === 'privacy' ? t.legal.privacyTitle : t.legal.termsTitle}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {t.legal.updated}: {fmt.day(LEGAL_UPDATED, { year: 'numeric', month: 'long', day: 'numeric' })}
      </p>
      {LEGAL_DRAFT && (
        <p role="note" className="mt-4 rounded-xl border bg-surface-2 px-4 py-3 text-sm" data-testid="legal-draft">
          {t.legal.draft}
        </p>
      )}
      <div className="mt-8 space-y-7">
        {sections.map((s, i) => (
          <section key={i} aria-labelledby={`${doc}-${i}`}>
            <h2 id={`${doc}-${i}`} className="text-lg font-semibold">
              {s.title}
            </h2>
            {s.body.map((p, j) => (
              <p key={j} className="mt-2 leading-7 text-foreground">
                {p}
              </p>
            ))}
          </section>
        ))}
        <p className="leading-7">
          {LEGAL_CONTACT ? (
            <>
              {t.legal.contact}
              <a href={`mailto:${LEGAL_CONTACT}`} dir="ltr" className="font-medium text-accent underline">
                {LEGAL_CONTACT}
              </a>
            </>
          ) : (
            t.legal.contactPending
          )}
        </p>
      </div>
      <p className="mt-10 border-t pt-5 text-sm">
        <Link href={`/${other}`} className="font-medium text-accent hover:underline">
          {other === 'privacy' ? t.legal.privacyTitle : t.legal.termsTitle}
        </Link>
      </p>
    </article>
  );
}
