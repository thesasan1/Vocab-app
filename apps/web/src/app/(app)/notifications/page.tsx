import { Bell } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { UpcomingSection } from '@/components/upcoming-section';

export const metadata: Metadata = { title: 'Notifications' };

export default function Page() {
  return (
    <>
      <PageHeader title="Notifications" description="Reminders that keep you on track." />
      <UpcomingSection Icon={Bell} title="Notifications" points={['Daily review reminders at your chosen time', 'Web push on supported devices', 'Quiet hours you control']} />
    </>
  );
}
