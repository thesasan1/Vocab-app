import { Dumbbell } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'Practice' };

export default function Page() {
  return (
    <>
      <PageHeader title="Practice" description="Turn recognition into real usage." />
      <UpcomingSection Icon={Dumbbell} title="Practice" points={['Write your own sentences with feedback', 'Quizzes built from your notebook', 'Focus on the words you find hardest']} />
    </>
  );
}
