"use client";

import React from 'react';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import { LogOut, Sun, Moon } from 'lucide-react';

interface InvigilatorHeaderProps {
  activeTab?: string;
  onTabChange?: (tab: 'today' | 'attendance' | 'history' | 'profile') => void;
}

export function InvigilatorHeader({ onTabChange }: InvigilatorHeaderProps) {
  const { session, logout, portalTheme, togglePortalTheme } = useInvigilatorPortal();

  const institutionName =
    session?.institutionName && session.institutionName !== 'Institution'
      ? session.institutionName
      : 'DutyFlow Institution';

  return (
    <header className="sticky top-0 z-30 bg-white dark:bg-[#0A0A0A] border-b border-slate-200 dark:border-slate-800 px-3.5 pt-3 pb-2.5 transition-colors duration-200">
      {/* Row 1: DutyFlow + Tagline (Left) | Theme Toggle + Log Out (Right) */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onTabChange?.('history')}
          className="inline-flex flex-col items-start shrink-0 text-left cursor-pointer"
        >
          <span className="font-headline font-black text-[24px] tracking-tight text-slate-900 dark:text-white leading-none whitespace-nowrap">
            Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
          </span>
          <span className="w-full text-[8.2px] font-semibold tracking-[0.015em] text-slate-500 dark:text-slate-400 mt-0.5 leading-none whitespace-nowrap">
            Your Smart Exam Partner
          </span>
        </button>

        <div className="flex items-start gap-2 shrink-0">
          {/* Light / Dark Mode Toggle */}
          <button
            type="button"
            onClick={togglePortalTheme}
            aria-label={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {portalTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Log Out Button with micro-label underneath inside same button */}
          <button
            type="button"
            onClick={logout}
            title="Log Out"
            aria-label="Log Out"
            className="group flex flex-col items-center justify-center shrink-0 cursor-pointer text-rose-600 dark:text-rose-300"
          >
            <span className="w-8 h-8 rounded-full bg-rose-50 group-hover:bg-rose-100 dark:bg-rose-950/50 dark:group-hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center transition-colors">
              <LogOut className="w-3.5 h-3.5" />
            </span>
            <span className="text-[9px] leading-none mt-0.5 font-medium whitespace-nowrap transition-colors">
              Log Out
            </span>
          </button>
        </div>
      </div>

      {/* Row 2: Centered Bold Live Institution Name */}
      <div className="mt-2 bg-slate-100/80 dark:bg-[#141414] px-2.5 py-2 transition-colors duration-200">
        <p
          className="text-center font-headline font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap overflow-hidden text-ellipsis leading-tight"
          style={{ fontSize: 'clamp(9.5px, 2.9vw, 13.5px)' }}
          title={institutionName}
        >
          {institutionName}
        </p>
      </div>
    </header>
  );
}
