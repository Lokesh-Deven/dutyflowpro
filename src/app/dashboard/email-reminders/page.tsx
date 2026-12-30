"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useAllotment } from '@/lib/allotment-context';
import {
  doSessionTimingsMatch,
  formatDateDDMMYYYY,
  formatDateISO,
  normalizeSessionTiming,
} from '@/lib/hall-ticket-room-sync-service';
import { formatTimingRange12Hour } from '@/lib/date-utils';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Bell,
  BookOpen,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Send,
  Users,
  Loader2,
  X,
} from 'lucide-react';
import type {
  DutyReminderConfig,
  DutyReminderEmailItem,
  DutyReminderLogEntry,
  DutyReminderSchedule,
} from '@/lib/sendgrid';

interface DutySessionOption {
  key: string;
  examName: string;
  dateDDMMYYYY: string;
  dateISO: string;
  sessionLabel: string;
}

export default function EmailRemindersPage() {
  const { user, profile } = useAuth();
  const { activeAllotment, savedAllotments, directoryInvigilators } = useAllotment();
  const { toast } = useToast();

  const [selectedExam, setSelectedExam] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedSessionKey, setSelectedSessionKey] = useState<string>('');

  const [reminderConfig, setReminderConfig] = useState<DutyReminderConfig>({
    enabled: false,
    schedule: 'evening_before',
  });
  const [reminderLogs, setReminderLogs] = useState<Record<string, DutyReminderLogEntry>>({});
  const [isLoadingState, setIsLoadingState] = useState(true);
  const [isSavingReminderConfig, setIsSavingReminderConfig] = useState(false);
  const [isSendingReminders, setIsSendingReminders] = useState(false);
  const [isSendingTestReminder, setIsSendingTestReminder] = useState(false);
  const [testMailStatus, setTestMailStatus] = useState<{
    type: 'success' | 'error';
    email: string;
    message: string;
  } | null>(null);
  const [testReminderEmail, setTestReminderEmail] = useState<string>('');

  useEffect(() => {
    if (user?.email && !testReminderEmail) {
      setTestReminderEmail(user.email);
    }
  }, [user?.email, testReminderEmail]);

  useEffect(() => {
    if (!user?.id) {
      setIsLoadingState(false);
      return;
    }
    let active = true;
    fetch(`/api/send-duty-reminders?institutionId=${encodeURIComponent(user.id)}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((json) => {
        if (active && json?.success) {
          if (json.config) setReminderConfig(json.config);
          if (json.logs) setReminderLogs(json.logs);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingState(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Discover all Exam + Date + Session combinations that have room allocations
  const sessionCandidates = useMemo<DutySessionOption[]>(() => {
    const map = new Map<string, DutySessionOption>();
    const allAllots = [
      ...(activeAllotment ? [activeAllotment] : []),
      ...(savedAllotments || []),
    ];

    for (const allot of allAllots) {
      const exams = allot.examinations || [];
      for (const ex of exams) {
        const examName = (ex.examName || allot.name || 'Examination').trim();
        const dateDDMMYYYY = formatDateDDMMYYYY(ex.date);
        const dateISO = formatDateISO(ex.date);
        if (!dateDDMMYYYY) continue;
        const sessionLabel =
          formatTimingRange12Hour(ex.startTime || '', ex.endTime || '') ||
          normalizeSessionTiming(ex.startTime, ex.endTime, 'Session 1');
        const key = `${examName.toLowerCase()}__${dateDDMMYYYY}__${sessionLabel.toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, { key, examName, dateDDMMYYYY, dateISO, sessionLabel });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
      return a.sessionLabel.localeCompare(b.sessionLabel);
    });
  }, [activeAllotment, savedAllotments]);

  const examOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of sessionCandidates) {
      if (!seen.has(c.examName)) {
        seen.add(c.examName);
        list.push(c.examName);
      }
    }
    return list;
  }, [sessionCandidates]);

  useEffect(() => {
    if (examOptions.length > 0 && (!selectedExam || !examOptions.includes(selectedExam))) {
      setSelectedExam(examOptions[0]);
    }
  }, [examOptions, selectedExam]);

  const dateOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of sessionCandidates) {
      if (c.examName === selectedExam && !seen.has(c.dateDDMMYYYY)) {
        seen.add(c.dateDDMMYYYY);
        list.push(c.dateDDMMYYYY);
      }
    }
    return list;
  }, [sessionCandidates, selectedExam]);

  useEffect(() => {
    if (dateOptions.length > 0 && (!selectedDate || !dateOptions.includes(selectedDate))) {
      setSelectedDate(dateOptions[0]);
    }
  }, [dateOptions, selectedDate]);

  const sessionOptions = useMemo(() => {
    return sessionCandidates.filter(
      (c) => c.examName === selectedExam && c.dateDDMMYYYY === selectedDate
    );
  }, [sessionCandidates, selectedExam, selectedDate]);

  useEffect(() => {
    if (
      sessionOptions.length > 0 &&
      (!selectedSessionKey || !sessionOptions.some((s) => s.key === selectedSessionKey))
    ) {
      setSelectedSessionKey(sessionOptions[0].key);
    }
  }, [sessionOptions, selectedSessionKey]);

  const activeCandidate = useMemo(() => {
    return sessionOptions.find((s) => s.key === selectedSessionKey) || null;
  }, [sessionOptions, selectedSessionKey]);

  // Build list of assigned Invigilators & Relievers for the selected Exam + Date + Session
  const sessionDutyRecipients = useMemo(() => {
    if (!activeCandidate) return [];
    const items: Array<{ item: DutyReminderEmailItem; signature: string }> = [];
    const seen = new Set<string>();
    const allAllots = [
      ...(activeAllotment ? [activeAllotment] : []),
      ...(savedAllotments || []),
    ];

    for (const allot of allAllots) {
      if (!allot.roomAllocations) continue;
      const exams = allot.examinations || [];
      const invList = [...(allot.invigilators || []), ...(directoryInvigilators || [])];

      for (const [examId, sessionAlloc] of Object.entries(allot.roomAllocations)) {
        const exam = exams.find((e) => e.id === examId);
        if (!exam?.date) continue;
        const examDateDDMM = formatDateDDMMYYYY(exam.date);
        if (examDateDDMM !== activeCandidate.dateDDMMYYYY) continue;

        const examTime =
          formatTimingRange12Hour(exam.startTime || '', exam.endTime || '') ||
          normalizeSessionTiming(exam.startTime, exam.endTime);
        if (!doSessionTimingsMatch(examTime, activeCandidate.sessionLabel)) continue;

        const dayName = (() => {
          const d = new Date(exam.date);
          return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'long' });
        })();

        const roles: Array<{
          id: string;
          name: string;
          designation?: string;
          roomNo: string;
          role: 'Invigilator' | 'Reliever';
        }> = [];
        for (const d of sessionAlloc.invigilatorDuties || []) {
          if (d.invigilatorId) {
            roles.push({
              id: d.invigilatorId,
              name: d.invigilatorName || 'Invigilator',
              designation: d.designation,
              roomNo: String(d.room || ''),
              role: 'Invigilator',
            });
          }
        }
        for (const r of sessionAlloc.relieverDuties || []) {
          if (r.relieverId) {
            roles.push({
              id: r.relieverId,
              name: r.relieverName || 'Reliever',
              designation: r.designation,
              roomNo: Array.isArray(r.rooms) ? r.rooms.join(', ') : '',
              role: 'Reliever',
            });
          }
        }

        for (const person of roles) {
          const dutyKey = `${allot.id}__${examId}__${person.roomNo}__${person.id}__${person.role}`;
          if (seen.has(dutyKey)) continue;
          seen.add(dutyKey);

          const matchInv = invList.find((i) => i.id === person.id);
          const dirMatch = directoryInvigilators.find(
            (d) =>
              d.id === person.id ||
              (matchInv?.email && (d.email || '').trim().toLowerCase() === matchInv.email.trim().toLowerCase()) ||
              (d.name || '').trim().toLowerCase() === (matchInv?.name || person.name || '').trim().toLowerCase()
          );
          const email = (matchInv?.email || '').trim();
          const signature = `${person.roomNo}|${examDateDDMM}|${activeCandidate.sessionLabel}`;

          items.push({
            signature,
            item: {
              dutyKey,
              to: email,
              invigilatorName: matchInv?.name || person.name,
              gender: dirMatch?.gender || matchInv?.gender,
              designation: matchInv?.designation || person.designation || '',
              role: person.role,
              examName: exam.examName || activeCandidate.examName,
              dateDDMMYYYY: examDateDDMM,
              day: dayName,
              subject: exam.subject || 'As per Timetable',
              sessionTimings: activeCandidate.sessionLabel,
              roomNo: person.roomNo,
            },
          });
        }
      }
    }

    return items;
  }, [activeCandidate, activeAllotment, savedAllotments, directoryInvigilators]);

  const reminderCounts = useMemo(() => {
    let sent = 0;
    let missingEmail = 0;
    let pending = 0;

    for (const { item, signature } of sessionDutyRecipients) {
      const log = reminderLogs[item.dutyKey];
      if (!item.to || !item.to.includes('@')) {
        missingEmail++;
      } else if (log?.reminder_sent_at && log?.signature === signature) {
        sent++;
      } else {
        pending++;
      }
    }

    return { total: sessionDutyRecipients.length, sent, pending, missingEmail };
  }, [sessionDutyRecipients, reminderLogs]);

  const handleSaveReminderConfig = async (nextConfig: DutyReminderConfig) => {
    if (!user?.id) return;
    setReminderConfig(nextConfig);
    setIsSavingReminderConfig(true);
    try {
      const res = await fetch('/api/send-duty-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-config',
          institutionId: user.id,
          config: nextConfig,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast({
          title: nextConfig.enabled ? 'Automated Reminders Enabled' : 'Automated Reminders Paused',
          description: nextConfig.enabled
            ? `Schedule set to ${
                nextConfig.schedule === 'evening_before'
                  ? 'Evening Before (6:00 PM IST)'
                  : nextConfig.schedule === '2_hours_before'
                  ? '2 Hours Before Exam'
                  : 'Both (Evening Before & 2 Hours Before)'
              }.`
            : 'Automatic pg_cron dispatch is paused for your institution.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Could Not Save Schedule',
          description: json.error || 'Failed to update reminder settings.',
        });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Save Error',
        description: err?.message || 'Network error while saving reminder settings.',
      });
    } finally {
      setIsSavingReminderConfig(false);
    }
  };

  const handleSendRemindersNow = async () => {
    if (!user?.id || sessionDutyRecipients.length === 0) {
      toast({
        variant: 'destructive',
        title: 'No Assigned Invigilators',
        description: 'No room invigilator or reliever assignments were found for the selected Exam, Date, and Session.',
      });
      return;
    }

    setIsSendingReminders(true);
    try {
      const signatures: Record<string, string> = {};
      sessionDutyRecipients.forEach((r) => {
        signatures[r.item.dutyKey] = r.signature;
      });

      const res = await fetch('/api/send-duty-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send-now',
          institutionId: user.id,
          collegeName: profile?.institution_name || 'DutyFlow Examination Cell',
          items: sessionDutyRecipients.map((r) => r.item),
          signatures,
        }),
      });
      const json = await res.json();
      if (json.logs) setReminderLogs(json.logs);

      if (json.success) {
        toast({
          title: 'Email Reminders Processed',
          description:
            json.message ||
            `Sent: ${json.sent} • Skipped (already sent): ${json.skippedAlreadySent || 0} • Missing Email: ${json.missingEmail || 0}`,
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Reminder Dispatch Notice',
          description: json.error || 'Could not send one or more reminder emails.',
        });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Dispatch Failed',
        description: err?.message || 'Network error while dispatching reminder emails.',
      });
    } finally {
      setIsSendingReminders(false);
    }
  };

  const handleSendTestReminder = async () => {
    const email = testReminderEmail.trim();
    if (!email || !email.includes('@')) {
      const msg = 'Enter a valid recipient email address to send a test mail.';
      setTestMailStatus({ type: 'error', email: email || 'invalid address', message: `Failed to send test mail: ${msg}` });
      toast({
        variant: 'destructive',
        title: 'Invalid Test Email',
        description: msg,
      });
      return;
    }

    setTestMailStatus(null);
    setIsSendingTestReminder(true);
    try {
      const res = await fetch('/api/send-duty-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send-test',
          institutionId: user?.id,
          collegeName: profile?.institution_name || 'DutyFlow Examination Cell',
          testEmail: email,
          examName: activeCandidate?.examName || 'Examination',
          dateDDMMYYYY: activeCandidate?.dateDDMMYYYY || '10.12.2026',
          sessionTimings: activeCandidate?.sessionLabel || '09:30 AM – 12:30 PM',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.sent > 0) {
        const successMsg = `Test mail sent to ${email}`;
        setTestMailStatus({ type: 'success', email, message: successMsg });
        toast({
          title: 'Test Email Sent',
          description: successMsg,
        });
      } else {
        const reason = json?.error || json?.results?.[0]?.error || 'Could not deliver test email via SendGrid.';
        const failMsg = `Failed to send test mail to ${email}: ${reason}`;
        setTestMailStatus({ type: 'error', email, message: failMsg });
        toast({
          variant: 'destructive',
          title: 'Test Email Failed',
          description: failMsg,
        });
      }
    } catch (err: any) {
      const reason = err?.message || 'Network error while sending test email.';
      const failMsg = `Failed to send test mail to ${email}: ${reason}`;
      setTestMailStatus({ type: 'error', email, message: failMsg });
      toast({
        variant: 'destructive',
        title: 'Test Email Error',
        description: failMsg,
      });
    } finally {
      setIsSendingTestReminder(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-400">
              <Bell className="w-3.5 h-3.5" />
              <span>Invigilation Duty • Email Reminders</span>
            </div>
            <h1 className="font-headline text-2xl sm:text-3xl font-black text-white tracking-tight">
              Email Reminders
            </h1>
            <p className="text-sm text-slate-400 max-w-2xl">
              Automatically notify assigned Invigilators and Relievers via SendGrid in <strong className="text-slate-200">Asia/Kolkata (IST)</strong>, or dispatch reminders immediately for any Exam, Date, and Session.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Sent: {reminderCounts.sent}
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 px-3 py-1.5 text-xs font-bold gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Pending: {reminderCounts.pending}
            </Badge>
            <Badge className="bg-rose-500/15 text-rose-300 border border-rose-500/30 px-3 py-1.5 text-xs font-bold gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              Missing Email: {reminderCounts.missingEmail}
            </Badge>
          </div>
        </div>
      </div>

      {/* Controls Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-md space-y-5">
        {/* Session Filter Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>1. Exam</span>
            </label>
            <Select
              value={selectedExam}
              onValueChange={setSelectedExam}
              disabled={examOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl">
                <SelectValue placeholder="Select Examination" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {examOptions.map((exam) => (
                  <SelectItem key={exam} value={exam}>
                    {exam}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <span>2. Date (DD.MM.YYYY)</span>
            </label>
            <Select
              value={selectedDate}
              onValueChange={setSelectedDate}
              disabled={dateOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl font-mono">
                <SelectValue placeholder="Select Date" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {dateOptions.map((dt) => (
                  <SelectItem key={dt} value={dt} className="font-mono">
                    {dt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-5 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              <span>3. Session</span>
            </label>
            <Select
              value={selectedSessionKey}
              onValueChange={setSelectedSessionKey}
              disabled={sessionOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl">
                <SelectValue placeholder="Select Session" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {sessionOptions.map((sess) => (
                  <SelectItem key={sess.key} value={sess.key}>
                    {sess.sessionLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Automation & Dispatch Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-3 border-t border-slate-800/80">
          <div className="md:col-span-4 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
            <div>
              <div className="text-xs font-bold text-white">Automated Reminders</div>
              <div className="text-[11px] text-slate-400">pg_cron IST schedule</div>
            </div>
            <Switch
              checked={reminderConfig.enabled}
              disabled={isSavingReminderConfig}
              onCheckedChange={(checked) =>
                handleSaveReminderConfig({ ...reminderConfig, enabled: checked })
              }
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Reminder Schedule (IST)
            </label>
            <Select
              value={reminderConfig.schedule}
              disabled={isSavingReminderConfig}
              onValueChange={(val) =>
                handleSaveReminderConfig({
                  ...reminderConfig,
                  schedule: val as DutyReminderSchedule,
                })
              }
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                <SelectItem value="evening_before">Evening Before (6:00 PM IST)</SelectItem>
                <SelectItem value="2_hours_before">2 Hours Before Exam</SelectItem>
                <SelectItem value="both">Both (6:00 PM &amp; 2 Hours Before)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-4 flex justify-end">
            <Button
              type="button"
              onClick={handleSendRemindersNow}
              disabled={isSendingReminders || !activeCandidate || reminderCounts.total === 0}
              className="w-full h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm gap-2 shadow-md"
            >
              <Send className={`w-4 h-4 ${isSendingReminders ? 'animate-pulse' : ''}`} />
              <span>
                {isSendingReminders
                  ? 'Sending Reminders...'
                  : `Send Reminders Now (${reminderCounts.pending})`}
              </span>
            </Button>
          </div>
        </div>

        {/* Send Test Email */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-slate-800/80">
          <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
            <Mail className="w-4 h-4 text-indigo-400" />
            <span className="font-semibold text-slate-300">Test Email:</span>
          </div>
          <Input
            type="email"
            value={testReminderEmail}
            onChange={(e) => setTestReminderEmail(e.target.value)}
            placeholder="invigilator@college.edu"
            className="h-9 bg-slate-950 border-slate-700 text-white text-xs rounded-lg max-w-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSendTestReminder}
            disabled={isSendingTestReminder}
            className="h-9 px-3.5 rounded-lg border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 font-bold text-xs gap-1.5"
          >
            {isSendingTestReminder ? (
              <>
                <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
                <span>Sending...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5 text-indigo-400" />
                <span>Send Test Email</span>
              </>
            )}
          </Button>
        </div>

        {testMailStatus && (
          <div
            role="status"
            className={
              testMailStatus.type === 'success'
                ? 'mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-200'
                : 'mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-bold text-rose-800 dark:text-rose-200'
            }
          >
            <div className="flex items-center gap-2 min-w-0">
              {testMailStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span className="break-words">{testMailStatus.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setTestMailStatus(null)}
              aria-label="Dismiss status message"
              className="p-0.5 rounded-md opacity-70 hover:opacity-100 transition-opacity shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Recipients & Delivery Status Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-400" />
              <span>Assigned Invigilators &amp; Relievers</span>
            </h2>
            <p className="text-xs text-slate-400">
              Delivery status for the selected Exam, Date, and Session. Missing emails are logged and skipped without interrupting the batch.
            </p>
          </div>
        </div>

        {isLoadingState ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Loading reminder status from Supabase...
          </div>
        ) : sessionDutyRecipients.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-800 text-slate-400 text-sm">
            No room invigilator or reliever assignments found for this Exam, Date, and Session. Assign rooms in Room Allocations first.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-bold">Invigilator</th>
                  <th className="py-3 px-4 font-bold">Role</th>
                  <th className="py-3 px-4 font-bold">Room No.</th>
                  <th className="py-3 px-4 font-bold">Email</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/60">
                {sessionDutyRecipients.map(({ item, signature }) => {
                  const log = reminderLogs[item.dutyKey];
                  const isSent = Boolean(log?.reminder_sent_at && log?.signature === signature);
                  const isMissing = !item.to || !item.to.includes('@');

                  return (
                    <tr key={item.dutyKey} className="hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-white">
                        {item.invigilatorName}
                        {item.designation && (
                          <span className="block text-[10px] font-normal text-slate-400">
                            {item.designation}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-300 font-semibold">{item.role}</td>
                      <td className="py-3 px-4 font-mono font-bold text-indigo-300">
                        {item.roomNo || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {item.to || <span className="text-rose-400 italic">Not provided</span>}
                      </td>
                      <td className="py-3 px-4">
                        {isMissing ? (
                          <Badge className="bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[11px] font-bold">
                            Missing Email
                          </Badge>
                        ) : isSent ? (
                          <div className="flex flex-col gap-0.5">
                            <Badge className="w-fit bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Sent
                            </Badge>
                            {log?.reminder_sent_at && (
                              <span className="text-[10px] text-slate-400">
                                {new Date(log.reminder_sent_at).toLocaleString()}
                              </span>
                            )}
                          </div>
                        ) : log?.reminder_status === 'Failed' ? (
                          <Badge
                            title={log.reminder_error || 'Failed'}
                            className="bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[11px] font-bold"
                          >
                            Failed
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold">
                            Pending
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
