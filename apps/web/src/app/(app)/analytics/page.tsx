import { BarChart3 } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'Analytics' };

export default function Page() {
  return (
    <>
      <PageHeader title="Analytics" description="See how your vocabulary grows." />
      <UpcomingSection Icon={BarChart3} title="Analytics" points={['Retention by category and stage', 'Review streaks and consistency', 'Your most difficult items']} />
    </>
  );
}
