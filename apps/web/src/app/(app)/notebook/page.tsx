import { BookOpen } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'My Notebook' };

export default function Page() {
  return (
    <>
      <PageHeader title="My Notebook" description="Everything you’re learning, in one place." />
      <UpcomingSection Icon={BookOpen} title="My Notebook" points={['Search and filter by category, status and tags', 'Active and Archive collections', 'Each entry’s full learning timeline']} />
    </>
  );
}
