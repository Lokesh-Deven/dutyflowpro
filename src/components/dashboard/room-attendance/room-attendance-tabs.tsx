"use client";

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { UserCheck, Smartphone, FileSpreadsheet, BarChart2 } from 'lucide-react';

export const ROOM_ATTENDANCE_TABS = [
  {
    href: '/dashboard/room-attendance/invigilator',
    label: 'Invigilator Attendance',
    badge: 'Portal-Based',
    icon: UserCheck,
    description: 'Publish rooms to invigilator portal & manage access',
    activeClass: 'bg-[#2563EB] text-white border-[#2563EB] shadow-md ring-2 ring-[#2563EB]/25',
    inactiveClass: 'bg-blue-50/80 dark:bg-blue-950/30 text-blue-950 dark:text-blue-100 border-blue-200 dark:border-blue-800/70 hover:bg-blue-100/80 dark:hover:bg-blue-950/50',
    activeIconClass: 'bg-white/20 text-white',
    inactiveIconClass: 'bg-blue-100 dark:bg-blue-900/60 text-[#2563EB] dark:text-blue-300',
    activeBadgeClass: 'text-blue-100',
    inactiveBadgeClass: 'text-blue-700/80 dark:text-blue-300/80',
  },
  {
    href: '/dashboard/room-attendance/admin',
    label: 'Admin Attendance',
    badge: 'Mobile Floor Walk',
    icon: Smartphone,
    description: 'Take attendance sequentially room-to-room',
    activeClass: 'bg-[#059669] text-white border-[#059669] shadow-md ring-2 ring-[#059669]/25',
    inactiveClass: 'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50',
    activeIconClass: 'bg-white/20 text-white',
    inactiveIconClass: 'bg-emerald-100 dark:bg-emerald-900/60 text-[#059669] dark:text-emerald-300',
    activeBadgeClass: 'text-emerald-100',
    inactiveBadgeClass: 'text-emerald-700/80 dark:text-emerald-300/80',
  },
  {
    href: '/dashboard/room-attendance/manual',
    label: 'Manual Attendance',
    badge: 'Print & Web Entry',
    icon: FileSpreadsheet,
    description: 'A4 Landscape printable sheets & post-exam digitization',
    activeClass: 'bg-[#D97706] text-white border-[#D97706] shadow-md ring-2 ring-[#D97706]/25',
    inactiveClass: 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/80 dark:hover:bg-amber-950/50',
    activeIconClass: 'bg-white/20 text-white',
    inactiveIconClass: 'bg-amber-100 dark:bg-amber-900/60 text-[#D97706] dark:text-amber-300',
    activeBadgeClass: 'text-amber-100',
    inactiveBadgeClass: 'text-amber-700/80 dark:text-amber-300/80',
  },
  {
    href: '/dashboard/room-attendance/status',
    label: 'Attendance Status',
    badge: 'Single Source of Truth',
    icon: BarChart2,
    description: 'Real-time room-wise completion & absentees reporting',
    activeClass: 'bg-[#7C3AED] text-white border-[#7C3AED] shadow-md ring-2 ring-[#7C3AED]/25',
    inactiveClass: 'bg-violet-50/80 dark:bg-violet-950/30 text-violet-950 dark:text-violet-100 border-violet-200 dark:border-violet-800/70 hover:bg-violet-100/80 dark:hover:bg-violet-950/50',
    activeIconClass: 'bg-white/20 text-white',
    inactiveIconClass: 'bg-violet-100 dark:bg-violet-900/60 text-[#7C3AED] dark:text-violet-300',
    activeBadgeClass: 'text-violet-100',
    inactiveBadgeClass: 'text-violet-700/80 dark:text-violet-300/80',
  },
];

export function RoomAttendanceTabs() {
  const pathname = usePathname();

  return (
    <div className="bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {ROOM_ATTENDANCE_TABS.map((tab, idx) => {
          const isActive =
            pathname === tab.href ||
            (tab.href === '/dashboard/room-attendance/manual' && pathname === '/dashboard/room-attendance-manual') ||
            (tab.href === '/dashboard/room-attendance/status' && (pathname === '/dashboard/room-attendance' || pathname === '/dashboard/room-attendance/status'));

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "py-2.5 px-3 rounded-xl font-headline font-bold text-xs flex items-center gap-2.5 transition-all select-none border",
                isActive ? tab.activeClass : tab.inactiveClass
              )}
            >
              <div
                className={cn(
                  "p-1.5 rounded-lg shrink-0",
                  isActive ? tab.activeIconClass : tab.inactiveIconClass
                )}
              >
                <tab.icon className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate">{idx + 1}. {tab.label}</span>
                </div>
                <div
                  className={cn(
                    "text-[10px] font-semibold truncate",
                    isActive ? tab.activeBadgeClass : tab.inactiveBadgeClass
                  )}
                >
                  {tab.badge}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
