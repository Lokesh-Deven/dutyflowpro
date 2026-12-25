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
    <div className="space-y-4 max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-5">
      {/* Clean Page Title (redundant top 3-button bar removed; navigation lives in sidebar) */}
      {activeTab === 'directory' && (
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <h1 className="font-headline text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Student Profile
          </h1>
        </div>
      )}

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
