"use client";

import React, { useState, useMemo } from 'react';
import { useStudentSeating } from '@/lib/student-seating-context';
import { SeatingMasterRoom } from '@/lib/student-seating-types';
import { AddRoomDialog } from '@/components/dashboard/student-seating/add-room-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DoorOpen, Plus, Pencil, Trash2, ShieldAlert, CheckCircle2, Save, CheckCheck, Lock, Unlock, AlertTriangle, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

export default function MasterRoomsPage() {
  const {
    rooms,
    addRoom,
    updateRoom,
    deleteRoom,
    clearRooms,
    isRoomsLocked,
    toggleRoomsLock,
    isRoomInUse,
    saveRoomsToStorage,
    isRoomsCloudSynced,
  } = useStudentSeating();
  const { toast } = useToast();
  const { profile, user } = useAuth();
  const institutionName =
    (profile?.institution_name && profile.institution_name !== 'Guest Profile'
      ? profile.institution_name
      : null) ||
    (user?.user_metadata?.institution_name as string) ||
    'Institution';

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<SeatingMasterRoom | null>(null);
  const [roomToDelete, setRoomToDelete] = useState<SeatingMasterRoom | null>(null);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [isUnlockConfirmOpen, setIsUnlockConfirmOpen] = useState(false);

  // Persistence and dirty state
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Compute aggregate totals across all configured rooms (excluding 1/Bench)
  const totals = useMemo(() => {
    return rooms.reduce(
      (acc, r) => ({
        leftBenches: acc.leftBenches + (Number(r.leftBenches) || 0),
        middleBenches: acc.middleBenches + (Number(r.middleBenches) || 0),
        rightBenches: acc.rightBenches + (Number(r.rightBenches) || 0),
        totalBenches: acc.totalBenches + (Number(r.totalBenches) || 0),
        capacityTwo: acc.capacityTwo + (Number(r.capacityTwo) || 0),
        capacityThree: acc.capacityThree + (Number(r.capacityThree) || 0),
      }),
      {
        leftBenches: 0,
        middleBenches: 0,
        rightBenches: 0,
        totalBenches: 0,
        capacityTwo: 0,
        capacityThree: 0,
      }
    );
  }, [rooms]);

  const handleSaveAllRooms = async () => {
    setIsSaving(true);
    try {
      const ok = await saveRoomsToStorage();
      if (ok) {
        setHasUnsavedChanges(false);
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setLastSavedAt(timeStr);
        toast({
          title: "Added Rooms Saved Successfully",
          description: `All ${rooms.length} examination rooms have been saved.`,
        });
      } else {
        toast({
          variant: "destructive",
          title: "Save Failed",
          description: "Could not save examination rooms. Please try again.",
        });
      }
    } catch {
      toast({
        variant: "destructive",
        title: "Save Error",
        description: "An unexpected error occurred while saving examination rooms.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleLock = async () => {
    if (!isRoomsLocked) {
      if (hasUnsavedChanges) {
        await handleSaveAllRooms();
      }
      toggleRoomsLock();
      toast({
        title: "Saved Rooms Locked",
        description: "Examination rooms are now locked against modifications. Add, edit, and delete are secured.",
      });
    } else {
      setIsUnlockConfirmOpen(true);
    }
  };

  const confirmUnlock = () => {
    toggleRoomsLock();
    setIsUnlockConfirmOpen(false);
    toast({
      title: "Rooms Unlocked",
      description: "Examination rooms are now unlocked. You can add, edit, or delete rooms.",
    });
  };

  const handleClearAllRooms = () => {
    if (isRoomsLocked) {
      toast({
        variant: "destructive",
        title: "Rooms Are Locked",
        description: "Please unlock examination rooms before clearing all rooms.",
      });
      return;
    }
    clearRooms();
    setHasUnsavedChanges(false);
    setIsClearConfirmOpen(false);
    toast({
      title: "All Rooms Cleared",
      description: "All examination rooms have been cleared successfully.",
    });
  };

  const handleSaveRoom = (
    roomNo: string,
    leftBenches: number,
    middleBenches: number | undefined,
    rightBenches: number
  ) => {
    if (isRoomsLocked) {
      toast({
        variant: "destructive",
        title: "Rooms Locked",
        description: "Unlock saved rooms before modifying examination rooms.",
      });
      return;
    }
    if (editingRoom) {
      updateRoom(editingRoom.id, roomNo, leftBenches, middleBenches, rightBenches);
      setHasUnsavedChanges(true);
      toast({
        title: "Room Updated",
        description: `Room ${roomNo} has been updated.`,
      });
      setEditingRoom(null);
    } else {
      // Check duplicate room number
      const exists = rooms.some((r) => r.roomNo.toLowerCase() === roomNo.toLowerCase());
      if (exists) {
        toast({
          variant: "destructive",
          title: "Duplicate Room",
          description: `Room ${roomNo} already exists in Examination Rooms.`,
        });
        return;
      }

      addRoom(roomNo, leftBenches, middleBenches, rightBenches);
      setHasUnsavedChanges(true);
      const total = leftBenches + (middleBenches || 0) + rightBenches;
      toast({
        title: "Room Added",
        description: `Room ${roomNo} with ${total} benches added.`,
      });
    }
  };

  const confirmDelete = () => {
    if (!roomToDelete) return;
    if (isRoomsLocked) {
      toast({
        variant: "destructive",
        title: "Rooms Locked",
        description: "Unlock saved rooms before deleting rooms.",
      });
      setRoomToDelete(null);
      return;
    }
    deleteRoom(roomToDelete.id);
    setHasUnsavedChanges(true);
    toast({
      title: "Room Deleted",
      description: `Room ${roomToDelete.roomNo} has been deleted.`,
    });
    setRoomToDelete(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner - Sticky Top Panel */}
      <div className="sticky top-16 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-[#f4f6fa]/95 dark:bg-[#0b0f19]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-2xs transition-all">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400 rounded-lg">
                <DoorOpen className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-headline text-2xl font-black tracking-tight text-slate-800 dark:text-slate-100">
                    Examination Rooms
                  </h1>
                  {isRoomsLocked ? (
                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/40 text-[10px] px-2 py-0.5 font-semibold rounded-full gap-1">
                      <Lock className="w-3 h-3 text-amber-600" /> Saved Rooms Locked
                    </Badge>
                  ) : hasUnsavedChanges ? (
                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/40 text-[10px] px-2 py-0.5 font-semibold rounded-full animate-pulse">
                      Unsaved Room Additions
                    </Badge>
                  ) : lastSavedAt ? (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-300/40 text-[10px] px-2 py-0.5 font-semibold rounded-full hidden sm:inline-flex">
                      <CheckCheck className="w-3 h-3 mr-1 text-emerald-600" /> Saved at {lastSavedAt}
                    </Badge>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div>
            <Button
              onClick={() => {
                if (isRoomsLocked) {
                  toast({
                    title: "Rooms Locked",
                    description: "Unlock saved rooms first to add new examination rooms.",
                  });
                  return;
                }
                setEditingRoom(null);
                setIsAddOpen(true);
              }}
              disabled={isRoomsLocked}
              className={cn(
                "text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-xs transition-colors",
                isRoomsLocked
                  ? "bg-slate-400 cursor-not-allowed opacity-75"
                  : "bg-[#1E2A5E] hover:bg-[#151D42]"
              )}
              title={isRoomsLocked ? "Unlock rooms to add new ones" : "Add Room"}
            >
              {isRoomsLocked ? <Lock className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              Add Room
            </Button>
          </div>
        </div>
      </div>

      {/* Rooms Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="font-headline font-bold text-sm text-slate-800 dark:text-slate-100">
            All Configured Rooms ({rooms.length})
          </div>
          <span className="text-xs text-slate-400 dark:text-slate-500">
            Capacities calculated as: 2&times; (Total&times;2), 3&times; (Total&times;3)
          </span>
        </div>

        {rooms.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <DoorOpen className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">No Examination Rooms Configured</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Click &ldquo;+ Add Room&rdquo; to add your examination halls and specify left and right benches.
            </p>
            <Button
              size="sm"
              onClick={() => {
                if (isRoomsLocked) {
                  toast({
                    title: "Rooms Locked",
                    description: "Unlock saved rooms to add examination rooms.",
                  });
                  return;
                }
                setIsAddOpen(true);
              }}
              disabled={isRoomsLocked}
              className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs"
            >
              + Add First Room
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-3 text-center w-12">Sl No</th>
                  <th className="py-3 px-4">Room No.</th>
                  <th className="py-3 px-3 text-center">Left Benches</th>
                  <th className="py-3 px-3 text-center">Middle Benches</th>
                  <th className="py-3 px-3 text-center">Right Benches</th>
                  <th className="py-3 px-3 text-center font-black text-slate-800 dark:text-slate-100">Total Benches</th>
                  <th className="py-3 px-3 text-center text-purple-700 dark:text-purple-300 bg-purple-50/50 dark:bg-purple-950/20">Capacity — 2/Bench</th>
                  <th className="py-3 px-3 text-center text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/20">Capacity — 3/Bench</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-4 text-center w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-medium text-slate-700 dark:text-slate-200">
                {rooms.map((room, idx) => {
                  const inUse = isRoomInUse(room.id);
                  return (
                    <tr key={room.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-3 text-center text-slate-400 dark:text-slate-500 font-bold">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-headline font-black text-xs text-slate-900 dark:text-white">
                        {room.roomNo}
                      </td>
                      <td className="py-3 px-3 text-center">{room.leftBenches}</td>
                      <td className="py-3 px-3 text-center">
                        {room.middleBenches && room.middleBenches > 0 ? (
                          <span className="font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-md border border-indigo-200/60 dark:border-indigo-800/60">
                            {room.middleBenches}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500 italic">Nil</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">{room.rightBenches}</td>
                      <td className="py-3 px-3 text-center font-bold text-slate-900 dark:text-white bg-slate-50/30 dark:bg-slate-800/30">
                        {room.totalBenches}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-purple-700 dark:text-purple-300 bg-purple-50/30 dark:bg-purple-950/20">
                        {room.capacityTwo}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-blue-700 dark:text-blue-300 bg-blue-50/30 dark:bg-blue-950/20">
                        {room.capacityThree}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge
                          variant="outline"
                          className={inUse ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 text-[10px]" : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[10px]"}
                        >
                          {inUse ? "In Allocation" : "Available"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={isRoomsLocked}
                            onClick={() => {
                              if (isRoomsLocked) return;
                              setEditingRoom(room);
                              setIsAddOpen(true);
                            }}
                            className={cn(
                              "h-7 w-7",
                              isRoomsLocked
                                ? "text-slate-300 dark:text-slate-600 cursor-not-allowed"
                                : "text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                            )}
                            title={isRoomsLocked ? "Saved rooms are locked" : "Edit Room"}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={isRoomsLocked}
                            onClick={() => {
                              if (isRoomsLocked) return;
                              setRoomToDelete(room);
                            }}
                            className={cn(
                              "h-7 w-7",
                              isRoomsLocked
                                ? "text-slate-300 dark:text-slate-600 cursor-not-allowed"
                                : "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            )}
                            title={isRoomsLocked ? "Saved rooms are locked" : "Delete Room"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {rooms.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 font-bold text-slate-800 dark:text-slate-100">
                  <tr>
                    <td colSpan={2} className="py-3 px-4 font-headline font-black text-xs text-slate-900 dark:text-white tracking-wide uppercase">
                      Total ({rooms.length} Rooms)
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {totals.leftBenches}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {totals.middleBenches > 0 ? totals.middleBenches : '—'}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                      {totals.rightBenches}
                    </td>
                    <td className="py-3 px-3 text-center font-black text-slate-950 dark:text-white bg-slate-200/70 dark:bg-slate-700/60 text-xs">
                      {totals.totalBenches}
                    </td>
                    <td className="py-3 px-3 text-center font-black text-purple-900 dark:text-purple-200 bg-purple-100/70 dark:bg-purple-950/60 text-xs">
                      {totals.capacityTwo}
                    </td>
                    <td className="py-3 px-3 text-center font-black text-blue-900 dark:text-blue-200 bg-blue-100/70 dark:bg-blue-950/60 text-xs">
                      {totals.capacityThree}
                    </td>
                    <td className="py-3 px-3 text-center text-slate-400 font-normal">—</td>
                    <td className="py-3 px-4 text-center text-slate-400 font-normal">—</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Table Footer Bar & Totals Summary */}
        {rooms.length > 0 ? (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
            {/* Total Metric Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3.5">
              {/* Total Rooms Card (replaced Total Benches) */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3 shadow-2xs relative overflow-hidden">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Total Rooms
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                  {rooms.length}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  {rooms.length} Active Examination {rooms.length === 1 ? 'Hall' : 'Halls'}
                </div>
              </div>

              {/* Total Benches Card (replaced Capacity 1/Bench) */}
              <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/50 rounded-lg p-3 shadow-2xs relative overflow-hidden">
                <div className="absolute top-0 right-0 w-12 h-12 bg-indigo-50 dark:bg-indigo-950/30 rounded-bl-full pointer-events-none -mr-2 -mt-2" />
                <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Total Benches</span>
                </div>
                <div className="text-2xl font-black text-indigo-900 dark:text-indigo-100 mt-0.5">
                  {totals.totalBenches}
                </div>
                <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium mt-0.5">
                  {totals.leftBenches} Left{totals.middleBenches > 0 ? ` + ${totals.middleBenches} Middle` : ''} + {totals.rightBenches} Right
                </div>
              </div>

              {/* 2/Bench Capacity Card */}
              <div className="bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/50 rounded-lg p-3 shadow-2xs relative overflow-hidden">
                <div className="absolute top-0 right-0 w-12 h-12 bg-purple-50 dark:bg-purple-950/30 rounded-bl-full pointer-events-none -mr-2 -mt-2" />
                <div className="text-[10px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Capacity (2/Bench)</span>
                  <Badge variant="outline" className="bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 text-[9px] px-1 py-0 h-4">
                    2&times;
                  </Badge>
                </div>
                <div className="text-2xl font-black text-purple-900 dark:text-purple-100 mt-0.5">
                  {totals.capacityTwo}
                </div>
                <div className="text-[11px] text-purple-600 dark:text-purple-400 font-medium mt-0.5">
                  Max students at 2 per bench
                </div>
              </div>

              {/* 3/Bench Capacity Card */}
              <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900/50 rounded-lg p-3 shadow-2xs relative overflow-hidden">
                <div className="absolute top-0 right-0 w-12 h-12 bg-blue-50 dark:bg-blue-950/30 rounded-bl-full pointer-events-none -mr-2 -mt-2" />
                <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Capacity (3/Bench)</span>
                  <Badge variant="outline" className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-[9px] px-1 py-0 h-4">
                    3&times;
                  </Badge>
                </div>
                <div className="text-2xl font-black text-blue-900 dark:text-blue-100 mt-0.5">
                  {totals.capacityThree}
                </div>
                <div className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-0.5">
                  Max students at 3 per bench
                </div>
              </div>
            </div>

            {/* Bottom Actions Row */}
            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                <span>Total Configured Rooms: <strong className="text-slate-800 dark:text-slate-100">{rooms.length}</strong></span>
                {isRoomsLocked && (
                  <Badge variant="outline" className="bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[10px] font-bold gap-1 ml-2">
                    <Lock className="w-3 h-3 text-amber-600" /> Locked
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsClearConfirmOpen(true)}
                  disabled={rooms.length === 0 || isRoomsLocked || isSaving}
                  className="h-8 px-3 text-xs font-bold rounded-lg border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-800 transition-all gap-1.5 shadow-2xs disabled:opacity-50"
                  title={isRoomsLocked ? "Unlock rooms before clearing" : "Clear all configured rooms"}
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>Clear All Rooms</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleToggleLock}
                  disabled={rooms.length === 0 || isSaving}
                  className={cn(
                    "h-8 px-3 text-xs font-bold rounded-lg transition-all gap-1.5 shadow-2xs",
                    isRoomsLocked
                      ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 font-bold"
                      : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold"
                  )}
                  title={isRoomsLocked ? "Click to unlock saved rooms" : "Lock the saved rooms against modifications"}
                >
                  {isRoomsLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Lock the Saved Room</span>
                      <Badge className="ml-1 bg-amber-200 text-amber-900 border-none text-[9px] px-1 py-0">
                        Locked
                      </Badge>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                      <span>Lock the Saved Room</span>
                    </>
                  )}
                </Button>

                <Button
                  size="sm"
                  onClick={handleSaveAllRooms}
                  disabled={isSaving}
                  className={cn(
                    "h-8 px-4 text-xs font-bold rounded-lg transition-all gap-1.5 shadow-xs",
                    hasUnsavedChanges
                      ? "bg-[#6342e8] hover:bg-[#5232d6] text-white"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  )}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{hasUnsavedChanges ? "Save Added Rooms" : "Rooms Saved"}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={rooms.length === 0 || isDownloadingPdf}
                  onClick={() => {
                    if (rooms.length === 0) return;
                    setIsDownloadingPdf(true);
                    try {
                      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
                      const pageWidth = doc.internal.pageSize.getWidth();

                      doc.setFont('helvetica', 'bold');
                      doc.setFontSize(13);
                      doc.setTextColor(0, 0, 0);
                      doc.text(institutionName.toUpperCase(), pageWidth / 2, 15, { align: 'center' });

                      doc.setFontSize(10.5);
                      doc.text('EXAMINATION ROOMS LIST', pageWidth / 2, 21.5, { align: 'center' });

                      doc.setFont('helvetica', 'normal');
                      doc.setFontSize(8.5);
                      doc.text(
                        `Total Rooms: ${rooms.length}   |   Total Benches: ${totals.totalBenches}   |   Capacity (2/Bench): ${totals.capacityTwo}   |   Capacity (3/Bench): ${totals.capacityThree}`,
                        pageWidth / 2,
                        27,
                        { align: 'center' }
                      );

                      doc.setDrawColor(0, 0, 0);
                      doc.setLineWidth(0.4);
                      doc.line(14, 30, pageWidth - 14, 30);

                      const body = rooms.map((r, idx) => [
                        idx + 1,
                        r.roomNo,
                        r.leftBenches,
                        r.middleBenches && r.middleBenches > 0 ? r.middleBenches : 'Nil',
                        r.rightBenches,
                        r.totalBenches,
                        r.capacityTwo,
                        r.capacityThree,
                        isRoomInUse(r.id) ? 'In Allocation' : 'Available',
                      ]);

                      (doc as any).autoTable({
                        startY: 34,
                        head: [['#', 'Room No.', 'Left', 'Middle', 'Right', 'Benches', 'Cap (2/B)', 'Cap (3/B)', 'Status']],
                        body,
                        foot: [[
                          '',
                          'TOTAL',
                          totals.leftBenches,
                          totals.middleBenches,
                          totals.rightBenches,
                          totals.totalBenches,
                          totals.capacityTwo,
                          totals.capacityThree,
                          `${rooms.length} Rooms`,
                        ]],
                        theme: 'grid',
                        headStyles: {
                          fillColor: [240, 240, 240],
                          textColor: [0, 0, 0],
                          fontSize: 8,
                          fontStyle: 'bold',
                          halign: 'center',
                          lineColor: [0, 0, 0],
                          lineWidth: 0.25,
                        },
                        bodyStyles: {
                          fillColor: [255, 255, 255],
                          textColor: [0, 0, 0],
                          fontSize: 8,
                          halign: 'center',
                        },
                        footStyles: {
                          fillColor: [245, 245, 245],
                          textColor: [0, 0, 0],
                          fontSize: 8,
                          fontStyle: 'bold',
                          halign: 'center',
                          lineColor: [0, 0, 0],
                          lineWidth: 0.25,
                        },
                        columnStyles: {
                          0: { cellWidth: 10 },
                          1: { halign: 'left', fontStyle: 'bold', cellWidth: 28 },
                        },
                        styles: {
                          lineColor: [120, 120, 120],
                          lineWidth: 0.2,
                          cellPadding: 2,
                        },
                        margin: { left: 14, right: 14 },
                      });

                      doc.save('Examination_Rooms_List.pdf');
                      toast({
                        title: 'PDF Downloaded',
                        description: `Exported ${rooms.length} examination rooms in black & white printable PDF.`,
                      });
                    } catch (err: any) {
                      toast({
                        variant: 'destructive',
                        title: 'Export Failed',
                        description: err?.message || 'Could not generate Examination Rooms PDF.',
                      });
                    } finally {
                      setIsDownloadingPdf(false);
                    }
                  }}
                  className="h-8 px-3.5 text-xs font-bold rounded-lg border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 gap-1.5 shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloadingPdf ? 'Generating...' : 'Download PDF'}</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>No rooms configured yet.</span>
          </div>
        )}
      </div>

      {/* Add / Edit Room Modal */}
      <AddRoomDialog
        open={isAddOpen}
        onOpenChange={(open) => {
          setIsAddOpen(open);
          if (!open) setEditingRoom(null);
        }}
        roomToEdit={editingRoom}
        onSave={handleSaveRoom}
      />

      {/* Clear All Rooms Confirmation Dialog */}
      <AlertDialog
        open={isClearConfirmOpen}
        onOpenChange={setIsClearConfirmOpen}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <AlertDialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <AlertDialogTitle className="font-headline text-lg font-bold text-slate-900 dark:text-white">
                Clear All Examination Rooms?
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Are you sure you want to clear all <strong>{rooms.length}</strong> configured examination rooms? This will remove all rooms and their bench configurations from the system. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs h-9">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearAllRooms}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-9"
            >
              Clear All Rooms
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unlock Rooms Confirmation Dialog */}
      <AlertDialog
        open={isUnlockConfirmOpen}
        onOpenChange={setIsUnlockConfirmOpen}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <AlertDialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-lg">
                <Unlock className="w-5 h-5" />
              </div>
              <AlertDialogTitle className="font-headline text-lg font-bold text-slate-900 dark:text-white">
                Unlock Examination Rooms?
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Examination rooms are currently locked against edits. Unlocking will allow adding, editing, and deleting rooms.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs h-9">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmUnlock}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-9"
            >
              Unlock Rooms
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(roomToDelete)}
        onOpenChange={(open) => {
          if (!open) setRoomToDelete(null);
        }}
      >
        <AlertDialogContent className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <AlertDialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-lg">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <AlertDialogTitle className="font-headline text-lg font-bold text-slate-900 dark:text-white">
                Delete Room {roomToDelete?.roomNo}?
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {roomToDelete && isRoomInUse(roomToDelete.id) ? (
                <span className="text-rose-600 font-semibold block">
                  &bull; Warning: This room is currently assigned in one or more saved seating allocations. Deleting it may impact existing records.
                </span>
              ) : (
                "Are you sure you want to delete this room from the Examination Rooms list? This action cannot be undone."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs h-9">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-9"
            >
              Confirm Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
