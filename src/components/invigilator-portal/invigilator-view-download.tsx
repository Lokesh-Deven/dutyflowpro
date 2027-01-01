"use client";

import React, { useState, useMemo } from 'react';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import {
  getCachedSavedAllotments,
  getCachedInstructions,
  getCachedSignatory,
  toISTDateString,
} from '@/lib/invigilator-portal-service';
import {
  generateMasterAllotmentPdfBlob,
  generateIndividualDutySummaryPdfBlob,
  triggerBlobDownload,
} from '@/lib/invigilator-portal-pdf';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  FileText,
  Eye,
  Download,
  Loader2,
  X,
  ClipboardList,
} from 'lucide-react';

export function InvigilatorViewDownload() {
  const { session, duties } = useInvigilatorPortal();
  const { toast } = useToast();

  const [viewerTitle, setViewerTitle] = useState<string>('');
  const [viewerBlobUrl, setViewerBlobUrl] = useState<string | null>(null);
  const [viewerFileName, setViewerFileName] = useState<string>('document.pdf');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const activeAllotment = useMemo(() => {
    const list = getCachedSavedAllotments(session?.institutionId);
    if (list.length === 0) return null;
    // Prefer finalized active allotment first, else latest
    return list.find((a) => a.status === 'Finalized') || list[0];
  }, [session?.institutionId, duties]);

  const institutionName =
    session?.institutionName && session.institutionName !== 'Institution'
      ? session.institutionName
      : 'DutyFlow Institution';

  const closeViewer = () => {
    if (viewerBlobUrl) {
      URL.revokeObjectURL(viewerBlobUrl);
      setViewerBlobUrl(null);
    }
    setViewerTitle('');
  };

  const openBlobInViewer = (blob: Blob, title: string, fileName: string) => {
    if (viewerBlobUrl) URL.revokeObjectURL(viewerBlobUrl);
    setViewerBlobUrl(URL.createObjectURL(blob));
    setViewerTitle(title);
    setViewerFileName(fileName);
  };

  const handleViewMaster = () => {
    if (!activeAllotment) {
      toast({
        variant: 'destructive',
        title: 'No Active Allotment',
        description: 'No saved master allotment is available yet.',
      });
      return;
    }
    setIsGenerating(true);
    try {
      const blob = generateMasterAllotmentPdfBlob(activeAllotment, institutionName);
      openBlobInViewer(blob, 'Master Allotment', 'Master Allotment.pdf');
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'PDF Error',
        description: err?.message || 'Could not generate Master Allotment PDF.',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadMaster = () => {
    if (!activeAllotment) return;
    try {
      const blob = generateMasterAllotmentPdfBlob(activeAllotment, institutionName);
      triggerBlobDownload(blob, 'Master Allotment.pdf');
      toast({
        title: 'Downloaded',
        description: 'Saved as Master Allotment.pdf',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: err?.message || 'Could not download Master Allotment PDF.',
      });
    }
  };

  const upcomingDuties = useMemo(() => {
    const todayISO = toISTDateString(new Date());
    return duties.filter((d) => {
      const iso = toISTDateString(d.date);
      return !iso || iso >= todayISO;
    });
  }, [duties]);

  const handleViewSummary = () => {
    if (!session) return;
    setIsGenerating(true);
    try {
      const blob = generateIndividualDutySummaryPdfBlob({
        institutionName,
        examName: activeAllotment?.name || upcomingDuties[0]?.examName || 'Examination Duty Summary',
        session,
        duties: upcomingDuties,
        instructions: getCachedInstructions(session.institutionId),
        signatory: getCachedSignatory(session.institutionId),
      });
      openBlobInViewer(blob, "Invigilator's Duty Summary", "Invigilator's Duty Summary.pdf");
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'PDF Error',
        description: err?.message || "Could not generate Invigilator's Duty Summary PDF.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadSummary = () => {
    if (!session) return;
    try {
      const blob = generateIndividualDutySummaryPdfBlob({
        institutionName,
        examName: activeAllotment?.name || upcomingDuties[0]?.examName || 'Examination Duty Summary',
        session,
        duties: upcomingDuties,
        instructions: getCachedInstructions(session.institutionId),
        signatory: getCachedSignatory(session.institutionId),
      });
      triggerBlobDownload(blob, "Invigilator's Duty Summary.pdf");
      toast({
        title: 'Downloaded',
        description: "Saved as Invigilator's Duty Summary.pdf",
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: err?.message || "Could not download Invigilator's Duty Summary PDF.",
      });
    }
  };

  return (
    <div className="space-y-3">
      <div className="px-0.5">
        <h2 className="font-headline font-black text-base text-slate-900 dark:text-white tracking-tight">
          View / Download
        </h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Official PDF documents synced from Supabase
        </p>
      </div>

      {/* Card 1: Master Allotment (Active Examination) */}
      <Card className="bg-white dark:bg-[#141414] border-[1.5px] border-slate-300 dark:border-slate-600 rounded-2xl overflow-hidden shadow-2xs">
        <div className="p-3.5 space-y-2">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-headline font-black text-sm text-slate-900 dark:text-white leading-snug">
                Master Allotment
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeAllotment?.name || 'No active examination allotment found'}
              </p>
            </div>
          </div>
        </div>

        <CardContent className="px-3.5 pb-3.5 pt-0 flex flex-col gap-2">
          <Button
            size="sm"
            disabled={!activeAllotment || isGenerating}
            onClick={handleViewMaster}
            className="w-full h-10 px-5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-md gap-2 cursor-pointer"
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>View</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!activeAllotment || isGenerating}
            onClick={handleDownloadMaster}
            className="w-full h-10 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-md border border-slate-300 dark:border-slate-700 gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download</span>
          </Button>
        </CardContent>
      </Card>

      {/* Card 2: Individual Duty Summary */}
      <Card className="bg-white dark:bg-[#141414] border-[1.5px] border-slate-300 dark:border-slate-600 rounded-2xl overflow-hidden shadow-2xs">
        <div className="p-3.5 space-y-2">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-headline font-black text-sm text-slate-900 dark:text-white leading-snug">
                Individual Duty Summary
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {session?.name || 'Invigilator'} &bull; {upcomingDuties.length} upcoming session{upcomingDuties.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>
        </div>

        <CardContent className="px-3.5 pb-3.5 pt-0 flex flex-col gap-2">
          <Button
            size="sm"
            disabled={!session || isGenerating}
            onClick={handleViewSummary}
            className="w-full h-10 px-5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-md gap-2 cursor-pointer"
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>View</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!session || isGenerating}
            onClick={handleDownloadSummary}
            className="w-full h-10 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-md border border-slate-300 dark:border-slate-700 gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download</span>
          </Button>
        </CardContent>
      </Card>

      {/* In-App PDF Viewer with Explicit High-Contrast X Close Button */}
      <Dialog open={Boolean(viewerBlobUrl || isGenerating)} onOpenChange={(open) => !open && closeViewer()}>
        <DialogContent
          hideCloseButton
          className="w-[calc(100vw-20px)] max-w-[390px] h-[85dvh] bg-slate-900 p-0 border border-slate-700 overflow-hidden shadow-2xl flex flex-col rounded-2xl gap-0"
        >
          <DialogHeader className="relative z-50 px-3 py-2.5 bg-slate-950 border-b border-slate-800 flex flex-row items-center justify-between gap-2 space-y-0 shrink-0">
            <DialogTitle className="font-headline text-xs font-bold text-white truncate flex-1 text-left">
              {viewerTitle || 'Document Preview'}
            </DialogTitle>
            <div className="flex items-center gap-2 shrink-0">
              {viewerBlobUrl && (
                <a
                  href={viewerBlobUrl}
                  download={viewerFileName}
                  className="h-8 px-2.5 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-md inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </a>
              )}
              <button
                type="button"
                onClick={closeViewer}
                aria-label="Close PDF viewer"
                title="Close"
                className="w-8 h-8 rounded-md bg-slate-800 hover:bg-rose-600 text-white border border-slate-600 hover:border-rose-500 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </DialogHeader>
          <div className="relative z-10 flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
            {isGenerating || !viewerBlobUrl ? (
              <div className="text-center space-y-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-400" />
                <p className="text-xs">Generating PDF...</p>
              </div>
            ) : (
              <iframe
                src={`${viewerBlobUrl}#toolbar=0&navpanes=0&view=FitH`}
                className="w-full h-full border-0 bg-white"
                title={viewerTitle}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
