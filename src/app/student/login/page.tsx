import React, { Suspense } from 'react';
import { StudentLoginForm } from '@/components/student-portal/student-login-form';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function StudentLoginPage() {
  return (
    <div className="flex-1 flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Top Bar */}
      <header className="max-w-md w-full mx-auto flex flex-col items-start text-left pb-2">
        <Link href="/" className="group inline-flex flex-col items-start text-left">
          <span className="font-headline font-black text-2xl sm:text-3xl tracking-tight text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors leading-none">
            Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
          </span>
          <span className="text-[11px] sm:text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400 mt-1">
            Your Smart Exam Partner
          </span>
        </Link>
      </header>

      {/* Main Content Form */}
      <main className="flex-1 flex items-center justify-center my-auto py-6">
        <Suspense
          fallback={
            <div className="w-full max-w-[420px] mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-8 flex flex-col items-center justify-center min-h-[300px]">
              <Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin mb-3" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Loading Student Access...</p>
            </div>
          }
        >
          <StudentLoginForm />
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="max-w-md w-full mx-auto text-center pt-4 text-xs text-slate-400 dark:text-slate-500 border-t border-slate-200/60 dark:border-slate-800/60">
        &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
      </footer>
    </div>
  );
}
