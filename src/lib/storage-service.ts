import { supabase } from './supabase';
import type { SavedAllotment, DirectoryInvigilator, InstructionItem, MasterRoom, SignatoryInfo } from './types';
import type {
  SeatingMasterRoom,
  StudentSubject,
  StudentRecord,
  SeatingAllocationRecord,
} from './student-seating-types';
import type { ExaminationTimetable } from './examination-timetable-types';
import type { StudentMasterProfile } from './student-master-types';

export interface UserWorkspaceState {
  instructions?: InstructionItem[];
  masterRooms?: MasterRoom[];
  seatingRooms?: SeatingMasterRoom[];
  subjects?: StudentSubject[];
  studentsBySubject?: Record<string, StudentRecord[]>;
  activeAllotmentId?: string | null;
  activeSeatingAllocationId?: string | null;
  timetables?: ExaminationTimetable[];
  activeTimetableId?: string | null;
  pdfPaletteId?: string;
  signatory?: SignatoryInfo;
  multiSubjectPatterns?: any;
  isRoomsLocked?: boolean;
  studentMasterProfiles?: StudentMasterProfile[];
  updatedAt?: string;
}

export interface UserFileRecord {
  id: string;
  user_id: string;
  file_name: string;
  file_path: string;
  file_type: 'excel' | 'pdf' | 'zip' | string;
  category: 'upload' | 'download';
  sub_category: 'examinations' | 'invigilators' | 'allotment_sheet' | 'duty_summary' | 'schedule' | 'all_summaries_zip' | string;
  file_size: number;
  mime_type: string;
  public_url?: string | null;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface UploadUserFileOptions {
  file: File | Blob;
  fileName: string;
  fileType: 'excel' | 'pdf' | 'zip';
  category: 'upload' | 'download';
  subCategory: 'examinations' | 'invigilators' | 'allotment_sheet' | 'duty_summary' | 'schedule' | 'all_summaries_zip' | string;
  userId: string;
  metadata?: Record<string, any>;
  mimeType?: string;
}

export const STORAGE_BUCKET = 'dutyflow-files';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUUID(id: string | null | undefined): boolean {
  return Boolean(id && id !== 'guest-session' && UUID_REGEX.test(id));
}

function sanitizeFileName(name: string): string {
  return name.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Generate a secure, time-limited signed URL for private user files in Supabase Storage.
 * Valid for 3600 seconds (1 hour).
 */
export async function getSignedDownloadUrl(filePath: string): Promise<string | null> {
  if (!filePath) return null;
  try {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(filePath, 3600);

    if (error || !data?.signedUrl) {
      console.error('Error creating signed URL for file:', filePath, error);
      return null;
    }
    return data.signedUrl;
  } catch (err) {
    console.error('Exception generating signed download URL:', err);
    return null;
  }
}

/**
 * Uploads a file (Excel, PDF, ZIP) to private Supabase Storage under a user-specific folder
 * and registers metadata in the public.user_files table.
 */
export async function uploadUserFile({
  file,
  fileName,
  fileType,
  category,
  subCategory,
  userId,
  metadata = {},
  mimeType,
}: UploadUserFileOptions): Promise<{ fileRecord: UserFileRecord | null; publicUrl: string | null; error: Error | null }> {
  try {
    if (!userId || !isUUID(userId)) {
      return { fileRecord: null, publicUrl: null, error: new Error('A valid User ID (UUID) is required to save files to cloud storage.') };
    }

    const sanitized = sanitizeFileName(fileName);
    const timestamp = Date.now();
    // Strictly isolate by userId in path: userId/category/subCategory/timestamp_filename
    const filePath = `${userId}/${category}/${subCategory}/${timestamp}_${sanitized}`;

    let detectedMimeType = mimeType || (file as File).type;
    if (!detectedMimeType) {
      if (fileType === 'excel') {
        detectedMimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else if (fileType === 'pdf') {
        detectedMimeType = 'application/pdf';
      } else if (fileType === 'zip') {
        detectedMimeType = 'application/zip';
      } else {
        detectedMimeType = 'application/octet-stream';
      }
    }

    // 1. Upload to Supabase Storage Bucket under user's private folder
    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, file, {
        contentType: detectedMimeType,
        upsert: true,
      });

    if (uploadError) {
      console.error('Supabase Storage Upload Error:', uploadError);
      return { fileRecord: null, publicUrl: null, error: uploadError };
    }

    // 2. Generate secure signed URL
    const signedUrl = await getSignedDownloadUrl(filePath);
    const fileSize = (file as File).size || (file as Blob).size || 0;

    // 3. Insert record in user_files table strictly associated with userId
    const { data: record, error: dbError } = await supabase
      .from('user_files')
      .insert({
        user_id: userId,
        institution_id: userId,
        file_name: fileName,
        file_path: filePath,
        file_type: fileType,
        category: category,
        sub_category: subCategory,
        file_size: fileSize,
        mime_type: detectedMimeType,
        public_url: signedUrl,
        metadata: metadata,
      })
      .select('*')
      .maybeSingle();

    if (dbError) {
      console.warn('Warning: Could not write record to user_files table:', dbError);
    }

    return { fileRecord: record, publicUrl: signedUrl, error: null };
  } catch (err: any) {
    console.error('Failed to upload user file:', err);
    return { fileRecord: null, publicUrl: null, error: err };
  }
}

/**
 * Fetch list of files strictly for the specified userId with fresh signed download URLs.
 */
export async function getUserFiles(userId: string, category?: 'upload' | 'download'): Promise<UserFileRecord[]> {
  if (!userId || !isUUID(userId)) return [];

  try {
    let query = supabase
      .from('user_files')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (category) {
      query = query.eq('category', category);
    }

    const { data, error } = await query;
    if (error || !data) {
      console.error('Error fetching user files from Supabase:', error);
      return [];
    }

    // Generate fresh signed URLs for each user file
    const recordsWithSignedUrls = await Promise.all(
      data.map(async (rec: any) => {
        if (rec.file_path) {
          const signedUrl = await getSignedDownloadUrl(rec.file_path);
          return { ...rec, public_url: signedUrl };
        }
        return rec;
      })
    );

    return recordsWithSignedUrls;
  } catch (err) {
    console.error('Error in getUserFiles:', err);
    return [];
  }
}

/**
 * Delete a user file from storage and database strictly matching userId.
 */
export async function deleteUserFile(fileId: string, filePath: string, userId: string): Promise<{ success: boolean; error: Error | null }> {
  if (!userId || !fileId || !isUUID(userId)) {
    return { success: false, error: new Error('User authentication required') };
  }

  // Safety check: ensure file path begins with the user's ID
  if (filePath && !filePath.startsWith(`${userId}/`)) {
    return { success: false, error: new Error('Unauthorized file deletion attempt') };
  }

  try {
    // 1. Remove from storage
    if (filePath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);
    }

    // 2. Remove from database
    const { error: dbError } = await supabase
      .from('user_files')
      .delete()
      .eq('id', fileId)
      .eq('user_id', userId);

    if (dbError) {
      return { success: false, error: dbError };
    }

    return { success: true, error: null };
  } catch (err: any) {
    console.error('Failed to delete user file:', err);
    return { success: false, error: err };
  }
}

/**
 * Sync saved allotment plan to Supabase PostgreSQL database strictly matching userId.
 */
export async function syncAllotmentToDatabase(allotment: SavedAllotment, userId: string): Promise<boolean> {
  if (!userId || !allotment || !isUUID(userId)) return false;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user?.id !== userId) {
      return true;
    }

    // Preserve roomAllocations cleanly inside assignments envelope (both keys for compatibility)
    // and never wipe existing synced rooms on partial updates
    const assignmentsPayload: Record<string, any> = { ...allotment.assignments };
    if (allotment.roomAllocations !== undefined) {
      assignmentsPayload._room_allocations = allotment.roomAllocations;
      assignmentsPayload.roomAllocations = allotment.roomAllocations;
    }

    const payload: any = {
      id: allotment.id,
      user_id: userId,
      institution_id: userId,
      name: allotment.name,
      status: allotment.status || 'Draft',
      invigilators: allotment.invigilators,
      examinations: allotment.examinations,
      assignments: assignmentsPayload,
      created_at: allotment.createdAt instanceof Date ? allotment.createdAt.toISOString() : allotment.createdAt,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from('saved_allotments').upsert(payload);

    if (error && (error.message?.includes('institution_id') || error.details?.includes('institution_id'))) {
      delete payload.institution_id;
      const retry = await supabase.from('saved_allotments').upsert(payload);
      error = retry.error;
    }

    if (error) {
      console.warn('Allotment cloud sync skipped (local storage preserved):', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error in syncAllotmentToDatabase:', err);
    return false;
  }
}

/**
 * Fetch all saved allotments strictly for the specified userId.
 */
export async function fetchUserAllotmentsFromDatabase(userId: string): Promise<SavedAllotment[]> {
  if (!userId || !isUUID(userId)) return [];

  try {
    const { data, error } = await supabase
      .from('saved_allotments')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching saved allotments from Supabase:', error.message || error);
      return [];
    }

    if (!data || !Array.isArray(data)) return [];

    return data
      .filter((row: any) => {
        const rowId = String(row.id || '');
        const recType = String(row.assignments?._record_type || '');
        if (rowId.startsWith('dutyflow_workspace_')) return false;
        if (rowId.startsWith('dutyflow_attendance_')) return false;
        if (rowId.startsWith('dutyflow_hallticket_room_sync_')) return false;
        if (rowId.startsWith('dutyflow_student_pins_')) return false;
        if (rowId.startsWith('dutyflow_duty_reminders_')) return false;
        if (recType === 'WorkspaceSync') return false;
        if (recType === 'SeatingAllocation') return false;
        if (recType === 'ExaminationTimetable') return false;
        if (recType === 'RoomAttendanceSync') return false;
        if (recType === 'HallTicketRoomSync') return false;
        if (recType === 'StudentPins') return false;
        if (recType === 'DutyReminderSync') return false;
        if (row.assignments?.seatingAllocation) return false;
        if (row.assignments?.examinationTimetable) return false;
        if (rowId.startsWith('alloc-')) return false;
        if (rowId.startsWith('tt-')) return false;
        return true;
      })
      .map((row: any) => {
      const rawAssignments = row.assignments || {};
      const roomAllocations =
        row.room_allocations ||
        rawAssignments._room_allocations ||
        rawAssignments.roomAllocations ||
        undefined;
      // Clean up assignments so helper keys aren't treated as invigilators
      const cleanAssignments: Record<string, string[]> = {};
      Object.entries(rawAssignments).forEach(([k, v]) => {
        if (!k.startsWith('_') && Array.isArray(v)) {
          cleanAssignments[k] = v;
        }
      });

      return {
        id: row.id,
        name: row.name,
        status: row.status || 'Draft',
        invigilators: Array.isArray(row.invigilators) ? row.invigilators : [],
        examinations: Array.isArray(row.examinations) ? row.examinations.map((e: any) => ({
          ...e,
          date: new Date(e.date),
        })) : [],
        assignments: cleanAssignments,
        roomAllocations,
        createdAt: new Date(row.created_at || Date.now()),
      };
    });
  } catch (err) {
    console.error('Error in fetchUserAllotmentsFromDatabase:', err);
    return [];
  }
}

/**
 * Delete a saved allotment from Supabase PostgreSQL database strictly matching userId.
 */
export async function deleteUserAllotmentFromDatabase(allotmentId: string, userId: string): Promise<boolean> {
  if (!userId || !allotmentId || !isUUID(userId)) return false;

  try {
    const { error } = await supabase
      .from('saved_allotments')
      .delete()
      .eq('id', allotmentId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error deleting allotment from database:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Error in deleteUserAllotmentFromDatabase:', err);
    return false;
  }
}

/**
 * Permanently save the invigilator directory to the user's Supabase account profile.
 */
export async function saveUserDirectoryToCloud(
  directory: DirectoryInvigilator[],
  userId: string
): Promise<{ success: boolean; error?: string }> {
  if (!userId || !isUUID(userId)) return { success: false, error: 'User not authenticated' };

  try {
    // Sanitize each entry to valid JSON-serializable fields with optional gender and sequential sort_order
    const sanitizedDirectory = directory.map((inv, idx) => ({
      id: inv.id,
      name: (inv.name || '').trim(),
      gender: inv.gender === 'M' || inv.gender === 'F' ? inv.gender : null,
      designation: (inv.designation || 'Faculty').trim(),
      mobile: (inv.mobile || '').trim(),
      email: (inv.email || '').trim(),
      sort_order: typeof inv.sortOrder === 'number' && Number.isFinite(inv.sortOrder) ? inv.sortOrder : idx,
      ...(Array.isArray(inv.workingDays) ? { workingDays: inv.workingDays } : {}),
      ...(inv.createdAt ? { createdAt: inv.createdAt } : {}),
    }));

    const { data, error } = await supabase
      .from('profiles')
      .update({
        invigilator_directory: sanitizedDirectory,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)
      .select('id');

    if (error) {
      const msg = error.message || String(error);
      console.error('Error saving invigilator directory to profile:', msg);
      return { success: false, error: msg };
    }

    if (!data || data.length === 0) {
      const msg = 'No profile row was updated in Supabase (check RLS UPDATE policy or session auth).';
      console.error('Error saving invigilator directory to profile:', msg);
      return { success: false, error: msg };
    }

    // Also update auth user metadata as cloud backup
    try {
      await supabase.auth.updateUser({
        data: {
          invigilator_directory_count: sanitizedDirectory.length,
          invigilator_directory_updated_at: new Date().toISOString(),
        },
      });
    } catch (_) { }

    return { success: true };
  } catch (err: any) {
    const msg = err?.message || String(err);
    console.error('Exception in saveUserDirectoryToCloud:', msg);
    return { success: false, error: msg };
  }
}

/**
 * Fetch permanently saved invigilator directory for the specified user from Supabase.
 */
export async function fetchUserDirectoryFromCloud(
  userId: string
): Promise<DirectoryInvigilator[] | null> {
  if (!userId || !isUUID(userId)) return null;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('invigilator_directory')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching invigilator directory from profile:', error.message || error);
      return null;
    }

    if (data && Array.isArray(data.invigilator_directory)) {
      const normalized: DirectoryInvigilator[] = data.invigilator_directory.map((item: any, idx: number) => ({
        ...item,
        gender: item.gender === 'M' || item.gender === 'F' ? item.gender : undefined,
        sortOrder:
          typeof item.sort_order === 'number'
            ? item.sort_order
            : typeof item.sortOrder === 'number'
            ? item.sortOrder
            : idx,
      }));
      // Sort strictly by sortOrder ASC, falling back to createdAt for ties/unsorted entries
      normalized.sort((a, b) => {
        const oa = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const ob = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        if (oa !== ob) return oa - ob;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
      // Deduplicate by trimmed case-insensitive name so hidden duplicates never appear
      const seenNames = new Set<string>();
      const deduped: DirectoryInvigilator[] = [];
      for (const item of normalized) {
        const key = (item.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!key || seenNames.has(key)) continue;
        seenNames.add(key);
        deduped.push(item);
      }
      return deduped;
    }
    return null;
  } catch (err) {
    console.error('Exception in fetchUserDirectoryFromCloud:', err);
    return null;
  }
}

/**
 * Sync an individual student seating allocation record to Supabase database.
 */
export async function syncSeatingAllocationToDatabase(
  allocation: SeatingAllocationRecord,
  userId: string
): Promise<boolean> {
  if (!userId || !allocation || !isUUID(userId)) return false;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user?.id !== userId) {
      return true;
    }

    const isPublished = allocation.isPublished === true || allocation.status === 'Published';
    const statusVal = isPublished ? 'Published' : (allocation.status || 'Draft');

    const payload: any = {
      id: allocation.id,
      user_id: userId,
      institution_id: userId,
      name: allocation.name,
      status: statusVal,
      invigilators: [],
      examinations: [allocation.examination],
      assignments: {
        _record_type: 'SeatingAllocation',
        seatingAllocation: {
          ...allocation,
          isPublished,
          status: statusVal,
        },
      },
      created_at: allocation.createdAt || new Date().toISOString(),
      updated_at: allocation.updatedAt || new Date().toISOString(),
    };

    let { error } = await supabase.from('saved_allotments').upsert(payload);

    if (error && (error.message?.includes('institution_id') || error.details?.includes('institution_id'))) {
      delete payload.institution_id;
      const retry = await supabase.from('saved_allotments').upsert(payload);
      error = retry.error;
    }

    if (error) {
      console.warn('Seating allocation cloud sync skipped (local storage preserved):', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Exception in syncSeatingAllocationToDatabase:', err);
    return false;
  }
}

/**
 * Fetch all student seating allocations strictly for the specified userId.
 */
export async function fetchUserSeatingAllocationsFromDatabase(
  userId: string
): Promise<SeatingAllocationRecord[]> {
  if (!userId || !isUUID(userId)) return [];

  try {
    const { data, error } = await supabase
      .from('saved_allotments')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error || !data || !Array.isArray(data)) return [];

    return data
      .filter((row: any) => {
        return (
          row.assignments?._record_type === 'SeatingAllocation' ||
          Boolean(row.assignments?.seatingAllocation) ||
          (row.id && String(row.id).startsWith('alloc-'))
        );
      })
      .map((row: any) => {
        const alloc = row.assignments?.seatingAllocation || row;
        if (alloc && (row.status === 'Published' || alloc.status === 'Published' || alloc.isPublished)) {
          alloc.status = 'Published';
          alloc.isPublished = true;
        }
        return alloc;
      })
      .filter((alloc): alloc is SeatingAllocationRecord => Boolean(alloc && alloc.id));
  } catch (err) {
    console.error('Exception in fetchUserSeatingAllocationsFromDatabase:', err);
    return [];
  }
}

/**
 * Delete a student seating allocation record from the database.
 */
export async function deleteSeatingAllocationFromDatabase(
  allocationId: string,
  userId: string
): Promise<boolean> {
  if (!userId || !allocationId || !isUUID(userId)) return false;

  try {
    const { error } = await supabase
      .from('saved_allotments')
      .delete()
      .eq('id', allocationId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error deleting seating allocation from database:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Exception in deleteSeatingAllocationFromDatabase:', err);
    return false;
  }
}

/**
 * Sync an individual examination timetable record to Supabase database.
 */
export async function syncExaminationTimetableToDatabase(
  timetable: ExaminationTimetable,
  userId: string
): Promise<boolean> {
  if (!userId || !timetable || !isUUID(userId)) return false;

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user?.id !== userId) {
      return true;
    }

    const payload: any = {
      id: timetable.id,
      user_id: userId,
      institution_id: userId,
      name: timetable.examinationName || 'Examination Timetable',
      status: timetable.isLocked ? 'Locked' : 'Draft',
      invigilators: [],
      examinations: [],
      assignments: {
        _record_type: 'ExaminationTimetable',
        examinationTimetable: timetable,
      },
      created_at: timetable.createdAt || new Date().toISOString(),
      updated_at: timetable.updatedAt || new Date().toISOString(),
    };

    let { error } = await supabase.from('saved_allotments').upsert(payload);

    if (error && (error.message?.includes('institution_id') || error.details?.includes('institution_id'))) {
      delete payload.institution_id;
      const retry = await supabase.from('saved_allotments').upsert(payload);
      error = retry.error;
    }

    if (error) {
      console.warn('Timetable cloud sync skipped (local storage preserved):', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Exception in syncExaminationTimetableToDatabase:', err);
    return false;
  }
}

/**
 * Fetch all examination timetables strictly for the specified userId.
 */
export async function fetchUserTimetablesFromDatabase(
  userId: string
): Promise<ExaminationTimetable[]> {
  if (!userId || !isUUID(userId)) return [];

  try {
    const { data, error } = await supabase
      .from('saved_allotments')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error || !data || !Array.isArray(data)) return [];

    return data
      .filter((row: any) => {
        return (
          row.assignments?._record_type === 'ExaminationTimetable' ||
          Boolean(row.assignments?.examinationTimetable) ||
          (row.id && String(row.id).startsWith('tt-'))
        );
      })
      .map((row: any) => row.assignments?.examinationTimetable)
      .filter((tt): tt is ExaminationTimetable => Boolean(tt && tt.id));
  } catch (err) {
    console.error('Exception in fetchUserTimetablesFromDatabase:', err);
    return [];
  }
}

/**
 * Delete an examination timetable record from the database.
 */
export async function deleteExaminationTimetableFromDatabase(
  timetableId: string,
  userId: string
): Promise<boolean> {
  if (!userId || !timetableId || !isUUID(userId)) return false;

  try {
    // 1. Delete by primary ID
    const { error: err1 } = await supabase
      .from('saved_allotments')
      .delete()
      .eq('id', timetableId)
      .eq('user_id', userId);

    if (err1) {
      console.error('Error deleting examination timetable by primary ID from database:', err1);
    }

    // 2. Also delete any record that stores this timetable inside assignments JSON
    try {
      await supabase
        .from('saved_allotments')
        .delete()
        .eq('user_id', userId)
        .filter('assignments->examinationTimetable->>id', 'eq', timetableId);
    } catch (_) {}

    return true;
  } catch (err) {
    console.error('Exception in deleteExaminationTimetableFromDatabase:', err);
    return false;
  }
}

// In-memory cache for user workspace state to merge partial updates safely
const workspaceMemoryCache: Record<string, UserWorkspaceState> = {};

/**
 * Remove a deleted timetable from the in-memory workspace cache immediately
 */
export function removeTimetableFromMemoryCache(timetableId: string, userId: string): void {
  if (!userId) return;
  const current = workspaceMemoryCache[userId];
  if (current) {
    if (Array.isArray(current.timetables)) {
      current.timetables = current.timetables.filter((t) => t && t.id !== timetableId);
    }
    if (current.activeTimetableId === timetableId) {
      current.activeTimetableId = undefined;
    }
  }
}

/**
 * Sync user central workspace state (instructions, master rooms, seating rooms, subjects, students, active selections)
 * to Supabase PostgreSQL database.
 */
export async function syncUserWorkspaceToDatabase(
  userId: string,
  partialWorkspace: Partial<UserWorkspaceState>
): Promise<boolean> {
  if (!userId || !isUUID(userId)) return false;

  try {
    let current = workspaceMemoryCache[userId];
    if (!current || !current.subjects || !current.studentsBySubject) {
      const existing = await fetchUserWorkspaceFromDatabase(userId);
      if (existing) {
        current = { ...existing, ...(current || {}) };
      }
    }
    const merged: UserWorkspaceState = {
      ...(current || {}),
      ...partialWorkspace,
      updatedAt: new Date().toISOString(),
    };
    workspaceMemoryCache[userId] = merged;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user?.id !== userId) {
      return true;
    }

    const payload: any = {
      id: `dutyflow_workspace_${userId}`,
      user_id: userId,
      institution_id: userId,
      name: 'DutyFlow Central Workspace',
      status: 'Draft',
      invigilators: [],
      examinations: [],
      assignments: {
        _record_type: 'WorkspaceSync',
        workspace: merged,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from('saved_allotments').upsert(payload);

    if (error && (error.message?.includes('institution_id') || error.details?.includes('institution_id'))) {
      delete payload.institution_id;
      const retry = await supabase.from('saved_allotments').upsert(payload);
      error = retry.error;
    }

    if (error) {
      console.warn('Workspace cloud sync skipped (local storage preserved):', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Exception in syncUserWorkspaceToDatabase:', err);
    return false;
  }
}

/**
 * Fetch user central workspace state strictly for the specified userId.
 */
export async function fetchUserWorkspaceFromDatabase(
  userId: string
): Promise<UserWorkspaceState | null> {
  if (!userId || !isUUID(userId)) return null;

  try {
    const { data, error } = await supabase
      .from('saved_allotments')
      .select('assignments')
      .eq('id', `dutyflow_workspace_${userId}`)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.warn('Workspace cloud fetch skipped:', error.message || error);
      return null;
    }

    if (!data?.assignments?.workspace) return null;

    const ws = data.assignments.workspace as UserWorkspaceState;
    workspaceMemoryCache[userId] = ws;
    return ws;
  } catch (err) {
    console.warn('Exception in fetchUserWorkspaceFromDatabase:', err);
    return null;
  }
}


