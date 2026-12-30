import React, { Suspense } from 'react';
import { StudentLoginForm } from '@/components/student-portal/student-login-form';
import { Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function StudentLoginPage() {
  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-white dark:bg-[#0F172A] sm:bg-[#EEF4FF] sm:dark:bg-[#060B18] flex flex-col items-center sm:justify-center sm:p-4">
      {/* Subtle Desktop/Tablet Soft-Blue Radial & Geometric Mesh Background */}
      <div
        aria-hidden="true"
        className="hidden sm:block pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-blue-400/20 dark:bg-blue-600/15 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 w-[500px] h-[500px] rounded-full bg-indigo-400/20 dark:bg-indigo-600/15 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.32] dark:opacity-[0.14]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(37, 99, 235, 0.25) 1px, transparent 0)',
            backgroundSize: '26px 26px',
          }}
        />
      </div>

      <main className="relative z-10 w-full flex-1 sm:flex-none flex flex-col items-center sm:justify-center overflow-x-hidden">
        <Suspense
          fallback={
            <div className="w-full max-w-[390px] mx-auto bg-white dark:bg-[#0F172A] sm:rounded-3xl sm:shadow-xl p-8 flex flex-col items-center justify-center min-h-[380px]">
              <Loader2 className="w-7 h-7 text-blue-600 dark:text-blue-400 animate-spin mb-2.5" />
              <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                Loading Student Portal...
              </p>
            </div>
          }
        >
          <StudentLoginForm />
        </Suspense>
      </main>
    </div>
  );
}
