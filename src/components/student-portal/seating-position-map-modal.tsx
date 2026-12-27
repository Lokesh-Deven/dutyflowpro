'use client';

import React, { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SeatingPositionMapModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomNo: string;
  benchNumber: string; // e.g. "R8", "L1", "M2"
  benchSide?: 'LEFT' | 'MIDDLE' | 'RIGHT';
  position?: string; // "Side A" | "Center" | "Side B" | "Left" | "Right"
  subjectName?: string;
  /** Exact configured bench counts from Examination Rooms (Supabase) */
  leftCount?: number;
  middleCount?: number;
  rightCount?: number;
}

type ColumnKey = 'LEFT' | 'MIDDLE' | 'RIGHT';
type SeatZone = 'SIDE_A' | 'CENTER' | 'SIDE_B';

function parseBenchInfo(
  benchNumber?: string,
  benchSide?: 'LEFT' | 'MIDDLE' | 'RIGHT'
): { column: ColumnKey; row: number; code: string } {
  const cleaned = (benchNumber || '').replace(/\s*\(?\bRow\s*\d+\b\)?/gi, '').trim().toUpperCase();
  const match = cleaned.match(/^([LMR])(\d+)$/);
  if (match) {
    const letter = match[1];
    const row = Math.max(1, parseInt(match[2], 10));
    const column: ColumnKey = letter === 'L' ? 'LEFT' : letter === 'M' ? 'MIDDLE' : 'RIGHT';
    return { column, row, code: `${letter}${row}` };
  }
  const numOnly = cleaned.match(/(\d+)/);
  const row = numOnly ? Math.max(1, parseInt(numOnly[1], 10)) : 1;
  const column: ColumnKey = benchSide || 'LEFT';
  const letter = column === 'LEFT' ? 'L' : column === 'MIDDLE' ? 'M' : 'R';
  return { column, row, code: cleaned || `${letter}${row}` };
}

function parseSeatZone(position?: string): { zone: SeatZone; label: string } {
  const p = (position || '').trim().toLowerCase();
  if (p === 'center' || p === 'middle' || p === 'c' || p === 'm') {
    return { zone: 'CENTER', label: 'Center' };
  }
  if (p === 'side b' || p === 'side_b' || p === 'right' || p === 'r' || p === 'b') {
    return { zone: 'SIDE_B', label: 'Side B' };
  }
  return { zone: 'SIDE_A', label: 'Side A' };
}

export function SeatingPositionMapModal({
  open,
  onOpenChange,
  roomNo,
  benchNumber,
  benchSide,
  position,
  subjectName,
  leftCount,
  middleCount,
  rightCount,
}: SeatingPositionMapModalProps) {
  const { column: targetCol, row: targetRow, code: targetBenchCode } = useMemo(
    () => parseBenchInfo(benchNumber, benchSide),
    [benchNumber, benchSide]
  );

  const { zone: targetZone, label: targetSeatLabel } = useMemo(
    () => parseSeatZone(position),
    [position]
  );

  // Determine exact configured bench count per column (supporting uneven Left/Right columns)
  // Never truncate the unseated side to 4 when the room has no explicit count yet.
  const hasExplicitLeft = typeof leftCount === 'number' && leftCount > 0;
  const hasExplicitRight = typeof rightCount === 'number' && rightCount > 0;
  const symmetricFallback = Math.max(targetRow, leftCount || 0, rightCount || 0, 4);

  const effectiveLeftCount = useMemo(() => {
    const base = hasExplicitLeft ? leftCount! : symmetricFallback;
    return targetCol === 'LEFT' ? Math.max(base, targetRow) : base;
  }, [hasExplicitLeft, leftCount, symmetricFallback, targetCol, targetRow]);

  const effectiveMiddleCount = useMemo(() => {
    if (targetCol === 'MIDDLE') {
      const base = typeof middleCount === 'number' && middleCount > 0 ? middleCount : targetRow;
      return Math.max(base, targetRow);
    }
    if (typeof middleCount === 'number') {
      return Math.max(0, middleCount);
    }
    return 0; // Omit middle column if unconfigured / 0
  }, [middleCount, targetCol, targetRow]);

  const effectiveRightCount = useMemo(() => {
    const base = hasExplicitRight ? rightCount! : symmetricFallback;
    return targetCol === 'RIGHT' ? Math.max(base, targetRow) : base;
  }, [hasExplicitRight, rightCount, symmetricFallback, targetCol, targetRow]);

  const hasMiddleColumn = effectiveMiddleCount > 0;
  const maxRows = Math.max(effectiveLeftCount, effectiveMiddleCount, effectiveRightCount);
  const isCompactRoom = maxRows >= 7;

  const columns = useMemo(
    () =>
      hasMiddleColumn
        ? [
            { key: 'LEFT' as ColumnKey, prefix: 'L', title: 'Left', count: effectiveLeftCount },
            { key: 'MIDDLE' as ColumnKey, prefix: 'M', title: 'Middle', count: effectiveMiddleCount },
            { key: 'RIGHT' as ColumnKey, prefix: 'R', title: 'Right', count: effectiveRightCount },
          ]
        : [
            { key: 'LEFT' as ColumnKey, prefix: 'L', title: 'Left', count: effectiveLeftCount },
            { key: 'RIGHT' as ColumnKey, prefix: 'R', title: 'Right', count: effectiveRightCount },
          ],
    [hasMiddleColumn, effectiveLeftCount, effectiveMiddleCount, effectiveRightCount]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-16px)] max-w-[426px] bg-white dark:bg-[#070B12] border border-slate-200 dark:border-slate-800/90 text-slate-900 dark:text-slate-100 p-0 rounded-2xl overflow-hidden shadow-2xl shadow-black/40 dark:shadow-black/85">
        {/* Sleek Glassmorphic Header + Compact Top Seat Summary Pill */}
        <DialogHeader className="px-4 pt-3.5 pb-3 bg-gradient-to-b from-slate-50 to-white dark:from-[#0E1624]/95 dark:to-[#090E18]/95 border-b border-slate-200/90 dark:border-slate-800/80 text-left backdrop-blur-md">
          <div className="flex items-start justify-between gap-2 pr-6">
            <div className="min-w-0">
              <DialogTitle className="font-headline font-black text-base tracking-wide text-slate-900 dark:text-white uppercase flex items-center gap-1.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/35 shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                </span>
                <span>ROOM {roomNo}</span>
              </DialogTitle>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5 pl-7.5">
                {subjectName ? `${subjectName} • ` : ''}
                {hasMiddleColumn
                  ? `${effectiveLeftCount}L • ${effectiveMiddleCount}M • ${effectiveRightCount}R`
                  : `${effectiveLeftCount}L • ${effectiveRightCount}R (2-Col)`}
              </p>
            </div>
          </div>

          {/* Compact Top Seat Summary Pill */}
          <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/12 px-3 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-[11px] font-extrabold tracking-tight text-emerald-800 dark:text-emerald-300 truncate">
              Room {roomNo}
              <span className="mx-1.5 text-emerald-500/70">•</span>
              Bench {targetBenchCode}
              <span className="mx-1.5 text-emerald-500/70">•</span>
              {targetSeatLabel}
            </span>
          </div>
        </DialogHeader>

        {/* 3D Isometric Classroom Canvas */}
        <div
          className="px-2.5 pt-4 pb-2.5 overflow-x-hidden overflow-y-auto max-h-[65dvh] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.08),_rgba(241,245,249,1)_68%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_rgba(7,11,18,1)_66%)]"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
        >
          <div style={{ perspective: '900px' }}>
            <div
              className="relative w-full rounded-2xl border border-slate-300/90 dark:border-slate-700/70 bg-gradient-to-b from-white via-slate-50/95 to-slate-100/95 dark:from-[#111A2B] dark:via-[#0D1524] dark:to-[#0A101C] p-2.5 shadow-[0_18px_36px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_20px_40px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)]"
              style={{
                transform: isCompactRoom ? 'rotateX(10deg)' : 'rotateX(14deg)',
                transformOrigin: '50% 0%',
              }}
            >
              {/* Front / Board Orientation & Teacher's Desk */}
              <div className={cn(isCompactRoom ? 'mb-2.5' : 'mb-3.5', 'space-y-1.5')}>
                <div className="relative w-full rounded-xl bg-gradient-to-b from-[#162a26] to-[#0f1f1c] border border-emerald-700/50 border-b-[3px] border-b-[#07110f] py-1.5 text-center shadow-[0_4px_12px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <span className="text-[9.5px] font-black uppercase tracking-[0.22em] text-emerald-200">
                    ▲ Front • Board
                  </span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <div className="w-20 h-2.5 rounded-[3px] bg-gradient-to-b from-amber-700/80 to-amber-900/90 border border-amber-500/40 border-b-[2px] border-b-amber-950 shadow-sm" />
                  <span className="text-[7.5px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                    Teacher&apos;s Desk
                  </span>
                </div>
              </div>

              {/* Dynamic 2-Column (with crisp central aisle) or 3-Column Bench Layout */}
              <div
                className={cn(
                  'relative grid items-start',
                  hasMiddleColumn ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 gap-7 px-1.5'
                )}
              >
                {/* Subtle Central Aisle Indicator (2-column rooms) */}
                {!hasMiddleColumn && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-4 left-1/2 -translate-x-1/2 border-l border-dashed border-slate-300/80 dark:border-slate-700/70"
                  />
                )}

                {columns.map((col) => {
                  const rows = Array.from({ length: col.count }, (_, i) => i + 1);
                  return (
                    <div key={col.key} className="space-y-1.5 min-w-0">
                      {/* Column Header Pill */}
                      <div className="flex items-center justify-center pb-0.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 border border-slate-300/70 dark:border-slate-700/70 text-[8.5px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          {col.title}
                          <span className="text-slate-400 dark:text-slate-500 font-mono">{col.count}</span>
                        </span>
                      </div>

                      {/* Exact benches for this column */}
                      <div className={cn(isCompactRoom ? 'space-y-2.5' : 'space-y-3')}>
                        {rows.map((rowNum) => {
                          const benchCode = `${col.prefix}${rowNum}`;
                          const isMyBench = col.key === targetCol && rowNum === targetRow;
                          const zones: SeatZone[] = ['SIDE_A', 'CENTER', 'SIDE_B'];

                          return (
                            <div
                              key={benchCode}
                              className={cn(
                                'relative rounded-lg border px-1 pb-1 transition-all',
                                isCompactRoom ? 'pt-2' : 'pt-2.5',
                                isMyBench
                                  ? 'bg-gradient-to-b from-red-950 to-[#2a0a0a] border-red-400 border-b-[3px] border-b-red-700 shadow-[0_0_22px_rgba(239,68,68,0.52),0_6px_12px_rgba(0,0,0,0.45)] ring-2 ring-red-400/35 z-20'
                                  : 'bg-gradient-to-b from-slate-200/90 to-slate-300/70 dark:from-slate-800/90 dark:to-slate-900/90 border-slate-300 dark:border-slate-700/80 border-b-[3px] border-b-slate-400/80 dark:border-b-black/90 shadow-[0_3px_6px_rgba(15,23,42,0.08)] dark:shadow-[0_3px_8px_rgba(0,0,0,0.45)]'
                              )}
                            >
                              {/* Bench Code Badge */}
                              <span
                                className={cn(
                                  'absolute -top-2 left-1 px-1.5 py-[1px] rounded text-[8px] font-mono font-black leading-tight tracking-tight',
                                  isMyBench
                                    ? 'bg-red-600 text-white shadow-sm shadow-red-950/60 ring-1 ring-red-200/70'
                                    : 'bg-slate-800 dark:bg-slate-950 text-slate-100 dark:text-slate-300 border border-slate-600/80 dark:border-slate-700/90'
                                )}
                              >
                                {benchCode}
                              </span>

                              {/* 3 Distinct Seat Zones per Bench (Side A / Center / Side B) */}
                              <div className="grid grid-cols-3 gap-0.5 mt-0.5">
                                {zones.map((zone) => {
                                  const isMySeat = isMyBench && zone === targetZone;
                                  const shortLabel =
                                    zone === 'SIDE_A' ? 'A' : zone === 'CENTER' ? 'C' : 'B';

                                  return (
                                    <div
                                      key={zone}
                                      className={cn(
                                        'relative rounded-[5px] flex items-center justify-center font-extrabold border transition-all',
                                        isCompactRoom ? 'h-5 text-[7.5px]' : 'h-6 text-[8.5px]',
                                        isMySeat
                                          ? 'bg-red-600 border-red-200 text-white shadow-[0_0_12px_rgba(239,68,68,0.8)] ring-1 ring-red-300/80'
                                          : isMyBench
                                            ? 'bg-red-900/45 border-red-700/60 text-red-200/85'
                                            : zone === 'CENTER'
                                              ? 'bg-slate-100/90 dark:bg-slate-950/70 border-slate-300/70 dark:border-slate-800 text-slate-500 dark:text-slate-500'
                                              : 'bg-white/90 dark:bg-slate-900/80 border-slate-300/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-400'
                                      )}
                                    >
                                      <span>{shortLabel}</span>

                                      {/* High-Contrast Red "This is your seat" Badge — docked clearly above with full bounce clearance */}
                                      {isMySeat && (
                                        <>
                                          <div className="pointer-events-none absolute -top-[48px] left-1/2 -translate-x-1/2 z-30 flex flex-col items-center">
                                            <div className="whitespace-nowrap px-2 py-0.5 rounded-md bg-red-600 text-white text-[8.5px] font-black tracking-tight shadow-[0_6px_16px_rgba(127,29,29,0.75)] border border-red-300/80">
                                              This is your seat
                                            </div>
                                            <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[4px] border-t-red-600" />
                                          </div>

                                          {/* Moving Map Pin Indicator — higher foreground layer with unobstructed bounce path */}
                                          <div className="pointer-events-none absolute -top-[22px] left-1/2 -translate-x-1/2 z-40 flex flex-col items-center">
                                            <MapPin
                                              className="w-5 h-5 text-red-300 fill-red-500 drop-shadow-[0_4px_10px_rgba(239,68,68,0.85)] animate-bounce"
                                              strokeWidth={2.4}
                                            />
                                            <span className="w-2.5 h-1 rounded-full bg-red-400/75 blur-[1px] -mt-0.5 animate-pulse" />
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Minimal, Unobtrusive Legend (Below Room Canvas — Never Covers Benches) */}
          <div className="mt-3.5 px-2 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[9.5px] font-semibold text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-slate-200 dark:bg-slate-800 text-[8px] font-black text-slate-700 dark:text-slate-200">A</span>
              Side A
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-slate-200 dark:bg-slate-800 text-[8px] font-black text-slate-700 dark:text-slate-200">C</span>
              Center
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-slate-200 dark:bg-slate-800 text-[8px] font-black text-slate-700 dark:text-slate-200">B</span>
              Side B
            </span>
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300 font-bold">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-red-500/30" />
              Your Seat
            </span>
          </div>
        </div>

        {/* Bottom Summary Bar + Done Button */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-[#090E18] border-t border-slate-200/90 dark:border-slate-800/80 flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              Room {roomNo} • {targetBenchCode} • {targetSeatLabel}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer shadow-sm shadow-emerald-950/30"
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
