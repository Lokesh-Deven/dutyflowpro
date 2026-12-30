import React, { Suspense } from 'react';
import { StudentLoginForm } from '@/components/student-portal/student-login-form';
import { Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function StudentLoginPage() {
  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-slate-50 dark:bg-[#0B0F19] flex flex-col px-5 py-5 transition-colors duration-200">
      <main className="w-full flex-1 flex flex-col">
        <Suspense
          fallback={
            <div className="w-full max-w-[390px] mx-auto my-auto bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-200/60 dark:shadow-black/40 p-8 flex flex-col items-center justify-center min-h-[340px]">
              <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mb-2.5" />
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
