"use client";

import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Download,
  FileSpreadsheet,
  CalendarDays,
  Users,
  CheckCircle2,
  FileCheck,
  Sparkles,
  Info,
  Clock,
  Building2,
  GraduationCap
} from 'lucide-react';
import {
  downloadTimetableTemplate,
  downloadInvigilatorTemplate,
  SAMPLE_TIMETABLE_ROWS,
  SAMPLE_INVIGILATOR_ROWS,
} from '@/lib/excel-templates';
import { useToast } from '@/hooks/use-toast';

export default function DownloadTemplatesPage() {
  const { toast } = useToast();
  const [downloadingTimetable, setDownloadingTimetable] = useState(false);
  const [downloadingInvigilator, setDownloadingInvigilator] = useState(false);

  const handleDownloadTimetable = () => {
    try {
      setDownloadingTimetable(true);
      downloadTimetableTemplate();
      toast({
        title: "Template Downloaded",
        description: "examination_timetable_template.xlsx is ready for editing.",
      });
    } catch (err) {
      console.error(err);
      toast({
        variant: "destructive",
        title: "Download Failed",
        description: "Could not generate the timetable template file.",
      });
    } finally {
      setTimeout(() => setDownloadingTimetable(false), 800);
    }
  };

  const handleDownloadInvigilator = () => {
    try {
      setDownloadingInvigilator(true);
      downloadInvigilatorTemplate();
      toast({
        title: "Template Downloaded",
        description: "invigilators_template.xlsx is ready for editing.",
      });
    } catch (err) {
      console.error(err);
      toast({
        variant: "destructive",
        title: "Download Failed",
        description: "Could not generate the invigilator template file.",
      });
    } finally {
      setTimeout(() => setDownloadingInvigilator(false), 800);
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Page Header Banner */}
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl sm:text-3xl font-bold font-headline tracking-tight text-slate-900 dark:text-white">
            Download Templates
          </h1>
        </div>
      </div>

      {/* Template Panel */}
      <div className="space-y-6">
        {/* Invigilator Directory Template */}
        <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
          <div className="h-[3px] w-full bg-gradient-to-r from-[#6342e8] via-[#8b5cf6] to-purple-500" />
          
          <CardHeader className="p-6 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-[#6342e8] dark:text-purple-400 shrink-0 mt-0.5">
                  <Users className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-xl font-bold font-headline text-slate-900 dark:text-white">
                      Invigilator Directory Template
                    </CardTitle>
                    <Badge variant="outline" className="border-purple-200 text-[#6342e8] dark:border-purple-800 dark:text-purple-300 text-[10px] font-bold">
                      Faculty Rosters
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Download Button */}
              <Button
                type="button"
                onClick={handleDownloadInvigilator}
                disabled={downloadingInvigilator}
                className="w-full sm:w-auto bg-gradient-to-r from-[#6342e8] to-[#8b5cf6] hover:from-[#5232d6] hover:to-[#7c3aed] text-white font-bold text-sm px-6 py-2.5 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 h-11 shrink-0 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download ⬇</span>
              </Button>
            </div>
          </CardHeader>

          <CardContent className="px-6 pb-6 pt-2 space-y-4">
            {/* Metadata Preview callout matching Image 2 */}
            <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-[#6342e8]" />
                <span className="font-semibold text-slate-700 dark:text-slate-200">Required Columns:</span>
                <span className="text-slate-500">Sl No, Name, Designation / Department, Mobile No, Email ID</span>
              </div>
              <div className="text-slate-300 dark:text-slate-700 hidden sm:block">•</div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-slate-500">Mobile numbers: 10 digits without country code</span>
              </div>
            </div>

            {/* Miniature Excel Table Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
              <div className="bg-slate-100/90 dark:bg-slate-800/80 px-4 py-2 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                <span>Spreadsheet Preview: invigilators_template.xlsx</span>
                <span className="font-mono text-[10px] text-[#6342e8] font-semibold lowercase">.xlsx</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[#6342e8] text-white font-bold">
                      <th className="py-2.5 px-3.5 border-r border-purple-400/60 text-center w-14">Sl No</th>
                      <th className="py-2.5 px-3.5 border-r border-purple-400/60">Name</th>
                      <th className="py-2.5 px-3.5 border-r border-purple-400/60">Designation / Department</th>
                      <th className="py-2.5 px-3.5 border-r border-purple-400/60">Mobile No</th>
                      <th className="py-2.5 px-3.5">Email ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 font-sans text-xs">
                    {SAMPLE_INVIGILATOR_ROWS.map((row) => (
                      <tr key={row.slNo} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3.5 border-r border-slate-100 dark:border-slate-800 text-center font-mono font-bold text-slate-500">{row.slNo}</td>
                        <td className="py-2.5 px-3.5 border-r border-slate-100 dark:border-slate-800 font-semibold text-slate-900 dark:text-slate-100">{row.name}</td>
                        <td className="py-2.5 px-3.5 border-r border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300">{row.designation}</td>
                        <td className="py-2.5 px-3.5 border-r border-slate-100 dark:border-slate-800 font-mono text-slate-700 dark:text-slate-200">{row.mobile}</td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-600 dark:text-slate-300">{row.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
