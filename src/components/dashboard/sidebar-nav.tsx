"use client";

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Bookmark,
  CalendarRange,
  BarChart2,
  ListChecks,
  Signature,
  BookUser,
  UserCircle,
  Settings,
  HelpCircle,
  ChevronDown,
  LogOut,
  PlusSquare,
  Sparkles,
  FileText,
  Users,
  Palette,
  FileSpreadsheet,
  DoorOpen,
  GraduationCap,
  LayoutGrid,
  History,
  ClipboardCheck,
  CalendarClock,
  UserCheck,
  ClipboardList,
  Smartphone,
  Ticket,
  Trophy,
  Bell,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { useAllotment } from '@/lib/allotment-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import { ColorPaletteDialog } from './color-palette-dialog';
import { getPdfPalette } from '@/lib/pdf-palette';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export const studentSeatingSubmenu = [
  { href: '/dashboard/student-seating/master-rooms', label: 'Examination Rooms', icon: DoorOpen },
  { href: '/dashboard/student-seating/student-data', label: 'Student Strength', icon: Users },
  { href: '/dashboard/student-seating/seating-allocation', label: 'Seating Allocation', icon: LayoutGrid },
  { href: '/dashboard/student-seating/allocation-history', label: 'Allocation Summary', icon: History },
  { href: '/dashboard/student-seating/automation', label: 'Sync Rooms', icon: Sparkles },
];

export const invigilationDutySubmenu = [
  { href: '/dashboard/directory', label: 'Invigilator Directory', icon: BookUser },
  { href: '/dashboard/examinations', label: 'Duty Allocation', icon: PlusSquare },
  { href: '/dashboard/saved', label: 'Saved Allocations', icon: Bookmark },
  { href: '/dashboard/room-allocations', label: 'Room Allocations', icon: DoorOpen },
  { href: '/dashboard/email-reminders', label: 'Email Reminders', icon: Bell },
  { href: '/dashboard/instructions', label: 'Add Instructions', icon: ListChecks },
];

export const roomAttendanceSubmenu = [
  { href: '/dashboard/room-attendance/invigilator', label: 'Invigilator-Mobile', icon: UserCheck },
  { href: '/dashboard/room-attendance/admin', label: 'Invigilator-Admin', icon: Smartphone },
  { href: '/dashboard/room-attendance/manual', label: 'Invigilator-Manual', icon: FileSpreadsheet },
  { href: '/dashboard/room-attendance/status', label: 'Attendance Status', icon: BarChart2 },
];

export const studentDirectorySubmenu = [
  { href: '/dashboard/hall-tickets?tab=directory', label: 'Student Profile', icon: Users, tab: 'directory' as const },
  { href: '/dashboard/hall-tickets?tab=generator', label: 'Admission Tickets', icon: Ticket, tab: 'generator' as const },
  { href: '/dashboard/marks-upload', label: 'Marks & Results', icon: Trophy, tab: 'marks' as const },
];

export const navItems = [
  { href: '/dashboard/examination-timetable', label: 'Examination Timetable', icon: CalendarClock },
  { href: '/dashboard/question-paper-distribution', label: 'Question Paper Distribution', icon: ClipboardCheck },
  { href: '/dashboard/examination-calendar', label: 'Examination Calendar', icon: CalendarRange },
  { href: '/dashboard/templates', label: 'Download Templates', icon: FileSpreadsheet },
  { href: '/dashboard/signatory', label: 'Add Signatory', icon: Signature },
];

export const newAllotmentSteps = [
  { href: '/dashboard/examinations', label: 'Examinations', icon: FileText },
  { href: '/dashboard/invigilators', label: 'Invigilators', icon: Users },
];

interface SidebarNavProps {
  isCollapsed?: boolean;
  onItemClick?: () => void;
  className?: string;
}

export function SidebarNav({ isCollapsed = false, onItemClick, className }: SidebarNavProps) {
  const pathname = usePathname();
  const { user, profile, signOut } = useAuth();

  const institutionName =
    (profile?.institution_name && profile.institution_name !== 'Guest Profile' ? profile.institution_name : null)
    || (user?.user_metadata?.institution_name as string)
    || (user?.email ? user.email.split('@')[0] : "Institution");

  const userRole = 'Institution Account';

  const singleInitial = (institutionName.trim().charAt(0) || user?.email?.trim().charAt(0) || "U").toUpperCase();

  const [isColorPaletteDialogOpen, setIsColorPaletteDialogOpen] = useState(false);
  const [isStudentSeatingOpen, setIsStudentSeatingOpen] = useState(false);
  const [isInvigilationDutyOpen, setIsInvigilationDutyOpen] = useState(false);
  const [isRoomAttendanceOpen, setIsRoomAttendanceOpen] = useState(false);
  const [isHallTicketsOpen, setIsHallTicketsOpen] = useState(false);
  const [activeHallTicketsTab, setActiveHallTicketsTab] = useState<'directory' | 'generator'>('directory');

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncTab = () => {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('tab');
      setActiveHallTicketsTab(t === 'generator' ? 'generator' : 'directory');
    };
    syncTab();
    window.addEventListener('dutyflow:hall-tickets-tab-change', syncTab);
    window.addEventListener('popstate', syncTab);
    return () => {
      window.removeEventListener('dutyflow:hall-tickets-tab-change', syncTab);
      window.removeEventListener('popstate', syncTab);
    };
  }, [pathname]);
  const { clearCurrentAllotment, pdfPaletteId } = useAllotment();
  const { setActiveAllocation } = useStudentSeating();
  const activePalette = getPdfPalette(pdfPaletteId);

  const handleNavClick = (itemLabel?: string | React.MouseEvent) => {
    if (typeof itemLabel === 'string' && (itemLabel === 'Duty Allocation' || itemLabel === 'Duty Allotment' || itemLabel === 'New Allotment' || itemLabel === 'New Allocation')) {
      clearCurrentAllotment();
    }
    if (typeof itemLabel === 'string' && (itemLabel === 'Seating Allocation' || itemLabel === 'New Allocation')) {
      setActiveAllocation(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dutyflow:reset-seating-allocation'));
      }
    }
    if (onItemClick) {
      onItemClick();
    }
  };

  const handleLogout = async () => {
    await signOut();
  };

  const renderStudentSeating = () => {
    if (isCollapsed) {
      return (
        <DropdownMenu key="student-seating-dropdown">
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
                    pathname.startsWith('/dashboard/student-seating')
                      ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/40"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                  )}
                >
                  <GraduationCap className={cn("w-5 h-5 shrink-0 transition-transform group-hover:scale-110", pathname.startsWith('/dashboard/student-seating') ? "text-white" : "text-[#9d99ce]")} />
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
              Student Seating
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="start" className="bg-[#1e1957] text-white border-[#31297e] w-48 p-1.5 shadow-xl">
            <DropdownMenuLabel className="text-xs text-indigo-300 font-bold px-2 py-1">Student Seating</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            {studentSeatingSubmenu.map((sub) => (
              <DropdownMenuItem key={sub.href} asChild className="focus:bg-[#6342e8] focus:text-white text-xs font-semibold py-2 cursor-pointer">
                <Link href={sub.href} onClick={() => handleNavClick(sub.label)} className="flex items-center gap-2">
                  <sub.icon className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{sub.label}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    return (
      <div key="student-seating-collapsible" className="space-y-1">
        <button
          type="button"
          onClick={() => setIsStudentSeatingOpen((prev) => !prev)}
          className={cn(
            "w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
            pathname.startsWith('/dashboard/student-seating')
              ? "bg-[#6342e8]/25 text-white border border-[#6342e8]/40"
              : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
          )}
        >
          <div className="flex items-center gap-3">
            <GraduationCap className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", pathname.startsWith('/dashboard/student-seating') ? "text-white" : "text-[#9d99ce]")} />
            <span className="truncate">Student Seating</span>
          </div>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform text-[#9d99ce]", isStudentSeatingOpen && "rotate-180")} />
        </button>

        {isStudentSeatingOpen && (
          <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-[#6342e8]/40 ml-5 animate-in fade-in-50 duration-150">
            {studentSeatingSubmenu.map((sub) => {
              const isSubActive =
                pathname === sub.href ||
                (sub.href === '/dashboard/student-seating/allocation-history' && pathname === '/dashboard/student-seating/allocation-status');
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={() => handleNavClick(sub.label)}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150",
                    isSubActive
                      ? "bg-[#6342e8] text-white shadow-xs"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  <sub.icon className={cn("w-3.5 h-3.5 shrink-0", isSubActive ? "text-white" : "text-[#9d99ce]")} />
                  <span className="truncate">{sub.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderInvigilationDuty = () => {
    const isInvigilationDutyActive =
      pathname === '/dashboard/directory' ||
      pathname.startsWith('/dashboard/examinations') ||
      pathname.startsWith('/dashboard/invigilators') ||
      pathname.startsWith('/dashboard/allotment') ||
      pathname.startsWith('/dashboard/saved') ||
      pathname.startsWith('/dashboard/room-allocations') ||
      pathname.startsWith('/dashboard/instructions');

    if (isCollapsed) {
      return (
        <DropdownMenu key="invigilation-duty-dropdown">
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
                    isInvigilationDutyActive
                      ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/40"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                  )}
                >
                  <ClipboardList className={cn("w-5 h-5 shrink-0 transition-transform group-hover:scale-110", isInvigilationDutyActive ? "text-white" : "text-[#9d99ce]")} />
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
              Invigilation Duty
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="start" className="bg-[#1e1957] text-white border-[#31297e] w-48 p-1.5 shadow-xl">
            <DropdownMenuLabel className="text-xs text-indigo-300 font-bold px-2 py-1">Invigilation Duty</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            {invigilationDutySubmenu.map((sub) => (
              <DropdownMenuItem key={sub.href} asChild className="focus:bg-[#6342e8] focus:text-white text-xs font-semibold py-2 cursor-pointer">
                <Link href={sub.href} onClick={() => handleNavClick(sub.label)} className="flex items-center gap-2">
                  <sub.icon className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{sub.label}</span>
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              onClick={() => {
                setIsColorPaletteDialogOpen(true);
                if (onItemClick) onItemClick();
              }}
              className="focus:bg-[#6342e8] focus:text-white text-xs font-semibold py-2 cursor-pointer flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <Palette className="w-3.5 h-3.5 text-indigo-300" />
                <span>Color Palettes</span>
              </div>
              <span
                className="w-2.5 h-2.5 rounded-full ring-1 ring-white/20 shrink-0"
                style={{ backgroundColor: activePalette.hex.accent }}
                title={activePalette.name}
              />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    return (
      <div key="invigilation-duty-collapsible" className="space-y-1">
        <button
          type="button"
          onClick={() => setIsInvigilationDutyOpen((prev) => !prev)}
          className={cn(
            "w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
            isInvigilationDutyActive
              ? "bg-[#6342e8]/25 text-white border border-[#6342e8]/40"
              : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
          )}
        >
          <div className="flex items-center gap-3">
            <ClipboardList className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", isInvigilationDutyActive ? "text-white" : "text-[#9d99ce]")} />
            <span className="truncate">Invigilation Duty</span>
          </div>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform text-[#9d99ce]", isInvigilationDutyOpen && "rotate-180")} />
        </button>

        {isInvigilationDutyOpen && (
          <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-[#6342e8]/40 ml-5 animate-in fade-in-50 duration-150">
            {invigilationDutySubmenu.map((sub) => {
              const isSubActive = sub.href === '/dashboard/examinations'
                ? (pathname.startsWith('/dashboard/examinations') || pathname.startsWith('/dashboard/invigilators') || pathname.startsWith('/dashboard/allotment'))
                : pathname === sub.href || (sub.href !== '/dashboard' && pathname.startsWith(sub.href));

              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={() => handleNavClick(sub.label)}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150",
                    isSubActive
                      ? "bg-[#6342e8] text-white shadow-xs"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  <sub.icon className={cn("w-3.5 h-3.5 shrink-0", isSubActive ? "text-white" : "text-[#9d99ce]")} />
                  <span className="truncate">{sub.label}</span>
                </Link>
              );
            })}

            {/* 6th Sub-item: Color Palettes */}
            <button
              type="button"
              onClick={() => {
                setIsColorPaletteDialogOpen(true);
                if (onItemClick) onItemClick();
              }}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 text-[#b4b1db] hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Palette className="w-3.5 h-3.5 shrink-0 text-[#9d99ce]" />
                <span className="truncate">Color Palettes</span>
              </div>
              <span
                className="w-2.5 h-2.5 rounded-full ring-1 ring-white/20 shadow-xs shrink-0"
                style={{ backgroundColor: activePalette.hex.accent }}
                title={activePalette.name}
              />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderRoomAttendance = () => {
    const isRoomAttendanceActive = pathname.startsWith('/dashboard/room-attendance');

    if (isCollapsed) {
      return (
        <DropdownMenu key="room-attendance-dropdown">
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
                    isRoomAttendanceActive
                      ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/40"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                  )}
                >
                  <UserCheck className={cn("w-5 h-5 shrink-0 transition-transform group-hover:scale-110", isRoomAttendanceActive ? "text-white" : "text-[#9d99ce]")} />
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
              Room Attendance
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="start" className="bg-[#1e1957] text-white border-[#31297e] w-52 p-1.5 shadow-xl">
            <DropdownMenuLabel className="text-xs text-indigo-300 font-bold px-2 py-1">Room Attendance</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            {roomAttendanceSubmenu.map((sub, idx) => (
              <DropdownMenuItem key={sub.href} asChild className="focus:bg-[#6342e8] focus:text-white text-xs font-semibold py-2 cursor-pointer">
                <Link href={sub.href} onClick={() => handleNavClick(sub.label)} className="flex items-center gap-2">
                  <sub.icon className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{idx + 1}. {sub.label}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    return (
      <div key="room-attendance-collapsible" className="space-y-1">
        <button
          type="button"
          onClick={() => setIsRoomAttendanceOpen((prev) => !prev)}
          className={cn(
            "w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
            isRoomAttendanceActive
              ? "bg-[#6342e8]/25 text-white border border-[#6342e8]/40"
              : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
          )}
        >
          <div className="flex items-center gap-3">
            <UserCheck className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", isRoomAttendanceActive ? "text-white" : "text-[#9d99ce]")} />
            <span className="truncate">Room Attendance</span>
          </div>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform text-[#9d99ce]", isRoomAttendanceOpen && "rotate-180")} />
        </button>

        {isRoomAttendanceOpen && (
          <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-[#6342e8]/40 ml-5 animate-in fade-in-50 duration-150">
            {roomAttendanceSubmenu.map((sub, idx) => {
              const isSubActive =
                pathname === sub.href ||
                (sub.href === '/dashboard/room-attendance/manual' && pathname === '/dashboard/room-attendance-manual') ||
                (sub.href === '/dashboard/room-attendance/status' && pathname === '/dashboard/room-attendance');

              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={() => handleNavClick(sub.label)}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150",
                    isSubActive
                      ? "bg-[#6342e8] text-white shadow-xs"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  <sub.icon className={cn("w-3.5 h-3.5 shrink-0", isSubActive ? "text-white" : "text-[#9d99ce]")} />
                  <span className="truncate">{idx + 1}. {sub.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const handleStudentDirectorySubClick = (tab: 'directory' | 'generator' | 'marks', label: string) => {
    if (tab === 'directory' || tab === 'generator') {
      setActiveHallTicketsTab(tab);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dutyflow:hall-tickets-tab-change', { detail: { tab } }));
      }
    }
    handleNavClick(label);
  };

  const renderHallTickets = () => {
    const isHallTicketsPage = pathname.startsWith('/dashboard/hall-tickets');
    const isMarksPage = pathname.startsWith('/dashboard/marks-upload');
    const isStudentDirectoryActive = isHallTicketsPage || isMarksPage;

    if (isCollapsed) {
      return (
        <DropdownMenu key="student-directory-collapsed">
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
                    isStudentDirectoryActive
                      ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/40"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                  )}
                >
                  <Users className={cn("w-5 h-5 shrink-0 transition-transform group-hover:scale-110", isStudentDirectoryActive ? "text-white" : "text-[#9d99ce]")} />
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
              Student Directory
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="right" align="start" className="bg-[#1e1957] text-white border-[#31297e] w-52 p-1.5 shadow-xl">
            <DropdownMenuLabel className="text-xs text-indigo-300 font-bold px-2 py-1">Student Directory</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            {studentDirectorySubmenu.map((sub) => (
              <DropdownMenuItem key={sub.href} asChild className="focus:bg-[#6342e8] focus:text-white text-xs font-semibold py-2 cursor-pointer">
                <Link href={sub.href} onClick={() => handleStudentDirectorySubClick(sub.tab, sub.label)} className="flex items-center gap-2">
                  <sub.icon className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{sub.label}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    return (
      <div key="student-directory-collapsible" className="space-y-1">
        <button
          type="button"
          onClick={() => setIsHallTicketsOpen((prev) => !prev)}
          className={cn(
            "w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 group relative cursor-pointer",
            isStudentDirectoryActive
              ? "bg-[#6342e8]/25 text-white border border-[#6342e8]/40"
              : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
          )}
        >
          <div className="flex items-center gap-3">
            <Users className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", isStudentDirectoryActive ? "text-white" : "text-[#9d99ce]")} />
            <span className="truncate">Student Directory</span>
          </div>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform text-[#9d99ce]", isHallTicketsOpen && "rotate-180")} />
        </button>

        {isHallTicketsOpen && (
          <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-[#6342e8]/40 ml-5 animate-in fade-in-50 duration-150">
            {studentDirectorySubmenu.map((sub) => {
              const isSubActive =
                sub.tab === 'marks'
                  ? isMarksPage
                  : isHallTicketsPage && activeHallTicketsTab === sub.tab;
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={() => handleStudentDirectorySubClick(sub.tab, sub.label)}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150",
                    isSubActive
                      ? "bg-[#6342e8] text-white shadow-xs"
                      : "text-[#b4b1db] hover:text-white hover:bg-white/[0.06]"
                  )}
                >
                  <sub.icon className={cn("w-3.5 h-3.5 shrink-0", isSubActive ? "text-white" : "text-[#9d99ce]")} />
                  <span className="truncate">{sub.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={cn(
        "bg-[#151241] text-white flex flex-col h-full border-r border-[#241d5e] select-none transition-all duration-300 overflow-hidden",
        isCollapsed ? "w-20" : "w-64",
        className
      )}
    >
      {/* Top Branding (Fixed/Pinned Header) */}
      <div className={cn("shrink-0 border-b border-white/[0.06] transition-all duration-300", isCollapsed ? "p-3 flex items-center justify-center" : "px-5 py-5")}>
        {isCollapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href="/dashboard/examination-timetable"
                onClick={handleNavClick}
                className="flex items-center justify-center hover:scale-105 transition-all duration-200 mx-auto w-10 h-10 rounded-xl bg-white/10 hover:bg-white/15 text-white font-black text-base select-none tracking-tight font-headline"
              >
                D<span className="text-sky-400">F</span>
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
              DutyFlow Home
            </TooltipContent>
          </Tooltip>
        ) : (
          <Link
            href="/dashboard/examination-timetable"
            onClick={handleNavClick}
            className="inline-flex flex-col items-start group select-none px-1"
          >
            <span className="text-[28px] font-black font-headline tracking-tight text-white leading-none whitespace-nowrap">
              Duty<span className="text-sky-400">Flow</span>
            </span>
            <span className="w-full text-[10.8px] font-semibold text-slate-400 tracking-[0.025em] leading-none mt-[5px] whitespace-nowrap">
              Your Smart Exam Partner
            </span>
          </Link>
        )}
      </div>

      {/* Main Navigation Links (Vertically Scrollable Middle Area) */}
      <div
        className={cn(
          "flex-1 min-h-0 overflow-y-auto overscroll-contain sidebar-scrollbar transition-all duration-300",
          isCollapsed ? "py-3 px-2" : "py-4 px-3"
        )}
      >
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href) && !pathname.startsWith('/dashboard/student-seating'));

            const navLink = isCollapsed ? (
              <Tooltip key={item.href}>
                <TooltipTrigger asChild>
                  <Link
                    href={item.href}
                    onClick={() => handleNavClick(item.label)}
                    className={cn(
                      "flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-sm font-semibold transition-all duration-200 group relative",
                      isActive
                        ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/40"
                        : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                    )}
                  >
                    <item.icon className={cn("w-5 h-5 shrink-0 transition-transform group-hover:scale-110", isActive ? "text-white" : "text-[#9d99ce]")} />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => handleNavClick(item.label)}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200 group relative",
                  isActive
                    ? "bg-[#6342e8] text-white shadow-lg shadow-purple-900/30"
                    : "text-[#b4b1db] hover:text-white hover:bg-white/[0.07]"
                )}
              >
                <item.icon className={cn("w-4 h-4 shrink-0 transition-transform group-hover:scale-110", isActive ? "text-white" : "text-[#9d99ce]")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );

            if (item.href === '/dashboard/examination-timetable') {
              return (
                <React.Fragment key={item.href}>
                  {navLink}
                  {/* Student Seating Module */}
                  {renderStudentSeating()}
                  {/* Invigilation Duty Module */}
                  {renderInvigilationDuty()}
                </React.Fragment>
              );
            }

            if (item.href === '/dashboard/question-paper-distribution') {
              return (
                <React.Fragment key={item.href}>
                  {navLink}
                  {/* Room Attendance Module */}
                  {renderRoomAttendance()}
                  {/* Hall Tickets Module */}
                  {renderHallTickets()}
                </React.Fragment>
              );
            }

            return navLink;
          })}
        </nav>
      </div>

      {/* Bottom Section (Fixed/Pinned Footer) */}
      <div className={cn("shrink-0 space-y-3 border-t border-white/[0.08] bg-[#151241] transition-all duration-300", isCollapsed ? "p-2.5" : "p-4")}>
        {/* Settings & Help Links */}
        <div className="space-y-1">
          {isCollapsed ? (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href="/dashboard/profile"
                    onClick={handleNavClick}
                    className="flex items-center justify-center w-11 h-10 mx-auto rounded-xl text-[#b4b1db] hover:text-white hover:bg-white/[0.07] transition-all"
                  >
                    <Settings className="w-4 h-4 text-[#9d99ce]" />
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
                  User Settings
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <a
                    href="https://wa.me/919113815925?text=Hi%20DutyFlow%20Admin,%20I%20would%20like%20assistance%20with%20DutyFlow."
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center w-11 h-10 mx-auto rounded-xl text-[#b4b1db] hover:text-white hover:bg-white/[0.07] transition-all"
                  >
                    <HelpCircle className="w-4 h-4 text-[#9d99ce]" />
                  </a>
                </TooltipTrigger>
                <TooltipContent side="right" className="bg-[#1e1957] text-white border-[#31297e] font-semibold text-xs">
                  Help & Support
                </TooltipContent>
              </Tooltip>
            </>
          ) : (
            <>
              <Link
                href="/dashboard/profile"
                onClick={handleNavClick}
                className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[#b4b1db] hover:text-white hover:bg-white/[0.07] transition-all"
              >
                <Settings className="w-4 h-4 text-[#9d99ce]" />
                <span>User Settings</span>
              </Link>

              <a
                href="https://wa.me/919113815925?text=Hi%20DutyFlow%20Admin,%20I%20would%20like%20assistance%20with%20DutyFlow."
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[#b4b1db] hover:text-white hover:bg-white/[0.07] transition-all"
              >
                <HelpCircle className="w-4 h-4 text-[#9d99ce]" />
                <span>Help & Support</span>
              </a>
            </>
          )}
        </div>

        {/* User Profile Card */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {isCollapsed ? (
              <button
                className="w-11 h-11 mx-auto bg-[#1e1957]/90 hover:bg-[#251f69] border border-purple-500/20 rounded-2xl flex items-center justify-center transition-all group"
                aria-label="User Profile"
              >
                <Avatar className="h-8 w-8 ring-1 ring-purple-400/30 shrink-0">
                  <AvatarFallback className="bg-gradient-to-tr from-[#6342e8] to-[#4323c9] text-white font-bold text-xs">
                    {singleInitial}
                  </AvatarFallback>
                </Avatar>
              </button>
            ) : (
              <button className="w-full bg-[#1e1957]/90 hover:bg-[#251f69] border border-purple-500/20 rounded-2xl p-2.5 flex items-center justify-between gap-2.5 transition-all text-left group">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar className="h-9 w-9 ring-1 ring-purple-400/30 shrink-0">
                    <AvatarFallback className="bg-gradient-to-tr from-[#6342e8] to-[#4323c9] text-white font-bold text-xs">
                      {singleInitial}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-bold text-white truncate group-hover:text-purple-200 transition-colors">
                      {institutionName}
                    </span>
                    <span className="text-[10px] text-purple-300/80 truncate">
                      {userRole}
                    </span>
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-purple-300/70 shrink-0 group-hover:text-white transition-colors" />
              </button>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56 rounded-xl bg-[#1e1957] border-[#31297e] text-white shadow-xl mb-2" align={isCollapsed ? "center" : "start"} side="top">
            <DropdownMenuLabel className="font-normal p-3 pb-2 text-white">
              <p className="text-xs font-bold text-white truncate">{institutionName}</p>
              <p className="text-[11px] text-purple-300/80 truncate pt-0.5">{user?.email || (profile?.email && profile.email !== 'guest@dutyflow.in' ? profile.email : null) || "guest@dutyflow.in"}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            <DropdownMenuItem asChild className="cursor-pointer m-1 rounded-lg hover:bg-white/10 focus:bg-white/10 text-white">
              <Link href="/dashboard/profile" onClick={handleNavClick} className="flex items-center gap-2 text-xs">
                <Settings className="h-4 w-4 text-purple-400" />
                <span>User Settings</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-white/10" />
            <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-red-400 focus:text-red-300 focus:bg-red-950/40 m-1 rounded-lg text-xs">
              <LogOut className="mr-2 h-4 w-4" />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ColorPaletteDialog
        open={isColorPaletteDialogOpen}
        onOpenChange={setIsColorPaletteDialogOpen}
      />
    </aside>
  );
}
