import { Repeat2 } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'Daily Review' };

export default function Page() {
  return (
    <>
      <PageHeader title="Daily Review" description="Recall, reveal, rate. A few minutes a day." />
      <UpcomingSection Icon={Repeat2} title="Daily Review" points={['Today’s queue, overdue items first', 'Prompt, reveal, then Remembered, Difficult or Forgotten', 'Pause and resume anytime, with a summary at the end']} />
    </>
  );
}
