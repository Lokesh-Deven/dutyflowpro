"use client";

import React, { useState, useMemo } from 'react';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import { InvigilatorHeader } from './invigilator-header';
import { TodayDutiesView } from './today-duties-view';
import { RoomAttendanceSheet } from './room-attendance-sheet';
import { DutiesHistoryView } from './duties-history-view';
import { InvigilatorDutiesCalendarView } from './invigilator-duties-calendar-view';
import { InvigilatorViewDownload } from './invigilator-view-download';
import { InvigilatorProfileView } from './invigilator-profile-view';
import { InvigilatorDuty } from '@/lib/invigilator-portal-types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  CalendarDays,
  CalendarRange,
  FileDown,
  UserCheck,
  ClipboardList,
  User,
  Clock,
  DoorOpen,
  Users,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { cn, getInvigilatorInitial } from '@/lib/utils';

export type InvigilatorTab =
  | 'history'
  | 'today'
  | 'attendance'
  | 'calendar'
  | 'documents'
  | 'profile';

export function InvigilatorDashboardView() {
  const {
    session,
    todayDuties,
    historyDuties,
    activeDuty,
    setActiveDuty,
    refreshDuties,
  } = useInvigilatorPortal();
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Default to Allocated Duties so invigilators immediately see Upcoming / Completed
  const [activeTab, setActiveTab] = useState<InvigilatorTab>('history');

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshDuties();
    } finally {
      setTimeout(() => setIsRefreshing(false), 300);
    }
  };

  const invigilatorInitial = getInvigilatorInitial(session?.name || 'Invigilator');

  const primaryDuty = useMemo(() => {
    if (todayDuties.length === 0) return null;
    const pending = todayDuties.find((d) => !d.attendanceSubmitted);
    return pending || todayDuties[0];
  }, [todayDuties]);

  const handleSelectDutyForAttendance = (duty: InvigilatorDuty) => {
    setActiveDuty(duty);
    setActiveTab('attendance');
  };

  const handleOpenActiveAttendance = () => {
    if (primaryDuty) {
      setActiveDuty(primaryDuty);
      setActiveTab('attendance');
    }
  };

  const navBtnBase =
    'flex items-center justify-center gap-1 rounded-md py-2 px-1 text-[9.5px] font-extrabold tracking-tight uppercase whitespace-nowrap transition-all select-none border cursor-pointer';
  const navBtnActive =
    'bg-indigo-600 text-white border-indigo-500 shadow-sm';
  const navBtnInactive =
    'bg-slate-100 dark:bg-[#1C1C1C] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#2C2C2C] hover:bg-slate-200 dark:hover:bg-[#262626]';

  return (
    <div className="flex-1 w-full flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 overflow-x-hidden transition-colors duration-200">
      {/* Sticky Mobile Header (DutyFlow + Theme Toggle + Log Out + Live Institution Name) */}
      <InvigilatorHeader
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
      />

      {/* Compact 2-Row x 3-Column Navigation Bar (6 Tabs) */}
      <nav
        aria-label="Invigilator Portal Navigation"
        className="px-2.5 pt-2.5 pb-1 shrink-0"
      >
        <div className="rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 p-1.5 shadow-2xs space-y-1.5">
          {/* Row 1: Allocated Duties | Today's Duties | Room Attendance */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={cn(navBtnBase, activeTab === 'history' ? navBtnActive : navBtnInactive)}
            >
              <ClipboardList className="w-3 h-3 shrink-0" />
              <span className="truncate">Allocated Duties</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('today')}
              className={cn(navBtnBase, activeTab === 'today' ? navBtnActive : navBtnInactive)}
            >
              <CalendarDays className="w-3 h-3 shrink-0" />
              <span className="truncate">Today&apos;s Duties</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (primaryDuty && !activeDuty) setActiveDuty(primaryDuty);
                setActiveTab('attendance');
              }}
              className={cn(navBtnBase, activeTab === 'attendance' ? navBtnActive : navBtnInactive)}
            >
              <UserCheck className="w-3 h-3 shrink-0" />
              <span className="truncate">Attendance</span>
            </button>
          </div>

          {/* Row 2: Duties Calendar | View / Download | Profile & PIN */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={cn(navBtnBase, activeTab === 'calendar' ? navBtnActive : navBtnInactive)}
            >
              <CalendarRange className="w-3 h-3 shrink-0" />
              <span className="truncate">Duties Calendar</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className={cn(navBtnBase, activeTab === 'documents' ? navBtnActive : navBtnInactive)}
            >
              <FileDown className="w-3 h-3 shrink-0" />
              <span className="truncate">View / Download</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={cn(navBtnBase, activeTab === 'profile' ? navBtnActive : navBtnInactive)}
            >
              <User className="w-3 h-3 shrink-0" />
              <span className="truncate">Profile &amp; PIN</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Main Mobile Content */}
      <main className="flex-1 w-full px-2.5 py-2.5 space-y-3 overflow-x-hidden">
        {/* Expanded Full-Width Invigilator Profile Card with Thick Blue-to-Pink Gradient Border */}
        <div className="w-full p-[3.5px] rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-500 to-pink-500 shadow-sm">
          <div className="w-full flex items-center justify-between gap-2.5 bg-white dark:bg-[#141414] rounded-[13px] px-3 py-2.5 transition-colors duration-200">
            <div className="flex items-center gap-3 min-w-0">
              {/* Circular Monogram Avatar (exact first-name initial, >=50% circle size, strictly centered) */}
              <div
                className="w-12 h-12 rounded-full bg-gradient-to-br from-[#1E2A5E] to-[#3730A3] text-white font-headline font-bold text-[26px] leading-none flex items-center justify-center shrink-0 shadow-sm ring-2 ring-indigo-500/20 select-none"
                aria-hidden="true"
              >
                {invigilatorInitial}
              </div>

              <div className="min-w-0">
                <h1 className="font-headline font-black text-sm text-slate-900 dark:text-white tracking-tight leading-tight truncate">
                  {session?.name || 'Invigilator'}
                </h1>
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5 leading-snug truncate">
                  {session?.designation || 'Faculty Invigilator'}
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="h-8 px-2.5 rounded-md border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[11px] gap-1 shrink-0 cursor-pointer"
            >
              <RefreshCw className={cn('w-3 h-3', isRefreshing && 'animate-spin')} />
              <span>Sync</span>
            </Button>
          </div>
        </div>

        {/* Today's Primary Highlight Card (shown only when a duty is scheduled today) */}
        {primaryDuty && activeTab === 'today' && (
          <div className="bg-gradient-to-br from-[#1E2A5E] via-[#1A2552] to-[#0F172A] rounded-2xl p-4 text-white shadow-md border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] bg-indigo-400/20 text-indigo-200 border border-indigo-400/30 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Today&apos;s Exam
                </span>
                {primaryDuty.sessionCode && (
                  <span className="text-[10px] bg-white/15 text-white border border-white/25 font-extrabold px-2 py-0.5 rounded-full">
                    {primaryDuty.sessionCode}
                  </span>
                )}
              </div>
              {primaryDuty.attendanceSubmitted ? (
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-400/30 text-[10px] font-bold gap-1 py-0.5 px-2">
                  <CheckCircle2 className="w-3 h-3" />
                  Submitted
                </Badge>
              ) : (
                <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 text-[10px] font-bold gap-1 py-0.5 px-2">
                  <Clock className="w-3 h-3" />
                  Pending
                </Badge>
              )}
            </div>

            <div>
              <h2 className="font-headline font-black text-xl text-white leading-tight">
                {primaryDuty.subjectName}
              </h2>
              <p className="text-[11px] text-indigo-200 mt-0.5">
                {primaryDuty.examName} &bull; {primaryDuty.formattedDate}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
              <div>
                <span className="text-[9.5px] uppercase text-indigo-200/80 font-bold block">Room</span>
                <span className="font-black text-white flex items-center gap-1 mt-0.5">
                  <DoorOpen className="w-3 h-3 text-indigo-300 shrink-0" />
                  {primaryDuty.roomNo}
                </span>
              </div>
              <div>
                <span className="text-[9.5px] uppercase text-indigo-200/80 font-bold block">Students</span>
                <span className="font-black text-emerald-300 flex items-center gap-1 mt-0.5">
                  <Users className="w-3 h-3 shrink-0" />
                  {primaryDuty.totalStudents}
                </span>
              </div>
              <div>
                <span className="text-[9.5px] uppercase text-indigo-200/80 font-bold block">Time</span>
                <span className="font-bold text-white truncate block mt-0.5">
                  {primaryDuty.startTime}
                </span>
              </div>
            </div>

            <Button
              onClick={handleOpenActiveAttendance}
              className="w-full bg-white hover:bg-slate-100 text-[#1E2A5E] font-bold text-xs h-9 rounded-md gap-1.5 cursor-pointer"
            >
              <span>{primaryDuty.attendanceSubmitted ? 'View Attendance' : 'Take Attendance Now'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}

        {/* Active Tab View */}
        {activeTab === 'history' && (
          <DutiesHistoryView duties={historyDuties} />
        )}

        {activeTab === 'today' && (
          <TodayDutiesView
            duties={todayDuties}
            onSelectDuty={handleSelectDutyForAttendance}
          />
        )}

        {activeTab === 'attendance' && (
          <div>
            {activeDuty ? (
              <RoomAttendanceSheet
                duty={activeDuty}
                onBack={() => setActiveTab('history')}
              />
            ) : (
              <div className="p-6 text-center bg-white dark:bg-[#141414] rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <DoorOpen className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto" />
                <h3 className="font-bold text-slate-800 dark:text-white text-sm">
                  Select a duty first
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choose any examination card from Allocated Duties to open its room attendance.
                </p>
                <Button
                  onClick={() => setActiveTab('history')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold h-9 rounded-md px-4 cursor-pointer"
                >
                  Open Allocated Duties
                </Button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'calendar' && <InvigilatorDutiesCalendarView />}

        {activeTab === 'documents' && <InvigilatorViewDownload />}

        {activeTab === 'profile' && <InvigilatorProfileView />}
      </main>
    </div>
  );
}
