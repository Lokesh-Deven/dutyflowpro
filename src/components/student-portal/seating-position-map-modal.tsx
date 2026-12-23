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
      <DialogContent className="w-[calc(100vw-16px)] max-w-[422px] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-[#262626] text-slate-900 dark:text-slate-100 p-0 rounded-2xl overflow-hidden shadow-2xl shadow-black/40 dark:shadow-black/80">
        {/* Header */}
        <DialogHeader className="px-4 pt-3.5 pb-2.5 bg-slate-50 dark:bg-[#000000] border-b border-slate-200 dark:border-[#1E1E1E] text-left">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div className="min-w-0">
              <DialogTitle className="font-headline font-black text-base tracking-wide text-slate-900 dark:text-white uppercase flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                <span>ROOM {roomNo}</span>
              </DialogTitle>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                {subjectName ? `${subjectName} • ` : ''}
                {hasMiddleColumn
                  ? `${effectiveLeftCount}L • ${effectiveMiddleCount}M • ${effectiveRightCount}R`
                  : `${effectiveLeftCount}L • ${effectiveRightCount}R (2-Col)`}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* 3D Isometric Classroom Canvas */}
        <div
          className="px-2.5 pt-3 pb-2.5 overflow-x-hidden overflow-y-auto max-h-[68dvh] bg-slate-100/90 dark:bg-[radial-gradient(ellipse_at_top,_rgba(55,48,163,0.18),_rgba(0,0,0,1)_72%)]"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
        >
          <div style={{ perspective: '820px' }}>
            <div
              className="w-full rounded-2xl border border-slate-300/90 dark:border-[#2A2A2A] bg-white dark:bg-[#141414] p-2 shadow-[0_14px_28px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_28px_rgba(0,0,0,0.7)]"
              style={{
                transform: isCompactRoom ? 'rotateX(11deg)' : 'rotateX(15deg)',
                transformOrigin: '50% 0%',
              }}
            >
              {/* Front Board / Teacher's Desk */}
              <div className={cn(isCompactRoom ? 'mb-2' : 'mb-3', 'space-y-1')}>
                <div className="w-full rounded-lg bg-gradient-to-b from-slate-800 to-slate-900 border border-slate-600/80 border-b-[3px] border-b-slate-950 py-1 text-center shadow-inner">
                  <span className="text-[9px] font-black uppercase tracking-[0.18em] text-indigo-200">
                    Front Board / Teacher&apos;s Desk
                  </span>
                </div>
                <div className="flex items-center justify-center">
                  <div className="w-16 h-2 rounded-sm bg-amber-900/70 border border-amber-700/60 border-b-[2px] border-b-amber-950 shadow-sm" />
                </div>
              </div>

              {/* Dynamic 2-Column (with wide central aisle) or 3-Column Bench Layout */}
              <div
                className={cn(
                  'grid items-start',
                  hasMiddleColumn ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 gap-6 px-1.5'
                )}
              >
                {columns.map((col) => {
                  const rows = Array.from({ length: col.count }, (_, i) => i + 1);
                  return (
                    <div key={col.key} className="space-y-1">
                      {/* Column Header */}
                      <div className="text-center text-[9px] font-black uppercase tracking-wider text-slate-400 pb-0.5">
                        {col.title} ({col.count})
                      </div>

                      {/* Exact benches for this column */}
                      <div className={cn(isCompactRoom ? 'space-y-2' : 'space-y-2.5')}>
                        {rows.map((rowNum) => {
                          const benchCode = `${col.prefix}${rowNum}`;
                          const isMyBench = col.key === targetCol && rowNum === targetRow;
                          const zones: SeatZone[] = ['SIDE_A', 'CENTER', 'SIDE_B'];

                          return (
                            <div
                              key={benchCode}
                              className={cn(
                                'relative rounded-lg border px-1 pb-1 transition-all',
                                isCompactRoom ? 'pt-1.5' : 'pt-2',
                                isMyBench
                                  ? 'bg-indigo-950/90 border-rose-400 border-b-[3px] border-b-rose-700 shadow-[0_0_16px_rgba(244,63,94,0.45)] ring-2 ring-rose-500/35 z-20'
                                  : 'bg-slate-800/80 border-slate-700/90 border-b-[3px] border-b-slate-950 opacity-85'
                              )}
                            >
                              {/* Bench Label */}
                              <span
                                className={cn(
                                  'absolute -top-1.5 left-1 px-1 rounded text-[7.5px] font-mono font-black leading-tight',
                                  isMyBench
                                    ? 'bg-rose-600 text-white shadow-sm'
                                    : 'bg-slate-950 text-slate-400 border border-slate-700/80'
                                )}
                              >
                                {benchCode}
                              </span>

                              {/* 3 Seat Zones per Bench */}
                              <div className="grid grid-cols-3 gap-0.5 mt-0.5">
                                {zones.map((zone) => {
                                  const isMySeat = isMyBench && zone === targetZone;
                                  const shortLabel =
                                    zone === 'SIDE_A' ? 'A' : zone === 'CENTER' ? 'C' : 'B';

                                  return (
                                    <div
                                      key={zone}
                                      className={cn(
                                        'relative rounded-[4px] flex items-center justify-center font-bold border',
                                        isCompactRoom ? 'h-5 text-[7.5px]' : 'h-6 text-[8px]',
                                        isMySeat
                                          ? 'bg-rose-500/30 border-rose-400 text-white shadow-inner'
                                          : isMyBench
                                            ? 'bg-indigo-900/50 border-indigo-700/70 text-indigo-300'
                                            : 'bg-slate-900/70 border-slate-700/60 text-slate-500'
                                      )}
                                    >
                                      <span>{shortLabel}</span>

                                      {/* Bold 3D Red Map Pin + Floating Callout */}
                                      {isMySeat && (
                                        <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center">
                                          <div className="whitespace-nowrap px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[8px] font-black tracking-tight shadow-lg shadow-rose-950/80 border border-rose-300/60">
                                            This is your seat
                                          </div>
                                          <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[4px] border-t-rose-600" />
                                          <MapPin
                                            className="w-4 h-4 text-rose-500 fill-rose-600 drop-shadow-[0_4px_6px_rgba(0,0,0,0.9)] -mt-0.5 animate-bounce"
                                            strokeWidth={2.4}
                                          />
                                        </div>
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

          {/* Seat Zone Legend */}
          <div className="mt-3 flex items-center justify-center gap-3 text-[10px] font-semibold text-slate-400">
            <span><strong className="text-slate-200">A</strong> = Side A</span>
            <span><strong className="text-slate-200">C</strong> = Center</span>
            <span><strong className="text-slate-200">B</strong> = Side B</span>
          </div>
        </div>

        {/* Bottom Summary Bar + Done Button */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-[#000000] border-t border-slate-200 dark:border-[#1E1E1E] flex items-center justify-between gap-2.5">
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
            className="h-8 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
