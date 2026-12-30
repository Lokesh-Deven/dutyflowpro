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
          'Your Results will appear here once published by your institution.'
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

          <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] rounded-2xl px-6 py-10 text-center space-y-3 shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/60">
              <Trophy className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-relaxed max-w-xs mx-auto">
              Your Results will appear here once published by your institution.
            </p>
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
