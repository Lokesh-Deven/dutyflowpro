import React, { ReactNode } from 'react';
import { StudentPortalProvider } from '@/lib/student-portal-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'DutyFlow - Student Access & My Examination',
  description: 'View your examination dates, timings, room allotment, and bench seating.',
};

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <StudentPortalProvider>
      <div
        className="min-h-[100dvh] w-full bg-slate-200 dark:bg-[#050505] flex justify-center overflow-x-hidden font-sans selection:bg-indigo-500/40 selection:text-white print:bg-white print:block transition-colors duration-200"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        <div
          className="w-full max-w-[430px] min-h-[100dvh] bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-slate-100 flex flex-col overflow-x-hidden relative shadow-2xl shadow-black/25 dark:shadow-black/80 border-x border-slate-300/80 dark:border-[#1E1E1E] print:max-w-none print:border-0 print:shadow-none print:bg-white print:text-slate-900 transition-colors duration-200"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
        >
          {children}
        </div>
      </div>
    </StudentPortalProvider>
  );
}
