import React, { ReactNode } from 'react';
import { Metadata, Viewport } from 'next';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: {
    absolute: 'DutyFlow | Attendance',
  },
  description: '',
  manifest: '/manifest-admin-attendance.json',
  openGraph: {
    title: 'DutyFlow | Attendance',
    description: '',
  },
  twitter: {
    title: 'DutyFlow | Attendance',
    description: '',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'DutyFlow | Attendance',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#1E2A5E',
};

export default function AdminAttendanceLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className="min-h-[100dvh] w-full bg-slate-50 dark:bg-[#0B0F19] flex justify-center overflow-x-hidden overscroll-x-none font-sans selection:bg-indigo-500/40 selection:text-white transition-colors duration-200"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      <div
        className="w-full max-w-[390px] min-h-[100dvh] bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 flex flex-col overflow-x-hidden overscroll-x-none relative transition-colors duration-200"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        {children}
      </div>
    </div>
  );
}
