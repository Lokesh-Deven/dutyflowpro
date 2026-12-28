"use client";

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from '@/components/ui/table';
import {
  ClipboardCheck,
  Download,
  Printer,
  Search,
  Building2,
  Calendar,
  Clock,
  DoorOpen,
  Users,
  Layers,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  FileText,
  Tag,
  ChevronDown,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';
import { useStudentSeating } from '@/lib/student-seating-context';
import { SeatingAllocationRecord } from '@/lib/student-seating-types';
import { useAllotment } from '@/lib/allotment-context';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/hooks/use-toast';
import {
  generateQuestionPaperDistribution,
  createSampleSeatingAllocation,
  QuestionPaperDistributionResult,
} from '@/lib/question-paper-distribution-service';
import {
  generateQuestionPaperDistributionPdf,
  generateAllQuestionPaperDistributionsPdf,
} from '@/lib/question-paper-distribution-pdf';
import {
  generateQuestionPaperLabelsPdf,
  generateAllQuestionPaperLabelsPdf,
} from '@/lib/question-paper-labels-pdf';
import { formatAppDate, formatAppDateWithDay, formatTimingRange12Hour, parseAppDate } from '@/lib/date-utils';
import { cn } from '@/lib/utils';

interface QuestionPaperDistributionViewProps {
  isDialog?: boolean;
  onClose?: () => void;
}

/**
 * Parses a 12-hour or 24-hour time string into minutes from midnight (0-1439).
 * Supports formats like "09:30 AM", "9:30 AM", "2:00 PM", "14:30", "09.30 AM".
 */
function parseTimeToMinutes(timeStr?: string): number {
  if (!timeStr) return 0;
  const match = timeStr.trim().match(/(\d{1,2})[:.](\d{2})(?:\s*([AaPp][Mm]))?/);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3]?.toUpperCase();

  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

/**
 * Computes an exact sortable timestamp for an allocation using its examination date and start time.
 * Chronologically sorts by exam date first (earliest date first) and exam start time second (earliest time first).
 */
function getAllocationSortTimestamp(alloc: SeatingAllocationRecord): number {
  const dateObj = parseAppDate(alloc.examination?.date) || (alloc.createdAt ? new Date(alloc.createdAt) : null);
  if (!dateObj || isNaN(dateObj.getTime())) {
    return Number.MAX_SAFE_INTEGER;
  }

  // Construct pure date in local timezone to avoid timezone offset shifts
  const ts = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 0, 0, 0, 0);

  const startMinutes = parseTimeToMinutes(alloc.examination?.startTime);
  ts.setMinutes(startMinutes);

  return ts.getTime();
}

export function QuestionPaperDistributionView({
  isDialog = false,
  onClose,
}: QuestionPaperDistributionViewProps) {
  const { toast } = useToast();
  const { user, profile } = useAuth();
  const { signatory, pdfPaletteId } = useAllotment();
  const { allocations, activeAllocation, setActiveAllocation, saveAllocation } = useStudentSeating();

  const [selectedAllocationId, setSelectedAllocationId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('all');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [isExportingLabels, setIsExportingLabels] = useState<boolean>(false);
  const [isExportingAllPdfs, setIsExportingAllPdfs] = useState<boolean>(false);
  const [isExportingAllLabels, setIsExportingAllLabels] = useState<boolean>(false);
  // All examination segments start collapsed by default on initial page load
  const [expandedExamKeys, setExpandedExamKeys] = useState<Record<string, boolean>>({});

  const toggleExamGroup = (key: string) => {
    setExpandedExamKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleExpandAllExams = () => {
    const next: Record<string, boolean> = {};
    groupedAllocationsByExam.forEach((group) => {
      next[group.key] = true;
    });
    setExpandedExamKeys(next);
  };

  const handleCollapseAllExams = () => {
    setExpandedExamKeys({});
  };

  const institutionName =
    (profile?.institution_name && profile.institution_name !== 'Guest Profile'
      ? profile.institution_name
      : null) ||
    (user?.user_metadata?.institution_name as string) ||
    'Institution Name';

  // Chronologically sort all available allocations: exam date first (earliest first), exam time second (earliest first)
  const sortedAllocations = useMemo(() => {
    return [...allocations].sort((a, b) => {
      const tsA = getAllocationSortTimestamp(a);
      const tsB = getAllocationSortTimestamp(b);
      if (tsA !== tsB) {
        return tsA - tsB;
      }
      const endA = parseTimeToMinutes(a.examination?.endTime);
      const endB = parseTimeToMinutes(b.examination?.endTime);
      if (endA !== endB) {
        return endA - endB;
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [allocations]);

  // Group sortedAllocations strictly by Examination Title (most recent / active exam first)
  // Sessions inside each group are sorted chronologically by date & start time with S1–S3 per day scoped to that exam.
  const groupedAllocationsByExam = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        examTitle: string;
        latestTimestamp: number;
        allocations: SeatingAllocationRecord[];
        sessionTags: Record<string, string>;
      }
    >();

    for (const alloc of sortedAllocations) {
      const rawTitle = (alloc.examination?.examName || alloc.name || 'Examination').trim();
      const key = rawTitle.toLowerCase().replace(/\s+/g, ' ');
      const ts = getAllocationSortTimestamp(alloc);
      const createdTs = alloc.createdAt ? new Date(alloc.createdAt).getTime() : 0;
      const recencyTs = Math.max(ts === Number.MAX_SAFE_INTEGER ? 0 : ts, isNaN(createdTs) ? 0 : createdTs);

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          examTitle: rawTitle,
          latestTimestamp: recencyTs,
          allocations: [],
          sessionTags: {},
        });
      }
      const g = groups.get(key)!;
      g.allocations.push(alloc);
      if (recencyTs > g.latestTimestamp) {
        g.latestTimestamp = recencyTs;
      }
    }

    const result = Array.from(groups.values()).map((g) => {
      g.allocations.sort((a, b) => {
        const tsA = getAllocationSortTimestamp(a);
        const tsB = getAllocationSortTimestamp(b);
        if (tsA !== tsB) return tsA - tsB;
        const endA = parseTimeToMinutes(a.examination?.endTime);
        const endB = parseTimeToMinutes(b.examination?.endTime);
        if (endA !== endB) return endA - endB;
        return (a.name || '').localeCompare(b.name || '');
      });

      const countsByDate: Record<string, number> = {};
      for (const alloc of g.allocations) {
        const dateKey = alloc.examination?.date ? formatAppDate(alloc.examination.date) : 'No Date';
        const nextNum = (countsByDate[dateKey] || 0) + 1;
        countsByDate[dateKey] = nextNum;
        g.sessionTags[alloc.id] = `S${nextNum}`;
      }
      return g;
    });

    result.sort((a, b) => {
      const aHasActive = activeAllocation && a.allocations.some((x) => x.id === activeAllocation.id) ? 1 : 0;
      const bHasActive = activeAllocation && b.allocations.some((x) => x.id === activeAllocation.id) ? 1 : 0;
      if (aHasActive !== bHasActive) return bHasActive - aHasActive;
      return b.latestTimestamp - a.latestTimestamp;
    });

    return result;
  }, [sortedAllocations, activeAllocation]);

  // Per-day chronological session code (S1, S2, S3...) scoped within each examination group
  const sessionTagByAllocId = useMemo(() => {
    const tagMap: Record<string, string> = {};
    for (const g of groupedAllocationsByExam) {
      Object.assign(tagMap, g.sessionTags);
    }
    return tagMap;
  }, [groupedAllocationsByExam]);

  // Determine current active allocation to use
  const currentAllocation = useMemo(() => {
    if (selectedAllocationId) {
      const found = sortedAllocations.find((a) => a.id === selectedAllocationId);
      if (found) return found;
    }
    if (activeAllocation) {
      const found = sortedAllocations.find((a) => a.id === activeAllocation.id);
      if (found) return found;
    }
    if (sortedAllocations.length > 0) return sortedAllocations[0];
    return null;
  }, [sortedAllocations, activeAllocation, selectedAllocationId]);

  // Compute question paper distribution result
  const distributionResult: QuestionPaperDistributionResult | null = useMemo(() => {
    if (!currentAllocation) return null;
    return generateQuestionPaperDistribution(currentAllocation, institutionName);
  }, [currentAllocation, institutionName]);

  // Filtered rooms based on search and subject dropdown
  const filteredRooms = useMemo(() => {
    if (!distributionResult) return [];

    return distributionResult.rooms.filter((room) => {
      // Room search filter
      const matchesSearch =
        !searchQuery.trim() ||
        room.roomNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        room.cleanRoomNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        room.items.some((item) =>
          item.subjectName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.section.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.regNoFrom.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.regNoTo.toLowerCase().includes(searchQuery.toLowerCase())
        );

      // Subject filter
      const matchesSubject =
        selectedSubjectFilter === 'all' ||
        room.items.some(
          (item) => item.subjectName.toLowerCase() === selectedSubjectFilter.toLowerCase()
        );

      return matchesSearch && matchesSubject;
    });
  }, [distributionResult, searchQuery, selectedSubjectFilter]);

  // Handle loading sample distribution
  const handleLoadSample = () => {
    const sample = createSampleSeatingAllocation(institutionName, 'Midterm Examination 2026');
    saveAllocation(sample);
    setActiveAllocation(sample);
    setSelectedAllocationId(sample.id);
    toast({
      title: 'Sample Allocation Loaded',
      description: 'Loaded question paper distribution data for Rooms 101, 102, 105, 106, and 112 (multi-section & multi-subject).',
    });
  };

  // Handle PDF Download
  const handleDownloadPdf = async () => {
    if (!distributionResult) return;
    try {
      setIsExportingPdf(true);
      await generateQuestionPaperDistributionPdf({
        data: distributionResult,
        signatory,
        paletteId: pdfPaletteId,
      });
      toast({
        title: 'PDF Exported Successfully',
        description: 'Question Paper Distribution list has been downloaded.',
      });
    } catch (err) {
      console.error('Error generating PDF:', err);
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: 'Failed to generate PDF document. Please try again.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Handle Labels PDF Download (10 labels per A4 page: 2 cols × 5 rows)
  const handleDownloadLabels = async () => {
    if (!distributionResult) return;
    try {
      setIsExportingLabels(true);
      await generateQuestionPaperLabelsPdf(distributionResult);
      toast({
        title: 'Room Labels PDF Downloaded',
        description: `Generated ${distributionResult.rooms.length} print-ready room label(s) (10 per A4 page).`,
      });
    } catch (err: any) {
      console.error('Error generating labels PDF:', err);
      toast({
        variant: 'destructive',
        title: 'Labels Export Failed',
        description: err?.message || 'Failed to generate room labels PDF. Please try again.',
      });
    } finally {
      setIsExportingLabels(false);
    }
  };

  // Resolve chronologically sorted sessions for the active examination group
  const activeExamGroupSessions = useMemo(() => {
    if (!currentAllocation) {
      return groupedAllocationsByExam[0]?.allocations || [];
    }
    const found = groupedAllocationsByExam.find((g) =>
      g.allocations.some((a) => a.id === currentAllocation.id)
    );
    return found?.allocations || sortedAllocations;
  }, [currentAllocation, groupedAllocationsByExam, sortedAllocations]);

  // Handle Combined Multi-Session Distribution PDF Download
  const handleDownloadAllPdfs = async () => {
    if (activeExamGroupSessions.length === 0) return;
    try {
      setIsExportingAllPdfs(true);
      const sessionResults = activeExamGroupSessions.map((alloc) =>
        generateQuestionPaperDistribution(alloc, institutionName)
      );
      await generateAllQuestionPaperDistributionsPdf({
        sessions: sessionResults,
        examinationName: currentAllocation?.examination?.examName || currentAllocation?.name,
        signatory,
        paletteId: pdfPaletteId,
      });
      toast({
        title: 'All Session PDFs Downloaded',
        description: `Combined ${sessionResults.length} session(s) into one unified PDF.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Bulk PDF Export Failed',
        description: err?.message || 'Failed to generate combined PDF.',
      });
    } finally {
      setIsExportingAllPdfs(false);
    }
  };

  // Handle Combined Multi-Session Room Labels PDF Download
  const handleDownloadAllLabels = async () => {
    if (activeExamGroupSessions.length === 0) return;
    try {
      setIsExportingAllLabels(true);
      const sessionResults = activeExamGroupSessions.map((alloc) =>
        generateQuestionPaperDistribution(alloc, institutionName)
      );
      await generateAllQuestionPaperLabelsPdf(
        sessionResults,
        currentAllocation?.examination?.examName || currentAllocation?.name
      );
      toast({
        title: 'All Session Labels Downloaded',
        description: `Combined room labels for ${sessionResults.length} session(s), each starting on a fresh A4 page.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Bulk Labels Export Failed',
        description: err?.message || 'Failed to generate combined labels PDF.',
      });
    } finally {
      setIsExportingAllLabels(false);
    }
  };

  // Handle Print
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className={cn("space-y-6", !isDialog && "pb-12")}>
      {/* Print-Only Stylesheet: Prints ONLY the downloadable PDF sheet content */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          html,
          body {
            background: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          header,
          nav,
          aside,
          .sidebar-container,
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Top Banner Card / Header Board (Hidden in Print) */}
      <div className="print:hidden rounded-2xl bg-[#151241] bg-gradient-to-r from-[#151241] via-[#1f195e] to-[#2e2478] text-white p-6 sm:p-7 shadow-xl border border-[#2b2272] relative overflow-hidden">
        {/* Subtle Decorative Glow Orbs */}
        <div className="absolute -right-20 -top-20 w-72 h-72 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-72 h-72 bg-sky-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center text-white ring-1 ring-white/20 shrink-0 shadow-inner">
              <ClipboardCheck className="h-6 w-6 text-sky-300" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black font-headline tracking-tight text-white">
                Question Paper Distribution
              </h1>
            </div>
          </div>

          {/* Action Buttons (Single & Bulk PDF + Labels; Print removed) */}
          {distributionResult && (
            <div className="flex flex-wrap items-center gap-2 self-start md:self-center shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf}
                className="bg-white/15 hover:bg-white/25 text-white border-white/30 text-xs font-semibold rounded-xl h-9 px-3.5 shadow-sm transition-all cursor-pointer"
              >
                <Download className="h-4 w-4 mr-1.5 text-sky-300" />
                <span>{isExportingPdf ? 'Exporting...' : 'Download PDF'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadLabels}
                disabled={isExportingLabels}
                className="bg-white/15 hover:bg-white/25 text-white border-white/30 text-xs font-semibold rounded-xl h-9 px-3.5 shadow-sm transition-all cursor-pointer"
              >
                <Tag className="h-4 w-4 mr-1.5 text-amber-300" />
                <span>{isExportingLabels ? 'Exporting...' : 'Download Labels'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadAllPdfs}
                disabled={isExportingAllPdfs}
                className="bg-sky-500/25 hover:bg-sky-500/35 text-white border-sky-300/40 text-xs font-bold rounded-xl h-9 px-3.5 shadow-sm transition-all cursor-pointer"
              >
                <FileText className="h-4 w-4 mr-1.5 text-sky-200" />
                <span>{isExportingAllPdfs ? 'Exporting...' : 'Download All PDFs'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadAllLabels}
                disabled={isExportingAllLabels}
                className="bg-amber-500/25 hover:bg-amber-500/35 text-white border-amber-300/40 text-xs font-bold rounded-xl h-9 px-3.5 shadow-sm transition-all cursor-pointer"
              >
                <Tag className="h-4 w-4 mr-1.5 text-amber-200" />
                <span>{isExportingAllLabels ? 'Exporting...' : 'Download All Labels'}</span>
              </Button>
            </div>
          )}
        </div>

        {/* Institutional Examination Notice Board */}
        {distributionResult && (
          <div className="relative z-10 mt-5 pt-4 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/10 rounded-xl p-3.5 sm:p-4 backdrop-blur-sm border border-white/15 shadow-sm">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-white font-black tracking-wide uppercase text-sm sm:text-base font-headline">
                <Building2 className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{distributionResult.institutionName}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-indigo-100">
                <span className="font-bold text-white/95 text-xs sm:text-sm">
                  {distributionResult.examinationName}
                </span>
                <span className="text-white/40">•</span>
                <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  {formatAppDateWithDay(distributionResult.date, distributionResult.date || 'No Date')}
                </span>
                {distributionResult.startTime && (
                  <>
                    <span className="text-white/40">•</span>
                    <span className="flex items-center gap-1.5 text-sky-300 font-semibold">
                      <Clock className="w-3.5 h-3.5 text-sky-400" />
                      {formatTimingRange12Hour(distributionResult.startTime, distributionResult.endTime, '–')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Examination Session Selector Grid (5 per row) */}
        <div className="relative z-10 mt-4 pt-3.5 border-t border-white/15 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5 font-headline">
                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                Select Examination Session ({sortedAllocations.length})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {groupedAllocationsByExam.length > 0 && (
                <div className="inline-flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleExpandAllExams}
                    className="h-7 px-2.5 text-[11px] font-bold rounded-lg bg-white/10 hover:bg-white/20 text-white border-white/25 hover:border-white/40 gap-1 cursor-pointer transition-colors"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5 text-sky-300" />
                    <span>Expand All</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCollapseAllExams}
                    className="h-7 px-2.5 text-[11px] font-bold rounded-lg bg-white/10 hover:bg-white/20 text-white border-white/25 hover:border-white/40 gap-1 cursor-pointer transition-colors"
                  >
                    <ChevronsDownUp className="w-3.5 h-3.5 text-indigo-200" />
                    <span>Collapse All</span>
                  </Button>
                </div>
              )}
              <span className="hidden sm:flex items-center gap-1 text-[11px] text-emerald-300 font-semibold ml-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Live Synced
              </span>
            </div>
          </div>

          {groupedAllocationsByExam.length > 0 ? (
            <div className="space-y-3">
              {groupedAllocationsByExam.map((group) => {
                const isExpanded = Boolean(expandedExamKeys[group.key]);
                return (
                <div
                  key={group.key}
                  className="rounded-2xl bg-black/20 border border-white/20 overflow-hidden shadow-inner transition-colors"
                >
                  {/* Collapsible Examination Title Header */}
                  <button
                    type="button"
                    onClick={() => toggleExamGroup(group.key)}
                    aria-expanded={isExpanded}
                    className={cn(
                      "w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors cursor-pointer hover:bg-white/5",
                      isExpanded && "border-b border-white/15 bg-white/[0.03]"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-7 w-7 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                        <FileText className="w-3.5 h-3.5 text-sky-300" />
                      </div>
                      <h2 className="font-headline font-black text-sm sm:text-base tracking-wide text-white uppercase leading-snug break-words">
                        {group.examTitle}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                      <Badge
                        variant="outline"
                        className="bg-white/10 text-sky-200 border-white/25 text-[10.5px] font-bold px-2.5 py-0.5"
                      >
                        {group.allocations.length} {group.allocations.length === 1 ? 'Session' : 'Sessions'}
                      </Badge>
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 border border-white/20 text-white">
                        <ChevronDown
                          className={cn(
                            "w-4 h-4 transition-transform duration-200",
                            isExpanded ? "rotate-180 text-sky-300" : "rotate-0 text-indigo-200"
                          )}
                        />
                      </span>
                    </div>
                  </button>

                  {/* 5-per-row session buttons strictly isolated to this examination */}
                  {isExpanded && (
                  <div className="p-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
                    {group.allocations.map((alloc) => {
                      const isSelected = currentAllocation?.id === alloc.id;
                      const examDate = alloc.examination?.date;
                      const dateDisplay = examDate ? formatAppDate(examDate) : 'No Date';

                      const subjectNames =
                        alloc.subjectStats && alloc.subjectStats.length > 0
                          ? alloc.subjectStats.map((s) => s.subjectName).join(', ')
                          : alloc.examination?.examName || alloc.name || 'Examination';

                      let timingStr = '';
                      if (alloc.examination?.startTime && alloc.examination?.endTime) {
                        timingStr = formatTimingRange12Hour(alloc.examination.startTime, alloc.examination.endTime, '–');
                      } else if (alloc.examination?.startTime) {
                        timingStr = alloc.examination.startTime;
                      } else {
                        timingStr = 'Session Exam';
                      }

                      const totalPapers =
                        alloc.summary?.totalStudents ??
                        (alloc.subjectStats?.reduce((sum, s) => sum + (s.allocatedCount || s.totalStudents || 0), 0) ?? 0);

                      return (
                        <button
                          key={alloc.id}
                          type="button"
                          onClick={() => {
                            setSelectedAllocationId(alloc.id);
                            setActiveAllocation(alloc);
                          }}
                          className={cn(
                            "text-left p-2.5 rounded-xl border transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-1.5 min-w-0 shadow-xs group",
                            isSelected
                              ? "bg-white text-slate-900 border-2 border-sky-400 shadow-md ring-2 ring-sky-400/40"
                              : "bg-white/10 hover:bg-white/15 text-white border-white/20 hover:border-white/40"
                          )}
                        >
                          {/* Top Accent Strip */}
                          <div
                            className={cn(
                              "absolute top-0 left-0 right-0 h-1",
                              isSelected ? "bg-sky-500" : "bg-white/20 group-hover:bg-white/40"
                            )}
                          />

                          {/* Row 1: Date & Session Tag + Papers Count Badge */}
                          <div className="flex items-start justify-between gap-1.5 pt-0.5">
                            <span
                              className={cn(
                                "text-[11px] font-bold flex items-center gap-1 min-w-0",
                                isSelected ? "text-indigo-700" : "text-sky-300"
                              )}
                            >
                              <Calendar className="w-3 h-3 shrink-0" />
                              <span className="truncate">{dateDisplay}</span>
                              <span className={cn("shrink-0", isSelected ? "text-slate-400" : "text-white/40")}>•</span>
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9.5px] font-extrabold leading-none shrink-0 border",
                                  isSelected
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                    : "bg-white/15 text-white border-white/25"
                                )}
                              >
                                {sessionTagByAllocId[alloc.id] || 'S1'}
                              </span>
                            </span>

                            <Badge
                              variant={isSelected ? "default" : "outline"}
                              className={cn(
                                "h-4 text-[9.5px] font-bold px-1.5 shrink-0 shadow-3xs",
                                isSelected
                                  ? "bg-emerald-600 text-white border-transparent"
                                  : "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
                              )}
                            >
                              {totalPapers} Papers
                            </Badge>
                          </div>

                          {/* Row 2: Subject Title */}
                          <div
                            className={cn(
                              "font-headline font-bold text-xs truncate leading-snug",
                              isSelected ? "text-slate-900" : "text-white"
                            )}
                            title={subjectNames}
                          >
                            {subjectNames}
                          </div>

                          {/* Row 3: Timings */}
                          <div
                            className={cn(
                              "flex items-center gap-1 text-[10px] font-medium truncate pt-1 border-t",
                              isSelected
                                ? "text-slate-500 border-slate-100"
                                : "text-indigo-200/80 border-white/10"
                            )}
                          >
                            <Clock className="w-2.5 h-2.5 shrink-0 opacity-80" />
                            <span className="truncate">{timingStr}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  </div>
                  )}
                </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 rounded-xl bg-white/10 border border-white/15">
              <span className="text-xs text-indigo-200">
                No saved seating allocations found. Generate a seating allocation or load demonstration data.
              </span>
              <Button
                type="button"
                size="sm"
                onClick={handleLoadSample}
                className="h-8 bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30 text-xs rounded-xl font-medium cursor-pointer shadow-sm transition-all shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-300" />
                Load Sample Allocation
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      {!distributionResult ? (
        /* Empty State: No Allocation Yet */
        <Card className="rounded-2xl border-dashed border-2 border-slate-300 dark:border-slate-800 p-8 sm:p-14 text-center max-w-xl mx-auto my-6 space-y-5 bg-white dark:bg-slate-900 shadow-sm">
          <div className="h-16 w-16 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-[#6342e8] flex items-center justify-center mx-auto shadow-xs">
            <ClipboardCheck className="h-8 w-8" />
          </div>
          <div className="space-y-2">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              No Seating Allocation Available Yet
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Question paper distribution is calculated automatically once student roll numbers are allocated to physical rooms and benches.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              onClick={handleLoadSample}
              className="bg-[#6342e8] hover:bg-[#5232d6] text-white text-xs font-semibold rounded-xl h-10 px-5 shadow-xs flex items-center gap-2 w-full sm:w-auto"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>Load Demonstration Distribution</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              asChild
              className="text-xs font-semibold rounded-xl h-10 px-5 w-full sm:w-auto"
            >
              <Link href="/dashboard/student-seating/seating-allocation" className="flex items-center gap-2">
                <span>Go to Seating Allocation</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-5 print:space-y-4">
          {/* Print-Only PDF Header Banner (Matches Downloadable PDF Export) */}
          <div className="hidden print:block bg-[#1E2A5E] text-white p-4 rounded-md border-b-4 border-sky-400 text-center space-y-1">
            <div className="text-base font-black uppercase tracking-wide">
              {distributionResult.institutionName}
            </div>
            <div className="text-xs font-medium text-indigo-100 uppercase tracking-wider">
              {distributionResult.examinationName} • QUESTION PAPER DISTRIBUTION LIST
            </div>
            <div className="text-xs font-bold text-white">
              Date: {formatAppDateWithDay(distributionResult.date, distributionResult.date || '—')}
              {distributionResult.startTime
                ? `  |  Timings: ${formatTimingRange12Hour(distributionResult.startTime, distributionResult.endTime, '–')}`
                : ''}
            </div>
          </div>

          {/* Top Distribution Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-4 print:gap-3">
            {/* 1. Total Examination Rooms */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <DoorOpen className="h-4 w-4 text-[#6342e8]" />
                <span>Total Examination Rooms</span>
              </div>
              <div className="mt-2 text-3xl font-black font-headline text-slate-900 dark:text-white">
                {distributionResult.totalRooms}
                <span className="text-xs font-normal text-slate-400 ml-2">Rooms</span>
              </div>
            </div>

            {/* 2. Total Students */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Users className="h-4 w-4 text-[#6342e8]" />
                <span>Total Students Allocated</span>
              </div>
              <div className="mt-2 text-3xl font-black font-headline text-slate-900 dark:text-white">
                {distributionResult.totalStudents}
                <span className="text-xs font-normal text-slate-400 ml-2">Candidates</span>
              </div>
            </div>

            {/* 3. Total Question Papers Required */}
            <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-5 shadow-sm bg-gradient-to-br from-emerald-50/60 to-transparent dark:from-emerald-950/20">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-emerald-600" />
                  <span>Total Question Papers Required</span>
                </div>
                <Badge className="bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 text-[10px] px-2 py-0.5 font-bold">
                  1:1 Ratio
                </Badge>
              </div>
              <div className="mt-2 text-3xl font-black font-headline text-emerald-600 dark:text-emerald-400">
                {distributionResult.totalQuestionPapers}
                <span className="text-xs font-normal text-slate-400 ml-2">Papers</span>
              </div>
            </div>
          </div>

          {/* Subject-Wise Question Paper Requirement Box */}
          <Card className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardHeader className="pb-3 pt-5 px-5 sm:px-6">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#6342e8]" />
                  <span>Subject-Wise Question Paper Requirement</span>
                </div>
                <span className="text-xs text-slate-500 font-medium">
                  {distributionResult.subjectRequirements.length} {distributionResult.subjectRequirements.length === 1 ? 'Subject' : 'Subjects'} Scheduled
                </span>
              </div>
            </CardHeader>
            <CardContent className="px-5 sm:px-6 pb-5 pt-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {distributionResult.subjectRequirements.map((sub) => (
                  <div
                    key={sub.subjectName}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between transition-all hover:border-[#6342e8]/40"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {sub.subjectName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {sub.roomCount} {sub.roomCount === 1 ? 'room' : 'rooms'} • {sub.totalStudents} students
                      </div>
                    </div>
                    <Badge className="bg-[#6342e8]/10 text-[#6342e8] dark:text-purple-300 border-[#6342e8]/20 font-black text-xs shrink-0 px-2.5 py-1">
                      {sub.totalQuestionPapers} Papers
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Search & Subject Filter Bar (Hidden in Print) */}
          <div className="print:hidden flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search Room, Subject, Reg No..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-10 text-xs sm:text-sm rounded-xl bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 dark:text-white shadow-sm font-medium"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs text-slate-500 font-semibold shrink-0">Filter Subject:</span>
              <Select
                value={selectedSubjectFilter}
                onValueChange={(val) => setSelectedSubjectFilter(val)}
              >
                <SelectTrigger className="h-10 w-full sm:w-48 text-xs rounded-xl bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 dark:text-white font-medium shadow-sm">
                  <SelectValue placeholder="All Subjects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subjects</SelectItem>
                  {distributionResult.subjectRequirements.map((sub) => (
                    <SelectItem key={sub.subjectName} value={sub.subjectName}>
                      {sub.subjectName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Main Room-Wise Distribution Table */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#f8f9fc] dark:bg-slate-800/60 hover:bg-[#f8f9fc] border-b border-slate-200/80 dark:border-slate-800">
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 w-28">
                    Room
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Subject(s)
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-center w-20">
                    Section
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-center w-36">
                    Register No. From
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-center w-36">
                    Register No. To
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-center w-24">
                    Students
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-right w-44">
                    Question Papers Required
                  </TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 text-right w-48">
                    Total Subject Papers (Room)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRooms.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12 text-xs text-slate-500">
                      No matching rooms or subjects found for &quot;{searchQuery}&quot;.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRooms.map((room) => {
                    const isMultiSubject = room.items.length > 1;

                    return (
                      <React.Fragment key={room.roomNo}>
                        {room.items.map((item, itemIdx) => {
                          const isFirstOfSubject =
                            itemIdx === 0 || room.items[itemIdx - 1].subjectName !== item.subjectName;

                          let subjectSpan = 1;
                          if (isFirstOfSubject) {
                            for (let i = itemIdx + 1; i < room.items.length; i++) {
                              if (room.items[i].subjectName === item.subjectName) {
                                subjectSpan++;
                              } else {
                                break;
                              }
                            }
                          }

                          return (
                            <TableRow
                              key={item.id}
                              className={cn(
                                "transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40",
                                itemIdx === 0 && isMultiSubject && "border-t border-slate-200/90 dark:border-slate-800"
                              )}
                            >
                              {/* Room column */}
                              <TableCell className="align-middle">
                                {itemIdx === 0 ? (
                                  <div className="space-y-1">
                                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                                      {room.roomNo}
                                    </span>
                                    {isMultiSubject && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4.5 bg-purple-50 text-[#6342e8] border-purple-200 block w-fit font-semibold">
                                        {room.items.length} Subjects
                                      </Badge>
                                    )}
                                  </div>
                                ) : null}
                              </TableCell>

                              {/* Subject */}
                              <TableCell className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                                <div className="flex items-center gap-2">
                                  <span className="h-2 w-2 rounded-full bg-[#6342e8]" />
                                  <span>{item.subjectName}</span>
                                </div>
                              </TableCell>

                              {/* Section */}
                              <TableCell className="text-center font-medium text-xs text-slate-600 dark:text-slate-300">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-semibold">
                                  {item.section}
                                </span>
                              </TableCell>

                              {/* Register No. From */}
                              <TableCell className="text-center font-mono font-semibold text-xs text-slate-700 dark:text-slate-300">
                                {item.regNoFrom}
                              </TableCell>

                              {/* Register No. To */}
                              <TableCell className="text-center font-mono font-semibold text-xs text-slate-700 dark:text-slate-300">
                                {item.regNoTo}
                              </TableCell>

                              {/* Students */}
                              <TableCell className="text-center font-bold text-xs text-slate-900 dark:text-white">
                                {item.studentCount}
                              </TableCell>

                              {/* Exact Question Papers Required (Section-level count) */}
                              <TableCell className="text-right">
                                <span className="inline-flex items-center justify-center min-w-10 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  {item.questionPapersRequired}
                                </span>
                              </TableCell>

                              {/* Total Question Papers for this Subject across all sections in this Room (Single entry per subject) */}
                              {isFirstOfSubject ? (
                                <TableCell
                                  rowSpan={subjectSpan}
                                  className="text-right align-middle bg-indigo-50/25 dark:bg-indigo-950/20 border-l border-slate-200/60 dark:border-slate-800/60"
                                >
                                  <div className="flex flex-col items-end justify-center py-1">
                                    <span className="inline-flex items-center justify-center min-w-10 px-2.5 py-1 rounded-full text-xs font-black bg-indigo-100/90 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300/80 dark:border-indigo-800 shadow-2xs">
                                      {item.roomSubjectTotalPapers ?? item.questionPapersRequired}
                                    </span>
                                    {subjectSpan > 1 && (
                                      <span className="text-[9.5px] text-indigo-600 dark:text-indigo-400 font-medium leading-tight mt-1 whitespace-nowrap">
                                        Across {subjectSpan} sections
                                      </span>
                                    )}
                                  </div>
                                </TableCell>
                              ) : null}
                            </TableRow>
                          );
                        })}

                        {/* Subtotal Row for Rooms with Multiple Subjects (e.g. Room 105 or Room 112) */}
                        {isMultiSubject && (
                          <TableRow className="bg-purple-50/40 dark:bg-purple-950/20 border-b-2 border-slate-200 dark:border-slate-800">
                            <TableCell colSpan={5} className="py-2.5 text-right font-bold text-xs text-[#6342e8] dark:text-purple-300 uppercase tracking-wide">
                              {room.roomNo} Total Requirements:
                            </TableCell>
                            <TableCell className="py-2.5 text-center font-bold text-xs text-[#6342e8] dark:text-purple-300">
                              {room.totalStudents}
                            </TableCell>
                            <TableCell className="py-2.5 text-right font-black text-xs text-emerald-700 dark:text-emerald-400">
                              <span className="px-2.5 py-1 rounded-md bg-emerald-100/70 dark:bg-emerald-950 border border-emerald-300/60 dark:border-emerald-800 shadow-sm">
                                {room.totalQuestionPapers} Papers Total
                              </span>
                            </TableCell>
                            <TableCell className="py-2.5 text-right font-black text-xs text-indigo-700 dark:text-indigo-400">
                              <span className="px-2.5 py-1 rounded-md bg-indigo-100/70 dark:bg-indigo-950 border border-indigo-300/60 dark:border-indigo-800 shadow-sm">
                                {room.totalQuestionPapers} Room Total
                              </span>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>

              {/* Grand Total Footer */}
              {filteredRooms.length > 0 && (
                <TableFooter className="bg-[#f8f9fc] dark:bg-slate-800/80 border-t-2 border-slate-300 dark:border-slate-700 font-bold">
                  <TableRow>
                    <TableCell colSpan={5} className="font-extrabold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Grand Total ({filteredRooms.length} {filteredRooms.length === 1 ? 'Room' : 'Rooms'})
                    </TableCell>
                    <TableCell className="text-center font-extrabold text-sm text-[#6342e8] dark:text-purple-300">
                      {filteredRooms.reduce((sum, r) => sum + r.totalStudents, 0)}
                    </TableCell>
                    <TableCell className="text-right font-extrabold text-sm text-emerald-600 dark:text-emerald-400">
                      {filteredRooms.reduce((sum, r) => sum + r.totalQuestionPapers, 0)} Papers
                    </TableCell>
                    <TableCell className="text-right font-extrabold text-sm text-indigo-600 dark:text-indigo-400">
                      {filteredRooms.reduce((sum, r) => sum + r.totalQuestionPapers, 0)} Papers Total
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>

          {/* Print-Only Signatory Footer (Matches Downloadable PDF Export) */}
          <div className="hidden print:flex items-end justify-between pt-8 px-2 text-xs text-slate-800">
            <div className="text-[10px] text-slate-500">
              Generated via DutyFlow • Question Paper Distribution
            </div>
            <div className="text-right space-y-0.5">
              <div className="border-t border-slate-700 pt-1 min-w-[180px] font-bold">
                {signatory?.name || 'Chief Superintendent'}
              </div>
              <div className="text-[10px] text-slate-600">
                {signatory?.designation || 'Examination Authority'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
