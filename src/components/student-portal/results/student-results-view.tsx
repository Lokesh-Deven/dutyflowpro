"use client";

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import { getStudentResults } from '@/lib/student-marks-service';
import { ExamResultRecord } from '@/lib/student-marks-types';
import { VisualStudentScorecard } from './visual-student-scorecard';
import { StudentPortalShell } from '../student-portal-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  GraduationCap,
  Search,
  Calendar,
  Sparkles,
  Trophy,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

// Quick demo test profiles for instant one-click preview
const DEMO_STUDENT_PILLS = [
  { name: 'Aarav Patel', reg: '24PU0101', dob: '2008-05-14', stream: '1PUC • PCMB' },
  { name: 'Ananya Sharma', reg: '24PU0102', dob: '2008-09-22', stream: '1PUC • PCMB' },
  { name: 'Deepak Kumar', reg: '24PU0201', dob: '2008-03-18', stream: '1PUC • CEBA' },
  { name: 'Bhavya Rao', reg: '24PU0103', dob: '2008-01-30', stream: '1PUC • PCMC' },
  { name: 'Divya Reddy', reg: '24PU0202', dob: '2008-07-25', stream: '1PUC • CEBA' },
];

export function StudentResultsView() {
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { session, isAuthenticated } = useStudentPortal();

  // Search input states
  const [registerNumber, setRegisterNumber] = useState('');
  const [dob, setDob] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result state
  const [loadedStudentResults, setLoadedStudentResults] = useState<{
    studentName: string;
    registerNumber: string;
    className: string;
    stream: string;
    combination: string;
    dob?: string;
    records: ExamResultRecord[];
  } | null>(null);

  // Auto-detect if student is already authenticated in student portal or if query param exists
  useEffect(() => {
    const qReg = searchParams.get('reg');
    const qDob = searchParams.get('dob');

    if (qReg) {
      setRegisterNumber(qReg);
      if (qDob) setDob(qDob);
      executeSearch(qReg, qDob || undefined);
    } else if (isAuthenticated && session?.registerNumber) {
      setRegisterNumber(session.registerNumber);
      executeSearch(session.registerNumber);
    }
  }, [searchParams, isAuthenticated, session]);

  const executeSearch = async (reg: string, dateOfBirth?: string) => {
    const cleanReg = reg.trim();
    if (!cleanReg) {
      setErrorMessage('Please enter your Register Number.');
      return;
    }

    setIsSearching(true);
    setErrorMessage(null);

    try {
      const res = await getStudentResults(cleanReg, dateOfBirth);
      if (res && res.records.length > 0) {
        setLoadedStudentResults(res);
        toast({
          title: `Results Found for ${res.studentName}`,
          description: `Loaded scorecard across ${res.records.length} examination(s).`,
        });
      } else {
        setLoadedStudentResults(null);
        setErrorMessage(
          'No published examination results found matching the entered Register Number and Date of Birth.'
        );
      }
    } catch (err: any) {
      console.error('Search error:', err);
      setErrorMessage(err?.message || 'An error occurred while retrieving results.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(registerNumber, dob);
  };

  const handleQuickDemoClick = (pill: typeof DEMO_STUDENT_PILLS[0]) => {
    setRegisterNumber(pill.reg);
    setDob(pill.dob);
    executeSearch(pill.reg, pill.dob);
  };

  const handleBackToSearch = () => {
    setLoadedStudentResults(null);
  };

  return (
    <StudentPortalShell
      onRefresh={async () => {
        if (registerNumber.trim()) {
          await executeSearch(registerNumber, dob || undefined);
        }
      }}
      isExternalRefreshing={isSearching}
    >
      {!loadedStudentResults ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <div>
              <h1 className="font-headline text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                <span>Examination Results</span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Digital marks cards & subject scores</p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] rounded-2xl p-4 space-y-3.5">
            <form onSubmit={handleSearchSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-slate-300">
                  Register Number <span className="text-rose-400">*</span>
                </Label>
                <div className="relative">
                  <GraduationCap className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={registerNumber}
                    onChange={(e) => setRegisterNumber(e.target.value)}
                    placeholder="e.g. 24PU0101"
                    className="pl-9 h-10 text-xs font-mono font-bold bg-slate-800/70 border-slate-700 text-white rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-[11px] font-bold text-slate-300">
                    Date of Birth (Optional)
                  </Label>
                  <span className="text-[10px] text-slate-500">YYYY-MM-DD</span>
                </div>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    type="text"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    placeholder="e.g. 2008-05-14"
                    className="pl-9 h-10 text-xs font-mono bg-slate-800/70 border-slate-700 text-white rounded-xl"
                  />
                </div>
              </div>

              {errorMessage && (
                <div className="bg-rose-950/60 border border-rose-800 rounded-xl p-2.5 text-[11px] text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button
                type="submit"
                disabled={isSearching}
                className="w-full h-10 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs gap-2 rounded-xl cursor-pointer"
              >
                {isSearching ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Retrieving Results...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    <span>View Results</span>
                  </>
                )}
              </Button>
            </form>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" />
                Demo Profiles:
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {DEMO_STUDENT_PILLS.map((pill) => (
                  <button
                    key={pill.reg}
                    type="button"
                    onClick={() => handleQuickDemoClick(pill)}
                    className="px-2 py-1.5 rounded-lg text-[10.5px] font-semibold bg-slate-800 hover:bg-indigo-950/70 border border-slate-700 text-slate-200 text-left cursor-pointer truncate"
                  >
                    <div className="font-bold truncate">{pill.name}</div>
                    <div className="text-[9.5px] text-slate-400 font-mono">{pill.reg}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full overflow-x-hidden">
          <VisualStudentScorecard
            records={loadedStudentResults.records}
            classAverage={83.5}
            showBackToSearch={true}
            onBackToSearch={handleBackToSearch}
          />
        </div>
      )}
    </StudentPortalShell>
  );
}
