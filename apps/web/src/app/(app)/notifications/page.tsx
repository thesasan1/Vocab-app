'use client';

import { Bell } from 'lucide-react';
import { UpcomingSection } from '@/components/upcoming-section';

export default function Page() {
  return <UpcomingSection Icon={Bell} section="notifications" />;
}
