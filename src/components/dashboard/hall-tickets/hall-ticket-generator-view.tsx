"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { StudentMasterProfile } from '@/lib/student-master-types';
import {
  getStudentMasterProfiles,
  clearAllStudentProfiles,
  setHallTicketPublishState,
  isValidStudentPhotoUrl,
  withCacheBuster,
} from '@/lib/student-master-service';
import {
  ExaminationTimetable,
} from '@/lib/examination-timetable-types';
import {
  getSavedTimetables,
  getActiveTimetable,
  fetchTimetablesFromCloud,
} from '@/lib/examination-timetable-service';
import {
  getStudentTimetableSchedule,
  downloadHallTicketsPdf,
  downloadIndividualFullPageHallTicketPdf,
  downloadHallTicketsZip,
  generateSingleStudentHallTicketBase64,
  formatShortCombination,
  formatSubjectNameWithCode,
  resolveStudentExamRoomAllocationParts,
} from '@/lib/hall-ticket-pdf-service';
import { fetchHallTicketRoomSyncFromCloud } from '@/lib/hall-ticket-room-sync-service';
import { supabase } from '@/lib/supabase';
import { useStudentSeating } from '@/lib/student-seating-context';
import { getInvigilatorInitial, cn } from '@/lib/utils';
import { formatDobToDDMMYYYY } from '@/lib/date-utils';
import { getClassBadgeStyle } from '@/lib/student-seating-colors';
import { useAllotment } from '@/lib/allotment-context';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Ticket,
  Search,
  Download,
  Eye,
  Calendar,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Users,
  Filter,
  ChevronRight,
  ShieldCheck,
  RefreshCw,
  CalendarCheck,
  Trash2,
  AlertTriangle,
  Loader2,
  Send,
  Globe,
  EyeOff,
  FileArchive,
} from 'lucide-react';
import Link from 'next/link';

interface HallTicketGeneratorViewProps {
  selectedStudentFromDirectory?: StudentMasterProfile | null;
  onClearSelectedStudent?: () => void;
  onSwitchToDirectory?: () => void;
}

export function HallTicketGeneratorView({
  selectedStudentFromDirectory,
  onClearSelectedStudent,
  onSwitchToDirectory,
}: HallTicketGeneratorViewProps) {
  const { toast } = useToast();
  const { signatory, pdfPaletteId } = useAllotment();
  const { allocations } = useStudentSeating();
  const { user, profile } = useAuth();

  const institutionName =
    (profile?.institution_name && profile.institution_name !== 'Guest Profile' ? profile.institution_name : null) ||
    (user?.user_metadata?.institution_name as string) ||
    'Institution of Education';

  // Data state
  const [students, setStudents] = useState<StudentMasterProfile[]>([]);
  const [timetables, setTimetables] = useState<ExaminationTimetable[]>([]);
  const [activeTimetable, setActiveTimetable] = useState<ExaminationTimetable | null>(null);
  const [selectedTimetableId, setSelectedTimetableId] = useState<string>('ACTIVE');
  const [customExamName, setCustomExamName] = useState<string>('');

  // Filters & Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClass, setFilterClass] = useState<string>('ALL');
  const [filterStream, setFilterStream] = useState<string>('ALL');
  const [filterCombination, setFilterCombination] = useState<string>('ALL');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());

  // Preview & Batch Download State
  const [previewStudent, setPreviewStudent] = useState<StudentMasterProfile | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<string>('');
  const [isDeleteAllOpen, setIsDeleteAllOpen] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [isPublishingAction, setIsPublishingAction] = useState(false);
  const [isEmailingAll, setIsEmailingAll] = useState(false);
  const [emailProgress, setEmailProgress] = useState('');
  const [isZipDownloading, setIsZipDownloading] = useState(false);
  const [zipProgress, setZipProgress] = useState('');
  const [, setRoomSyncVersion] = useState(0);

  // Sync controlled Hall Ticket Room No. state from Supabase + Realtime
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const syncRooms = async () => {
      await fetchHallTicketRoomSyncFromCloud(user.id);
      if (active) setRoomSyncVersion((v) => v + 1);
    };
    syncRooms();

    const handleSyncChanged = () => setRoomSyncVersion((v) => v + 1);
    window.addEventListener('dutyflow:hallticket-room-sync-changed', handleSyncChanged);

    const channel = supabase
      .channel(`ht_room_sync_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'saved_allotments', filter: `user_id=eq.${user.id}` },
        () => {
          syncRooms();
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener('dutyflow:hallticket-room-sync-changed', handleSyncChanged);
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const scopeId = user?.id || 'guest';
  const institutionCode = profile?.institution_code || '001';

  // Initial load & live sync with Student Master Directory + Examination Timetable
  useEffect(() => {
    loadAllData();
  }, [user?.id]);

  useEffect(() => {
    const handleSync = () => {
      loadAllData();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadAllData();
      }
    };

    window.addEventListener('dutyflow:student-directory-updated', handleSync);
    window.addEventListener('storage', handleSync);
    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('dutyflow:student-directory-updated', handleSync);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user?.id]);

  const loadAllData = async () => {
    const loadedStudents = await getStudentMasterProfiles(scopeId);
    setStudents(loadedStudents);

    // Keep open preview modal synced with any edits in Student Master Directory
    setPreviewStudent((prev) => {
      if (!prev) return null;
      return (
        loadedStudents.find(
          (s) =>
            s.id === prev.id ||
            s.registerNumber.toUpperCase() === prev.registerNumber.toUpperCase()
        ) || prev
      );
    });

    // Load local timetables for user scope (fallback to guest if none)
    let localTimetables = getSavedTimetables(user?.id);
    let active = getActiveTimetable(user?.id);
    if (localTimetables.length === 0 && user?.id) {
      localTimetables = getSavedTimetables();
      if (!active) active = getActiveTimetable();
    }

    // Merge cloud timetables if user is authenticated
    if (user?.id) {
      try {
        const cloudTimetables = await fetchTimetablesFromCloud(user.id);
        if (Array.isArray(cloudTimetables) && cloudTimetables.length > 0) {
          const mergedMap = new Map<string, ExaminationTimetable>();
          localTimetables.forEach((t) => mergedMap.set(t.id, t));
          cloudTimetables.forEach((t) => {
            if (t && t.id) mergedMap.set(t.id, t);
          });
          localTimetables = Array.from(mergedMap.values());
          if (!active) {
            active = localTimetables.find((t) => t.isActive) || null;
          }
        }
      } catch (_) {}
    }

    setTimetables(localTimetables);
    setActiveTimetable(active);

    if (active) {
      setSelectedTimetableId('ACTIVE');
      setCustomExamName(active.examinationName);
    } else if (localTimetables.length > 0) {
      setSelectedTimetableId(localTimetables[0].id);
      setCustomExamName(localTimetables[0].examinationName);
    } else {
      setSelectedTimetableId('DEFAULT');
      setCustomExamName('Annual Examination 2025-26');
    }
  };

  // Sync when student passed from directory
  useEffect(() => {
    if (selectedStudentFromDirectory) {
      setSelectedStudentIds(new Set([selectedStudentFromDirectory.id]));
      setPreviewStudent(selectedStudentFromDirectory);
    }
  }, [selectedStudentFromDirectory]);

  // Resolve current chosen timetable object
  const currentTimetable: ExaminationTimetable | null = useMemo(() => {
    if (selectedTimetableId === 'ACTIVE') {
      return activeTimetable;
    }
    if (selectedTimetableId === 'DEFAULT') {
      return null;
    }
    const found = timetables.find((t) => t.id === selectedTimetableId);
    if (found) return found;

    // Load specific timetable from localStorage if not in state
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(`dutyflow_examination_timetables_${selectedTimetableId}`);
        if (raw) return JSON.parse(raw) as ExaminationTimetable;
      } catch (err) {
        console.warn('Failed to load selected timetable', err);
      }
    }
    return activeTimetable;
  }, [selectedTimetableId, activeTimetable, timetables]);

  const examDisplayName = useMemo(() => {
    return customExamName.trim() || currentTimetable?.examinationName || 'ANNUAL EXAMINATION 2025-2026';
  }, [customExamName, currentTimetable]);

  // Unique filter values
  const availableClasses = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.className).filter(Boolean))).sort();
  }, [students]);

  const availableStreams = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.stream).filter(Boolean))).sort();
  }, [students]);

  const availableCombinations = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.combination).filter(Boolean))).sort();
  }, [students]);

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (filterClass !== 'ALL' && s.className !== filterClass) return false;
      if (filterStream !== 'ALL' && s.stream !== filterStream) return false;
      if (filterCombination !== 'ALL' && s.combination !== filterCombination) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = s.name.toLowerCase().includes(q);
        const matchesReg = s.registerNumber.toLowerCase().includes(q);
        const matchesSats = (s.satsNumber || '').toLowerCase().includes(q);
        const matchesFather = (s.fatherName || '').toLowerCase().includes(q);
        if (!matchesName && !matchesReg && !matchesSats && !matchesFather) {
          return false;
        }
      }

      return true;
    });
  }, [students, filterClass, filterStream, filterCombination, searchQuery]);

  // Bulk Selection Handlers
  const handleToggleSelectAll = () => {
    if (selectedStudentIds.size === filteredStudents.length && filteredStudents.length > 0) {
      setSelectedStudentIds(new Set());
    } else {
      setSelectedStudentIds(new Set(filteredStudents.map((s) => s.id)));
    }
  };

  const handleToggleStudent = (studentId: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const handleConfirmDeleteAll = async () => {
    setIsDeletingAll(true);
    try {
      await clearAllStudentProfiles(scopeId, institutionCode);
      if (scopeId !== 'guest') {
        await clearAllStudentProfiles('guest', institutionCode);
      }
      setStudents([]);
      setSelectedStudentIds(new Set());
      setPreviewStudent(null);
      setIsDeleteAllOpen(false);
      toast({
        title: 'All Records Deleted',
        description: 'All student records have been permanently deleted from the directory and database.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Delete Failed',
        description: err?.message || 'Could not delete all student records.',
      });
    } finally {
      setIsDeletingAll(false);
    }
  };

  // Publish / Unpublish Single or Batch Hall Tickets
  const handlePublishStudents = async (targetStudents: StudentMasterProfile[], publish: boolean) => {
    if (targetStudents.length === 0) return;
    setIsPublishingAction(true);
    try {
      const ids = targetStudents.map((s) => s.id);
      const { profiles: updated } = await setHallTicketPublishState(
        ids,
        publish,
        examDisplayName,
        scopeId,
        institutionCode
      );
      setStudents(updated);
      toast({
        title: publish ? 'Hall Tickets Published' : 'Hall Tickets Unpublished',
        description: publish
          ? `${targetStudents.length} student(s) can now view and download their Hall Ticket on the Student Portal.`
          : `Revoked Student Portal Hall Ticket access for ${targetStudents.length} student(s).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Publish Update Failed',
        description: err?.message || 'Could not update Hall Ticket publication status.',
      });
    } finally {
      setIsPublishingAction(false);
    }
  };

  // Email All Hall Ticket PDFs via SendGrid
  const handleEmailAll = async () => {
    const targetList =
      selectedStudentIds.size > 0
        ? students.filter((s) => selectedStudentIds.has(s.id))
        : filteredStudents;

    if (targetList.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Students Selected',
        description: 'No matching students found to email.',
      });
      return;
    }

    const withEmail = targetList.filter((s) => s.email && s.email.trim().includes('@'));
    const missingEmailCount = targetList.length - withEmail.length;

    if (withEmail.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Registered Emails Found',
        description: `None of the ${targetList.length} student(s) have a registered email address in Student Data.`,
      });
      return;
    }

    setIsEmailingAll(true);
    setEmailProgress(`Preparing 0 / ${withEmail.length}...`);

    let totalSent = 0;
    let totalFailed = 0;
    let firstError = '';
    const BATCH_SIZE = 5;

    try {
      for (let i = 0; i < withEmail.length; i += BATCH_SIZE) {
        const chunk = withEmail.slice(i, i + BATCH_SIZE);
        setEmailProgress(`Sending ${Math.min(i + chunk.length, withEmail.length)} / ${withEmail.length}...`);

        const items = await Promise.all(
          chunk.map(async (student) => {
            const pdfBase64 = await generateSingleStudentHallTicketBase64(
              {
                institutionName,
                examName: examDisplayName,
                timetable: currentTimetable,
                allocations,
                signatory: signatory || undefined,
                paletteId: pdfPaletteId,
              },
              student
            );
            return {
              to: student.email!.trim(),
              studentName: student.name,
              registerNumber: student.registerNumber,
              pdfBase64,
              fileName: `${student.registerNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`,
            };
          })
        );

        const res = await fetch('/api/send-hall-tickets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items,
            examName: examDisplayName,
            collegeName: institutionName,
          }),
        });
        const json = await res.json();
        if (!res.ok && !json.sent) {
          totalFailed += chunk.length;
          if (!firstError) firstError = json.error || 'Email dispatch failed';
        } else {
          totalSent += json.sent || 0;
          totalFailed += json.failed || 0;
          if (!firstError && Array.isArray(json.results)) {
            const errItem = json.results.find((r: any) => !r.success && r.error);
            if (errItem) firstError = errItem.error;
          }
        }
      }

      toast({
        variant: totalSent === 0 ? 'destructive' : 'default',
        title: totalSent > 0 ? 'Hall Ticket Email Dispatch Complete' : 'Email Dispatch Failed',
        description: `Sent: ${totalSent} • Failed: ${totalFailed}${missingEmailCount > 0 ? ` • Missing Email: ${missingEmailCount}` : ''}${firstError ? ` (${firstError})` : ''}`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Email Dispatch Error',
        description: err?.message || 'Unexpected error while emailing hall tickets.',
      });
    } finally {
      setIsEmailingAll(false);
      setEmailProgress('');
    }
  };

  // Bottom Download All (.ZIP) named by roll number
  const handleDownloadAllZip = async () => {
    const targetList =
      selectedStudentIds.size > 0
        ? students.filter((s) => selectedStudentIds.has(s.id))
        : filteredStudents;

    if (targetList.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Students Available',
        description: 'No students matched to export.',
      });
      return;
    }

    setIsZipDownloading(true);
    setZipProgress(`Generating 0 / ${targetList.length}...`);
    try {
      const { total, fileName } = await downloadHallTicketsZip({
        institutionId: user?.id,
        institutionName,
        examName: examDisplayName,
        students: targetList,
        timetable: currentTimetable,
        allocations,
        signatory: signatory || undefined,
        paletteId: pdfPaletteId,
        onProgress: (done, all) => {
          setZipProgress(`Generating ${done} / ${all}...`);
        },
      });
      toast({
        title: 'ZIP Archive Downloaded',
        description: `Bundled ${total} individual Hall Ticket PDF(s) named by roll number into ${fileName}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'ZIP Export Failed',
        description: err?.message || 'Failed to generate Hall Tickets ZIP archive.',
      });
    } finally {
      setIsZipDownloading(false);
      setZipProgress('');
    }
  };

  // PDF Generation for Single Student (Full-Page Individual Admit Card named by Roll Number)
  const handleDownloadSinglePdf = async (student: StudentMasterProfile) => {
    try {
      setIsDownloading(true);
      setDownloadProgress(`Preparing Hall Ticket for ${student.name}...`);

      await downloadIndividualFullPageHallTicketPdf(
        {
          institutionId: user?.id,
          institutionName,
          examName: examDisplayName,
          timetable: currentTimetable,
          allocations,
          signatory: signatory || undefined,
          paletteId: pdfPaletteId,
        },
        student
      );

      toast({
        title: 'Hall Ticket Downloaded',
        description: `Full-page individual admit card (${student.registerNumber}.pdf) generated for ${student.name}.`,
      });
    } catch (err: any) {
      console.error('Error generating Hall Ticket PDF:', err);
      toast({
        title: 'Generation Failed',
        description: err?.message || 'Could not generate hall ticket PDF.',
        variant: 'destructive',
      });
    } finally {
      setIsDownloading(false);
      setDownloadProgress('');
    }
  };

  // PDF Generation for Batch Selected Students
  const handleDownloadBatchPdf = async () => {
    const selectedList = students.filter((s) => selectedStudentIds.has(s.id));
    if (selectedList.length === 0) {
      toast({
        title: 'No Students Selected',
        description: 'Please select one or more students using the checkboxes to generate batch hall tickets.',
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsDownloading(true);
      setDownloadProgress(`Compiling Hall Tickets for ${selectedList.length} students...`);

      await downloadHallTicketsPdf({
        institutionId: user?.id,
        institutionName,
        examName: examDisplayName,
        students: selectedList,
        timetable: currentTimetable,
        allocations,
        signatory: signatory || undefined,
        paletteId: pdfPaletteId,
      });

      toast({
        title: 'Batch Hall Tickets Ready',
        description: `Successfully exported ${selectedList.length} Hall Tickets into a combined print-ready PDF document.`,
      });
    } catch (err: any) {
      console.error('Error generating batch Hall Tickets:', err);
      toast({
        title: 'Batch Export Failed',
        description: err?.message || 'Failed to export batch hall tickets.',
        variant: 'destructive',
      });
    } finally {
      setIsDownloading(false);
      setDownloadProgress('');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Live Timetable Connection Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white rounded-3xl p-6 sm:p-7 shadow-xl shadow-indigo-950/20 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/15 text-indigo-100 backdrop-blur-md">
                <Ticket className="w-3.5 h-3.5 text-amber-300" />
                Live Timetable Integration
              </span>
              {currentTimetable?.isActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                  <CheckCircle2 className="w-3 h-3" />
                  Active Timetable
                </span>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white font-headline">
              Generate Hall Tickets & Admit Cards
            </h2>
            <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
              Auto-map students with real-time examination timetable slots, preview authentic board-standard admit cards, and export single or multi-page batch PDFs with candidate photos and official institution signatories.
            </p>
          </div>

          {/* Quick Action Stats Box */}
          <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/15 flex items-center gap-5 shrink-0">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                Directory Strength
              </div>
              <div className="text-2xl font-black text-white">{students.length}</div>
              <div className="text-[11px] text-indigo-200">Registered Students</div>
            </div>
            <div className="w-px h-10 bg-white/20" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                Selected for Print
              </div>
              <div className="text-2xl font-black text-amber-300">
                {selectedStudentIds.size}
              </div>
              <div className="text-[11px] text-indigo-200">Hall Tickets</div>
            </div>
          </div>
        </div>

        {/* Timetable Selector Bar inside Banner */}
        <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 flex flex-col gap-1">
            <Label className="text-[11px] font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-300" />
              Source Examination Timetable:
            </Label>
            <Select
              value={selectedTimetableId}
              onValueChange={(val) => {
                setSelectedTimetableId(val);
                if (val === 'ACTIVE' && activeTimetable) {
                  setCustomExamName(activeTimetable.examinationName);
                } else {
                  const target = timetables.find((t) => t.id === val);
                  if (target) setCustomExamName(target.examinationName);
                }
              }}
            >
              <SelectTrigger className="h-9 bg-white/15 border-white/25 text-white font-semibold text-xs focus:ring-amber-300">
                <SelectValue placeholder="Choose Timetable" />
              </SelectTrigger>
              <SelectContent>
                {activeTimetable && (
                  <SelectItem value="ACTIVE" className="font-bold text-indigo-900">
                    Active Timetable: {activeTimetable.examinationName}
                  </SelectItem>
                )}
                {timetables
                  .filter((t) => !activeTimetable || t.id !== activeTimetable.id)
                  .map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.examinationName}
                    </SelectItem>
                  ))}
                <SelectItem value="DEFAULT">Default Combination Schedule (Auto-Derive)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-5 flex flex-col gap-1">
            <Label className="text-[11px] font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-amber-300" />
              Examination Title on Hall Ticket:
            </Label>
            <Input
              value={customExamName}
              onChange={(e) => setCustomExamName(e.target.value)}
              placeholder="e.g. II PUC PREPARATORY EXAMINATION 2026"
              className="h-9 bg-white/15 border-white/25 text-white placeholder:text-indigo-200 text-xs font-semibold focus-visible:ring-amber-300"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              asChild
              className="w-full h-9 bg-white/10 hover:bg-white/20 border-white/30 text-white font-bold text-xs"
            >
              <Link href="/dashboard/examination-timetable">
                Edit Timetable
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* 2. Top Filter, Search & Bulk Operations Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search students by name, register number, SATS ID, or father's name..."
              className="pl-9 h-10 text-xs font-semibold bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold"
              >
                Clear
              </button>
            )}
          </div>

          {/* Action Buttons: Publish All, Unpublish All, Email All, Batch Download & Directory */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const target =
                  selectedStudentIds.size > 0
                    ? students.filter((s) => selectedStudentIds.has(s.id))
                    : filteredStudents;
                handlePublishStudents(target, true);
              }}
              disabled={filteredStudents.length === 0 || isPublishingAction}
              className="h-10 px-3.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-sm"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Publish All</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const target =
                  selectedStudentIds.size > 0
                    ? students.filter((s) => selectedStudentIds.has(s.id))
                    : filteredStudents;
                handlePublishStudents(target, false);
              }}
              disabled={filteredStudents.length === 0 || isPublishingAction}
              className="h-10 px-3.5 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 gap-1.5"
            >
              <EyeOff className="w-3.5 h-3.5 text-slate-500" />
              <span>Unpublish All</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={handleEmailAll}
              disabled={filteredStudents.length === 0 || isEmailingAll}
              className="h-10 px-3.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shadow-sm"
            >
              {isEmailingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{emailProgress || 'Emailing...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Email All</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              onClick={handleDownloadBatchPdf}
              disabled={selectedStudentIds.size === 0 || isDownloading}
              className={cn(
                "h-10 px-4 rounded-xl font-bold text-xs gap-2 transition-all shadow-md cursor-pointer",
                selectedStudentIds.size > 0
                  ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-amber-500/25 ring-2 ring-amber-400/40"
                  : "bg-slate-200 text-slate-400 shadow-none cursor-not-allowed"
              )}
            >
              {isDownloading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{downloadProgress || 'Exporting...'}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>
                    Download Batch Hall Tickets ({selectedStudentIds.size})
                  </span>
                </>
              )}
            </Button>

            {onSwitchToDirectory && (
              <Button
                type="button"
                variant="outline"
                onClick={onSwitchToDirectory}
                className="h-10 px-3.5 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 gap-1.5"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Student Data
              </Button>
            )}

            <Button
              type="button"
              variant="destructive"
              onClick={() => setIsDeleteAllOpen(true)}
              disabled={students.length === 0 || isDeletingAll}
              className="h-10 px-3.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white gap-1.5 shadow-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete All
            </Button>
          </div>
        </div>

        {/* Filter Pills Row */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[11px] uppercase mr-1">
            <Filter className="w-3.5 h-3.5 text-indigo-600" />
            Filters:
          </div>

          {/* Class Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold text-[11px]">Class:</span>
            <Select value={filterClass} onValueChange={setFilterClass}>
              <SelectTrigger className="h-7 text-xs font-bold bg-slate-50 border-slate-200 rounded-lg px-2 min-w-[90px]">
                <SelectValue placeholder="All Classes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Classes</SelectItem>
                {availableClasses.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Stream Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold text-[11px]">Stream:</span>
            <Select value={filterStream} onValueChange={setFilterStream}>
              <SelectTrigger className="h-7 text-xs font-bold bg-slate-50 border-slate-200 rounded-lg px-2 min-w-[100px]">
                <SelectValue placeholder="All Streams" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Streams</SelectItem>
                {availableStreams.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Combination Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold text-[11px]">Combination:</span>
            <Select value={filterCombination} onValueChange={setFilterCombination}>
              <SelectTrigger className="h-7 text-xs font-bold bg-slate-50 border-slate-200 rounded-lg px-2 min-w-[110px]">
                <SelectValue placeholder="All Combinations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Combinations</SelectItem>
                {availableCombinations.map((cb) => (
                  <SelectItem key={cb} value={cb}>{cb}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Clear Filters Button if any active */}
          {(filterClass !== 'ALL' || filterStream !== 'ALL' || filterCombination !== 'ALL' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setFilterClass('ALL');
                setFilterStream('ALL');
                setFilterCombination('ALL');
                setSearchQuery('');
              }}
              className="text-[11px] font-bold text-rose-600 hover:text-rose-700 underline ml-auto"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* 3. Students Roster Table with Live Schedule Details */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        {/* Table Subheader with Selection Status */}
        <div className="p-3.5 px-4 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-bold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={
                  filteredStudents.length > 0 &&
                  filteredStudents.every((s) => selectedStudentIds.has(s.id))
                }
                onChange={handleToggleSelectAll}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700 cursor-pointer"
              />
              <span>
                Select All Filtered ({filteredStudents.length})
              </span>
            </label>

            {selectedStudentIds.size > 0 && (
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                {selectedStudentIds.size} student{selectedStudentIds.size > 1 ? 's' : ''} selected
              </span>
            )}
          </div>

          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Showing <strong className="text-slate-800 dark:text-slate-100">{filteredStudents.length}</strong> of {students.length} students
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">No Students Found</div>
            <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
              No students matched the active filters or search terms. Try clearing your filters or switch to Student Data to add profiles.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/70 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200 dark:border-slate-800">
                  <th className="py-3 px-3 w-10 text-center">#</th>
                  <th className="py-3 px-3">Student Name</th>
                  <th className="py-3 px-3">Register / Roll No</th>
                  <th className="py-3 px-3">Class & Combination</th>
                  <th className="py-3 px-3">Scheduled Papers</th>
                  <th className="py-3 px-3">Photo Status</th>
                  <th className="py-3 px-3 text-right">Hall Ticket Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-slate-700 dark:text-slate-200 font-medium">
                {filteredStudents.map((student) => {
                  const isChecked = selectedStudentIds.has(student.id);
                  const classBadge = getClassBadgeStyle(student.className);
                  const schedule = getStudentTimetableSchedule(student, currentTimetable);

                  return (
                    <tr
                      key={student.id}
                      className={cn(
                        "transition-colors hover:bg-indigo-50/30",
                        isChecked && "bg-indigo-50/50"
                      )}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleStudent(student.id)}
                          className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer"
                        />
                      </td>

                      {/* Student Info with Avatar */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3">
                          {isValidStudentPhotoUrl(student.photoUrl) ? (
                            <img
                              src={withCacheBuster(student.photoUrl!, student.photoUpdatedAt || student.updatedAt)}
                              alt={student.name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center font-bold text-sm shrink-0">
                              {getInvigilatorInitial(student.name)}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-900 text-xs">
                              {student.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Father: {student.fatherName || 'Not recorded'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Register Number & SATS */}
                      <td className="py-3 px-3 font-mono font-bold text-slate-800">
                        <div>{student.registerNumber}</div>
                        {student.satsNumber && (
                          <div className="text-[10px] text-slate-400 font-sans font-normal">
                            SATS: {student.satsNumber}
                          </div>
                        )}
                      </td>

                      {/* Class, Stream, Combination */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border", classBadge.badgeClass)}
                            style={{
                              backgroundColor: classBadge.bgHex,
                              borderColor: classBadge.borderHex,
                              color: classBadge.textHex,
                            }}
                          >
                            {student.className}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            {student.combination}
                          </span>
                          {student.language && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                              {student.language}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {student.stream} Stream
                        </div>
                      </td>

                      {/* Scheduled Papers */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1 text-slate-800 font-bold">
                          <CalendarCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>{schedule.length} Papers</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]" title={schedule.map((s) => s.subjectName).join(', ')}>
                          {schedule.map((s) => s.subjectName).slice(0, 3).join(', ')}
                          {schedule.length > 3 ? ` +${schedule.length - 3} more` : ''}
                        </div>
                      </td>

                      {/* Photo Status */}
                      <td className="py-3 px-3">
                        {isValidStudentPhotoUrl(student.photoUrl) ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Photo Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            <AlertCircle className="w-3 h-3 text-amber-600" />
                            Affix & Attest
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant={student.isHallTicketPublished ? 'outline' : 'default'}
                            size="sm"
                            disabled={isPublishingAction}
                            onClick={() => handlePublishStudents([student], !student.isHallTicketPublished)}
                            className={cn(
                              "h-8 px-2.5 text-xs font-bold gap-1",
                              student.isHallTicketPublished
                                ? "border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                                : "bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white"
                            )}
                            title={student.isHallTicketPublished ? 'Published to Student Portal — click to unpublish' : 'Publish to Student Portal'}
                          >
                            {student.isHallTicketPublished ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>Unpublish</span>
                              </>
                            ) : (
                              <>
                                <Globe className="w-3.5 h-3.5" />
                                <span>Publish</span>
                              </>
                            )}
                          </Button>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewStudent(student)}
                            className="h-8 px-2.5 text-xs text-indigo-700 hover:text-indigo-900 hover:bg-indigo-50 font-bold gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleDownloadSinglePdf(student)}
                            disabled={isDownloading}
                            className="h-8 px-2.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1 shadow-xs cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Download All (.ZIP) Export Bar */}
      {filteredStudents.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 font-medium">
            <span className="font-bold text-slate-900 dark:text-white">
              Bulk ZIP Export ({selectedStudentIds.size > 0 ? selectedStudentIds.size : filteredStudents.length} Students)
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Exports individual Hall Ticket PDFs named by Roll Number (e.g. 1A01.pdf, 1G21.pdf) inside a single .zip archive.
            </span>
          </div>

          <Button
            type="button"
            onClick={handleDownloadAllZip}
            disabled={isZipDownloading}
            className="h-10 px-5 rounded-xl text-xs font-bold bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white gap-2 shadow-sm w-full sm:w-auto"
          >
            {isZipDownloading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{zipProgress || 'Bundling ZIP...'}</span>
              </>
            ) : (
              <>
                <FileArchive className="w-4 h-4" />
                <span>Download All (.ZIP)</span>
              </>
            )}
          </Button>
        </div>
      )}

      {/* 4. Live Admit Card Preview Modal */}
      {previewStudent && (
        <Dialog open={!!previewStudent} onOpenChange={(open) => !open && setPreviewStudent(null)}>
          <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
            <DialogHeader className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Ticket className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    Official Hall Ticket / Admit Card Preview
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Rendered A4 Board Examination Admit Card preview for {previewStudent.name} ({previewStudent.registerNumber})
                  </DialogDescription>
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleDownloadSinglePdf(previewStudent)}
                  disabled={isDownloading}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5 shadow-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </Button>
              </div>
            </DialogHeader>

            {/* Print-Ready Strict Black & White Hall Ticket Sheet */}
            <div className="mt-4 bg-white border-2 border-black rounded-xl p-6 sm:p-8 shadow-inner space-y-5 text-black font-sans">
              {/* Institutional Header */}
              <div className="text-center space-y-1 border-b-2 border-black pb-3.5">
                <div className="text-lg sm:text-xl font-black uppercase tracking-wider text-black">
                  {institutionName}
                </div>
                <div className="inline-block bg-black text-white px-4 py-0.5 rounded-full font-black text-xs uppercase tracking-widest">
                  HALL TICKET / ADMIT CARD
                </div>
                <div className="text-xs font-bold text-black uppercase pt-0.5">
                  {examDisplayName}
                </div>
              </div>

              {/* Compact 3-Column Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-2 gap-x-3 border border-neutral-400 rounded-lg p-3 bg-white text-xs">
                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Candidate Name</div>
                  <div className="font-black text-black truncate">{previewStudent.name}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Register No</div>
                  <div className="font-mono font-black text-black truncate">{previewStudent.registerNumber}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">SATS ID</div>
                  <div className="font-mono font-bold text-black truncate">{previewStudent.satsNumber?.trim() || 'NA'}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Father's Name</div>
                  <div className="font-semibold text-black truncate">{previewStudent.fatherName?.trim() || 'NA'}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Class / Stream</div>
                  <div className="font-bold text-black truncate">{previewStudent.className} • {previewStudent.stream}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Gender</div>
                  <div className="font-semibold text-black truncate">{previewStudent.gender?.trim() || 'NA'}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Combination</div>
                  <div className="font-bold text-black truncate">{formatShortCombination(previewStudent.combination)}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Language</div>
                  <div className="font-semibold text-black truncate">{previewStudent.language?.trim() || 'NA'}</div>
                </div>

                <div>
                  <div className="text-[9px] font-bold uppercase text-neutral-600">Date of Birth</div>
                  <div className="font-semibold text-black truncate">{formatDobToDDMMYYYY(previewStudent.dob, '—')}</div>
                </div>
              </div>

              {/* Two-Column Body Split: Left (~76%) Schedule & Instructions, Right (~24%) Photo & Signatures */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                {/* Left Panel: Schedule + Instructions */}
                <div className="md:col-span-9 flex flex-col justify-between space-y-2.5">
                  <div className="space-y-1.5 flex-1 flex flex-col">
                    <div className="text-[11px] font-black uppercase tracking-wider text-black">
                      Schedule of Examinations
                    </div>
                    <div className="border border-neutral-400 rounded-lg overflow-hidden flex-1">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-neutral-100 text-black font-bold border-b border-neutral-400 text-[10px] uppercase">
                          <tr>
                            <th className="py-2.5 px-1.5 w-7 text-center border-r border-neutral-300">#</th>
                            <th className="py-2.5 px-2 border-r border-neutral-300">Date</th>
                            <th className="py-2.5 px-2 border-r border-neutral-300">Day</th>
                            <th className="py-2.5 px-2 border-r border-neutral-300">Subject Name and Code</th>
                            <th className="py-2.5 px-2 border-r border-neutral-300">Examination Timing</th>
                            <th className="py-2.5 px-2 border-r border-neutral-300 text-center">Room No.</th>
                            <th className="py-2.5 px-3 min-w-[112px] text-center">Invig. Sign</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-300 text-[11px]">
                          {getStudentTimetableSchedule(previewStudent, currentTimetable).map((item, i) => {
                            const roomAlloc = resolveStudentExamRoomAllocationParts(
                              previewStudent.registerNumber,
                              item,
                              allocations,
                              examDisplayName,
                              user?.id
                            );
                            return (
                              <tr key={i} className="bg-white">
                                <td className="py-2.5 px-1.5 text-center font-bold text-black border-r border-neutral-300">{i + 1}</td>
                                <td className="py-2.5 px-2 font-bold text-black whitespace-nowrap border-r border-neutral-300">{item.date || 'NA'}</td>
                                <td className="py-2.5 px-2 font-medium text-black whitespace-nowrap border-r border-neutral-300">{item.day || 'NA'}</td>
                                <td className="py-2.5 px-2 font-bold text-black border-r border-neutral-300">
                                  {formatSubjectNameWithCode(item.subjectName, item.subjectCode)}
                                </td>
                                <td className="py-2.5 px-2 font-semibold text-black whitespace-nowrap border-r border-neutral-300">{item.timing}</td>
                                <td className="py-2 px-2 text-center border-r border-neutral-300 leading-tight">
                                  {roomAlloc ? (
                                    <div className="flex flex-col items-center justify-center">
                                      <span className="font-bold text-black">{roomAlloc.roomNo}</span>
                                      <span className="text-[10px] font-semibold text-neutral-700 whitespace-nowrap">{roomAlloc.seatLabel}</span>
                                    </div>
                                  ) : (
                                    <span className="text-neutral-500 font-semibold">—</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 min-w-[112px] text-center text-neutral-400">____________</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Compact Instructions (Strict B&W, tightly fitted) */}
                  <div className="border border-neutral-400 bg-white rounded-lg px-2.5 py-2 space-y-0.5 text-[9.5px] text-black shrink-0">
                    <div className="font-bold text-black uppercase text-[8.5px] tracking-wide">
                      Important Instructions to Candidate:
                    </div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-[9px] leading-tight text-neutral-800">
                      <li>Candidates must bring this Hall Ticket and College ID Card to every examination session.</li>
                      <li>Candidates should occupy their allotted seats at least 15 minutes prior to the commencement of the exam.</li>
                      <li>No candidate will be allowed into the examination hall 30 minutes after the scheduled start time.</li>
                      <li>Electronic gadgets including mobile phones, smartwatches, and programmable calculators are strictly prohibited.</li>
                      <li>Candidates must enter their Register Number and Answer Booklet Serial Number correctly on the attendance sheet.</li>
                    </ol>
                  </div>
                </div>

                {/* Right Panel: Photo + Candidate's Signature (top), wide gap, Principal (bottom) */}
                <div className="md:col-span-3 flex flex-col justify-between border border-neutral-400 rounded-lg p-3 bg-white text-center">
                  <div className="space-y-6">
                    <div className="flex flex-col items-center justify-center border-2 border-dashed border-neutral-400 rounded p-2 bg-white min-h-[125px]">
                      {isValidStudentPhotoUrl(previewStudent.photoUrl) ? (
                        <img
                          src={withCacheBuster(previewStudent.photoUrl!, previewStudent.photoUpdatedAt || previewStudent.updatedAt)}
                          alt={previewStudent.name}
                          className="w-24 h-28 object-cover rounded grayscale"
                        />
                      ) : (
                        <div className="space-y-1">
                          <div className="w-12 h-12 rounded-full bg-neutral-100 border border-neutral-400 text-black flex items-center justify-center font-bold text-lg mx-auto">
                            {getInvigilatorInitial(previewStudent.name)}
                          </div>
                          <div className="text-[8.5px] font-bold uppercase text-neutral-600 leading-tight">
                            Affix Recent Passport Photo & Attest
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1 text-[10px] pt-2">
                      <div className="border-t border-black w-full" />
                      <div className="font-bold text-black">Candidate's Signature</div>
                    </div>
                  </div>

                  <div className="space-y-0.5 pt-14 text-[10px]">
                    <div className="border-t border-black w-full" />
                    <div className="font-bold text-black">
                      {signatory?.designation?.trim() || 'Principal'}
                    </div>
                    <div className="text-[9.5px] text-neutral-800 font-medium">
                      {signatory?.name?.trim() || 'Prof. Prashanth R'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreviewStudent(null)}
                className="text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Close Preview
              </Button>
              <Button
                type="button"
                onClick={() => handleDownloadSinglePdf(previewStudent)}
                disabled={isDownloading}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download This Hall Ticket (PDF)
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete All Confirmation Alert */}
      <AlertDialog
        open={isDeleteAllOpen}
        onOpenChange={(open) => {
          if (!isDeletingAll) setIsDeleteAllOpen(open);
        }}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <AlertDialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <AlertDialogTitle className="font-headline text-lg font-bold text-slate-900 dark:text-white">
                Delete All Student Records?
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently delete all <strong>{students.length}</strong> student records from the Student Directory and backend database. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isDeletingAll}
              className="text-xs h-9 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteAll}
              disabled={isDeletingAll}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-9 gap-1.5"
            >
              {isDeletingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete All ({students.length})</span>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
