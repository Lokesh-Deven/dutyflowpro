"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { StudentMasterProfile } from '@/lib/student-master-types';
import { StudentMasterDirectory } from '@/components/dashboard/hall-tickets/student-master-directory';
import { HallTicketGeneratorView } from '@/components/dashboard/hall-tickets/hall-ticket-generator-view';
import { Users, Ticket, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function HallTicketsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'directory' | 'generator'>('directory');
  const [selectedStudentForGeneration, setSelectedStudentForGeneration] = useState<StudentMasterProfile | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'generator') {
        setActiveTab('generator');
      } else if (tab === 'directory') {
        setActiveTab('directory');
      }
    };
    const handleTabEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.tab === 'generator' || detail?.tab === 'directory') {
        setActiveTab(detail.tab);
      } else {
        syncFromUrl();
      }
    };
    syncFromUrl();
    window.addEventListener('dutyflow:hall-tickets-tab-change', handleTabEvent);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('dutyflow:hall-tickets-tab-change', handleTabEvent);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, []);

  const switchTab = (tab: 'directory' | 'generator') => {
    setActiveTab(tab);
    router.replace(`/dashboard/hall-tickets?tab=${tab}`, { scroll: false });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dutyflow:hall-tickets-tab-change', { detail: { tab } }));
    }
  };

  const handleGenerateForStudent = (student: StudentMasterProfile) => {
    setSelectedStudentForGeneration(student);
    switchTab('generator');
  };

  const handleNavigateToGenerator = () => {
    switchTab('generator');
  };

  const handleSwitchToDirectory = () => {
    switchTab('directory');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Sub-Branch Navigation Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-1.5 shadow-xs flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => switchTab('directory')}
            className={cn(
              "flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer",
              activeTab === 'directory'
                ? "bg-[#6342e8] text-white shadow-md shadow-indigo-600/20"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
            )}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Student Data</span>
            <span className="hidden md:inline-block text-[11px] font-normal opacity-80">
              (Data & Photos)
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('generator')}
            className={cn(
              "flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer",
              activeTab === 'generator'
                ? "bg-[#6342e8] text-white shadow-md shadow-indigo-600/20"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
            )}
          >
            <Ticket className="w-4 h-4 shrink-0" />
            <span>Generate Hall Tickets</span>
            <span className="hidden md:inline-block text-[11px] font-normal opacity-80">
              (Live Timetable)
            </span>
          </button>

          <Link
            href="/dashboard/marks-upload"
            className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
          >
            <Trophy className="w-4 h-4 shrink-0" />
            <span>Marks & Results</span>
          </Link>
        </div>
      </div>

      {/* Tab Panels */}
      {activeTab === 'directory' ? (
        <StudentMasterDirectory
          onGenerateForStudent={handleGenerateForStudent}
          onNavigateToGenerator={handleNavigateToGenerator}
        />
      ) : (
        <HallTicketGeneratorView
          selectedStudentFromDirectory={selectedStudentForGeneration}
          onClearSelectedStudent={() => setSelectedStudentForGeneration(null)}
          onSwitchToDirectory={handleSwitchToDirectory}
        />
      )}
    </div>
  );
}
