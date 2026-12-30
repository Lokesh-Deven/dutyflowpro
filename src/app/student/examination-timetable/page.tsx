'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import {
  PublishedTimetableRecord,
  ExaminationTimetable,
} from '@/lib/examination-timetable-types';
import {
  fetchPublishedTimetables,
  computeDateRange,
} from '@/lib/examination-timetable-service';
import {
  generateExaminationTimetablePdf,
  generateExaminationTimetablePdfBlob,
} from '@/lib/examination-timetable-pdf';
import { supabase } from '@/lib/supabase';
import { StudentPortalShell } from '@/components/student-portal/student-portal-shell';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  CalendarClock,
  Download,
  Eye,
  Calendar,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';

function TimetableContent() {
  const router = useRouter();
  const { toast } = useToast();
  const { session, isAuthenticated, isLoading: authLoading } = useStudentPortal();

  const [timetables, setTimetables] = useState<PublishedTimetableRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [selectedRecord, setSelectedRecord] = useState<PublishedTimetableRecord | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/student/login');
    }
  }, [authLoading, isAuthenticated, router]);

  const loadTimetables = useCallback(async () => {
    if (!session) return;
    setIsLoading(true);
    try {
      const data = await fetchPublishedTimetables(
        session.institutionId,
        session.institutionCode
      );
      const allPublished = data || [];
      const activeOnly = allPublished.filter(
        (d) => d.isActive !== false && d.timetable?.isActive !== false
      );
      // Prefer active published timetables; fall back to all published timetables so none are hidden
      setTimetables(activeOnly.length > 0 ? activeOnly : allPublished);
    } catch (err) {
      console.warn('Failed to load published timetables:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    loadTimetables();

    const channel = supabase
      .channel(`student_tt_${session.institutionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'published_timetables' },
        () => loadTimetables()
      )
      .subscribe();

    const handleRefresh = () => loadTimetables();
    window.addEventListener('dutyflow:active-timetable-changed', handleRefresh);
    window.addEventListener('dutyflow:published-timetables-change', handleRefresh);
    window.addEventListener('dutyflow:student-portal-refreshed', handleRefresh);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('dutyflow:active-timetable-changed', handleRefresh);
      window.removeEventListener('dutyflow:published-timetables-change', handleRefresh);
      window.removeEventListener('dutyflow:student-portal-refreshed', handleRefresh);
    };
  }, [session, loadTimetables]);

  const handleOpenViewer = async (record: PublishedTimetableRecord) => {
    setSelectedRecord(record);
    setIsGeneratingPdf(true);
    try {
      const blob = await generateExaminationTimetablePdfBlob({
        timetable: record.timetable,
      });
      setPdfBlobUrl(URL.createObjectURL(blob));
    } catch (_) {
      toast({
        variant: 'destructive',
        title: 'Preview Error',
        description: 'Could not render PDF preview. Use Download PDF instead.',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleCloseViewer = () => {
    if (pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      setPdfBlobUrl(null);
    }
    setSelectedRecord(null);
  };

  const handleDownloadPdf = async (record?: PublishedTimetableRecord) => {
    const target = record || selectedRecord;
    if (!target) return;
    setIsDownloading(true);
    try {
      await generateExaminationTimetablePdf({ timetable: target.timetable });
      toast({
        title: 'PDF Downloaded',
        description: `Timetable for "${target.examinationName}" downloaded.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: err?.message || 'Could not download timetable PDF.',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  if (authLoading || (!session && isAuthenticated)) {
    return (
      <div className="flex-1 bg-[#0b0f19] flex flex-col items-center justify-center p-6">
        <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mb-2" />
        <p className="text-xs font-medium text-slate-400">Loading Examination Timetable...</p>
      </div>
    );
  }

  if (!isAuthenticated || !session) return null;

  return (
    <StudentPortalShell
      onRefresh={async () => {
        setIsRefreshing(true);
        await loadTimetables();
      }}
      isExternalRefreshing={isRefreshing}
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="font-headline text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Examination Timetable</span>
          </h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Live schedule synced from Supabase</p>
        </div>
        <Badge
          variant="outline"
          className="text-[10px] font-bold text-indigo-300 bg-indigo-950/60 border-indigo-800 shrink-0"
        >
          {timetables.length} Active
        </Badge>
      </div>

      {isLoading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Fetching published timetables...</p>
        </div>
      ) : timetables.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-950/60 text-indigo-400 border border-indigo-800/60 flex items-center justify-center mx-auto">
            <CalendarClock className="w-5 h-5" />
          </div>
          <h3 className="font-headline font-bold text-sm text-white">
            No Timetable Published Yet
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Once your institution updates the Student Portal with an examination timetable, it will appear here in real time.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setIsRefreshing(true);
              loadTimetables();
            }}
            className="text-xs h-8 font-bold text-indigo-300 border-indigo-800 bg-slate-800/60 hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Check Again
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {timetables.map((record) => {
            const tt = record.timetable || ({} as ExaminationTimetable);
            const dateRange = computeDateRange(tt.rows || []);
            const sessionsCount = tt.rows?.length || 0;
            const classesCount = tt.classes?.length || 1;

            return (
              <Card
                key={record.id}
                className="bg-white dark:bg-[#141414] border-[1.5px] border-slate-300 dark:border-slate-600 rounded-2xl overflow-hidden shadow-2xs transition-colors cursor-pointer"
                onClick={() => handleOpenViewer(record)}
              >
                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <Badge className="bg-emerald-950/80 text-emerald-300 border-emerald-800 font-bold text-[9.5px] px-1.5 py-0.5 gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Live
                    </Badge>
                  </div>

                  <div className="space-y-0.5">
                    <h4 className="font-headline font-black text-sm text-slate-900 dark:text-white leading-snug break-words">
                      {record.examinationName || 'Official Examination Timetable'}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {record.institutionName || session.institutionName}
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-[#1C1C1C] rounded-xl p-2.5 border border-slate-200 dark:border-slate-700/80 space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span className="truncate">{dateRange}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <span><strong className="text-slate-800 dark:text-slate-200">{sessionsCount}</strong> Dates</span>
                      <span>&bull;</span>
                      <span><strong className="text-slate-800 dark:text-slate-200">{classesCount}</strong> {classesCount === 1 ? 'Class' : 'Classes'}</span>
                    </div>
                  </div>
                </div>

                <CardContent className="px-3.5 pb-3.5 pt-0 flex flex-col gap-2">
                  <Button
                    size="sm"
                    className="w-full h-10 px-5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-md gap-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenViewer(record);
                    }}
                  >
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>View PDF</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full h-10 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-md border border-slate-300 dark:border-slate-700 gap-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadPdf(record);
                    }}
                  >
                    <Download className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
                    <span>Download Timetable</span>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(selectedRecord)} onOpenChange={(open) => !open && handleCloseViewer()}>
        <DialogContent
          hideCloseButton
          className="w-[calc(100vw-20px)] max-w-[420px] h-[85dvh] bg-slate-900 p-0 border border-slate-700 overflow-hidden shadow-2xl flex flex-col rounded-2xl gap-0"
        >
          <DialogHeader className="relative z-50 px-3 py-2.5 bg-slate-950 border-b border-slate-800 flex flex-row items-center justify-between gap-2 space-y-0 shrink-0">
            <DialogTitle className="font-headline text-xs font-bold text-white truncate flex-1 text-left">
              {selectedRecord?.examinationName || 'Examination Timetable'}
            </DialogTitle>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                onClick={() => handleDownloadPdf()}
                disabled={isDownloading}
                className="h-8 px-3 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-md gap-1.5 shrink-0"
              >
                {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>PDF</span>
              </Button>
              <button
                type="button"
                onClick={handleCloseViewer}
                aria-label="Close PDF viewer"
                title="Close"
                className="w-8 h-8 rounded-md bg-slate-800 hover:bg-rose-600 text-white border border-slate-600 hover:border-rose-500 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </DialogHeader>
          <div className="relative z-10 flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
            {isGeneratingPdf ? (
              <div className="text-center space-y-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-400" />
                <p className="text-xs">Rendering timetable PDF...</p>
              </div>
            ) : pdfBlobUrl ? (
              <iframe
                src={`${pdfBlobUrl}#toolbar=0&navpanes=0&view=FitH`}
                className="w-full h-full border-0 bg-white"
                title="Timetable PDF Preview"
              />
            ) : (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-slate-300">Preview unavailable on this browser.</p>
                <Button
                  size="sm"
                  onClick={() => handleDownloadPdf()}
                  className="bg-indigo-600 text-white text-xs font-bold"
                >
                  Download PDF
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </StudentPortalShell>
  );
}

export default function StudentExaminationTimetablePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 bg-[#0b0f19] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
        </div>
      }
    >
      <TimetableContent />
    </Suspense>
  );
}
