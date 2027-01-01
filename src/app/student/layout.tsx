import React, { ReactNode } from 'react';
import { Metadata, Viewport } from 'next';
import { StudentPortalProvider } from '@/lib/student-portal-context';
import { StudentLayoutFrame } from '@/components/student-portal/student-layout-frame';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#1E2A5E',
};

export const metadata: Metadata = {
  title: {
    absolute: 'DutyFlow | Student Portal',
  },
  description: '',
  openGraph: {
    title: 'DutyFlow | Student Portal',
    description: '',
  },
  twitter: {
    title: 'DutyFlow | Student Portal',
    description: '',
  },
};

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <StudentPortalProvider>
      <StudentLayoutFrame>{children}</StudentLayoutFrame>
    </StudentPortalProvider>
  );
}
