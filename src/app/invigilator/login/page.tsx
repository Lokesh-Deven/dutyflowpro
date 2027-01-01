"use client";

import React, { useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import { InvigilatorLoginForm } from '@/components/invigilator-portal/invigilator-login-form';
import { Loader2 } from 'lucide-react';

export default function InvigilatorLoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useInvigilatorPortal();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/invigilator/dashboard');
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <div className="flex-1 bg-slate-50 dark:bg-[#0B0F19] flex flex-col items-center justify-center p-6">
        <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mb-2.5" />
        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          Checking invigilator session...
        </p>
      </div>
    );
  }

  return (
    <main
      className="flex-1 w-full bg-slate-50 dark:bg-[#0B0F19] flex flex-col px-4 py-5 overflow-x-hidden overscroll-x-none transition-colors duration-200"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      <Suspense
        fallback={
          <div className="w-full my-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-8 flex flex-col items-center justify-center min-h-[300px]">
            <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mb-2.5" />
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Loading Invigilator Access...
            </p>
          </div>
        }
      >
        <InvigilatorLoginForm />
      </Suspense>
    </main>
  );
}
