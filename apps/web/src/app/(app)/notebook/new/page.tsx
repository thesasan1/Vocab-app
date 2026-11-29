import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'Quick Add' };

export default function Page() {
  return (
    <>
      <PageHeader title="Quick Add" description="Save a new word in seconds." />
      <UpcomingSection Icon={Plus} title="Quick Add" points={['Add an expression, phrasal verb or common mistake', 'AI-assisted meanings and examples you can edit', 'Duplicate detection before saving']} />
    </>
  );
}
