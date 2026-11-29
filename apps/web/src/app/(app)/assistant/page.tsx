import { Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'AI Assistant' };

export default function Page() {
  return (
    <>
      <PageHeader title="AI Assistant" description="Ask about words, usage and nuance." />
      <UpcomingSection Icon={Sparkles} title="AI Assistant" points={['Explain meanings and register in English and Persian', 'Compare similar expressions', 'Save suggestions straight to your notebook']} />
    </>
  );
}
