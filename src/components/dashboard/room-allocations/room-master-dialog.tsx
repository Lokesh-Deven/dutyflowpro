"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAllotment } from '@/lib/allotment-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import { useToast } from '@/hooks/use-toast';
import { DoorOpen, Plus, Pencil, Trash2, Check, X, Building2, RefreshCw, CheckCircle2, ExternalLink } from 'lucide-react';
import { MasterRoom } from '@/lib/types';

interface RoomMasterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RoomMasterDialog({ open, onOpenChange }: RoomMasterDialogProps) {
  const { masterRooms, addMasterRoom, updateMasterRoom, deleteMasterRoom, syncMasterRoomsFromExaminationRooms } = useAllotment();
  const { rooms: examinationRooms } = useStudentSeating();
  const { toast } = useToast();

  const [newRoomName, setNewRoomName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  // Auto-sync on open if examinationRooms has data and masterRooms is out of sync or empty
  useEffect(() => {
    if (open && examinationRooms && examinationRooms.length > 0) {
      const hasUnsynced = examinationRooms.some(
        er => !masterRooms.some(mr => mr.name.toLowerCase() === String(er.roomNo || '').trim().toLowerCase())
      );
      if (hasUnsynced || masterRooms.length === 0) {
        syncMasterRoomsFromExaminationRooms(examinationRooms);
      }
    }
  }, [open, examinationRooms, masterRooms, syncMasterRoomsFromExaminationRooms]);

  const handleAddRoom = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newRoomName.trim();
    if (!trimmed) return;

    // Check for duplicate room name (case-insensitive)
    const exists = masterRooms.some(r => r.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      toast({
        variant: "destructive",
        title: "Room Already Exists",
        description: `Room "${trimmed}" is already in the Master Room list.`,
      });
      return;
    }

    addMasterRoom(trimmed);
    setNewRoomName('');
    toast({
      title: "Room Added",
      description: `Room "${trimmed}" has been added to Master Rooms.`,
    });
  };

  const handleStartEdit = (room: MasterRoom) => {
    setEditingId(room.id);
    setEditingName(room.name);
  };

  const handleSaveEdit = (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;

    const exists = masterRooms.some(r => r.id !== id && r.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      toast({
        variant: "destructive",
        title: "Room Already Exists",
        description: `Another room is already named "${trimmed}".`,
      });
      return;
    }

    updateMasterRoom(id, trimmed);
    setEditingId(null);
    setEditingName('');
    toast({
      title: "Room Updated",
      description: `Room updated to "${trimmed}".`,
    });
  };

  const handleDelete = (id: string, name: string) => {
    deleteMasterRoom(id);
    toast({
      title: "Room Removed",
      description: `Room "${name}" removed from Master Rooms.`,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6 overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
        <DialogHeader className="pb-2">
          <div className="flex items-center gap-2 text-[#1E2A5E] dark:text-indigo-400">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 rounded-lg">
              <DoorOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold font-headline text-slate-800 dark:text-white">
                Examination Rooms (Master List)
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Master examination rooms for all examination sessions. Auto-synced with the Examination Rooms page as the source of truth.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Source of Truth / Sync Banner */}
        {examinationRooms && examinationRooms.length > 0 ? (
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-emerald-800 dark:text-emerald-300">
                Synced with <strong>Examination Rooms</strong> ({examinationRooms.length} defined). Changes update here automatically.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  syncMasterRoomsFromExaminationRooms(examinationRooms);
                  toast({
                    title: "Re-synced with Examination Rooms",
                    description: `Successfully synchronized ${examinationRooms.length} room(s) from Examination Rooms.`,
                  });
                }}
                className="h-7 text-xs px-2.5 gap-1.5 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/50"
              >
                <RefreshCw className="w-3 h-3" />
                Re-sync
              </Button>
              <Link
                href="/dashboard/student-seating/master-rooms"
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
              >
                <span>Rooms Page</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400">
            <span>No examination rooms configured on the Examination Rooms page yet. Configure them there or add rooms manually below.</span>
            <Link
              href="/dashboard/student-seating/master-rooms"
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium shrink-0 ml-2"
            >
              <span>Open Rooms Page</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        )}

        {/* Add Room Input Form */}
        <form onSubmit={handleAddRoom} className="flex gap-2 pt-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex-1">
            <Label htmlFor="room-name" className="sr-only">Room No. / Name</Label>
            <Input
              id="room-name"
              placeholder="Enter Room No. or Name (e.g. 101, N102, Conference Room)"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              className="h-10 text-sm focus-visible:ring-[#1E2A5E] bg-white dark:bg-slate-800/50 dark:border-slate-700 dark:text-white"
            />
          </div>
          <Button
            type="submit"
            disabled={!newRoomName.trim()}
            className="h-10 px-4 bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white font-semibold text-xs gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Room
          </Button>
        </form>

        {/* Saved Rooms Table */}
        <div className="flex-1 overflow-y-auto min-h-[220px] max-h-[380px] rounded-lg border border-slate-200 dark:border-slate-800 mt-2">
          {masterRooms.length === 0 ? (
            <div className="py-12 text-center text-slate-400 dark:text-slate-500">
              <Building2 className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm font-medium">No rooms configured yet.</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Add your examination rooms above or configure them on the Examination Rooms page.</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-16 text-center">Sl No</th>
                  <th className="py-2.5 px-4">Room No. / Details</th>
                  <th className="py-2.5 px-4 w-32 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {masterRooms.map((room, idx) => {
                  const isEditing = editingId === room.id;
                  return (
                    <tr key={room.id} className="hover:bg-indigo-50/30 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-3 text-center text-slate-500 dark:text-slate-400 font-medium">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 dark:text-white font-semibold text-sm">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <Input
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="h-8 text-xs py-1 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEdit(room.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleSaveEdit(room.id)}
                              className="h-7 w-7 p-0 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            >
                              <Check className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setEditingId(null)}
                              className="h-7 w-7 p-0 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">{room.name}</span>
                            {room.totalBenches !== undefined && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {room.totalBenches} benches
                              </span>
                            )}
                            {room.capacity !== undefined && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/50 dark:border-indigo-800/50">
                                Cap: {room.capacity}
                              </span>
                            )}
                            {room.source === 'examination-rooms' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60">
                                Synced
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        {!isEditing && (
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleStartEdit(room)}
                              className="h-7 px-2 text-slate-500 dark:text-slate-400 hover:text-[#1E2A5E] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                            >
                              <Pencil className="w-3.5 h-3.5 mr-1" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDelete(room.id, room.name)}
                              className="h-7 px-2 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-rose-950/40 text-xs"
                            >
                              <Trash2 className="w-3.5 h-3.5 mr-1" />
                              Delete
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between sm:justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Total Saved Rooms: <span className="font-bold text-slate-800 dark:text-white">{masterRooms.length}</span>
          </div>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white font-semibold text-xs px-5 h-9"
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
