'use client';

import React, { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export function StudentLayoutFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/student/login';

  if (isLoginPage) {
    return (
      <div
        className="min-h-[100dvh] w-full bg-slate-50 dark:bg-[#0B0F19] overflow-x-hidden overscroll-x-none font-sans selection:bg-blue-500/30 selection:text-white transition-colors duration-200"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        {children}
      </div>
    );
  }

  return (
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
  );
}
