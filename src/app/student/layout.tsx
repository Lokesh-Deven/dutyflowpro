import React, { ReactNode } from 'react';
import { StudentPortalProvider } from '@/lib/student-portal-context';
import { StudentLayoutFrame } from '@/components/student-portal/student-layout-frame';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'DutyFlow - Student Access & My Examination',
  description: 'View your examination dates, timings, room allotment, and bench seating.',
};

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <StudentPortalProvider>
      <StudentLayoutFrame>{children}</StudentLayoutFrame>
    </StudentPortalProvider>
  );
}
