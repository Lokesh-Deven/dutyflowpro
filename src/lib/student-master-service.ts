import * as XLSX from 'xlsx';
import { idbGet, idbSet } from './idb-storage';
import { formatDobToDDMMYYYY, normalizeDobToISO } from './date-utils';
import { StudentMasterProfile, BulkUploadParseResult, BulkPhotoMatchResult } from './student-master-types';
import { supabase, supabaseUrl } from './supabase';
import {
  fetchUserWorkspaceFromDatabase,
  syncUserWorkspaceToDatabase,
  isUUID,
  STORAGE_BUCKET,
} from './storage-service';

export const DEMO_STUDENT_PROFILES: StudentMasterProfile[] = [
  {
    id: 'std-24pu-0101',
    name: 'Aarav Patel',
    registerNumber: '24PU0101',
    satsNumber: 'SATS10884920',
    className: '1PUC',
    stream: 'Science',
    combination: 'PCMB',
    dob: '2008-05-14',
    gender: 'Male',
    fatherName: 'Rajesh Patel',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-24pu-0102',
    name: 'Ananya Sharma',
    registerNumber: '24PU0102',
    satsNumber: 'SATS10884921',
    className: '1PUC',
    stream: 'Science',
    combination: 'PCMB',
    dob: '2008-09-22',
    gender: 'Female',
    fatherName: 'Mahesh Sharma',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-24pu-0103',
    name: 'Bhavya Rao',
    registerNumber: '24PU0103',
    satsNumber: 'SATS10884922',
    className: '1PUC',
    stream: 'Science',
    combination: 'PCMC',
    dob: '2008-01-30',
    gender: 'Female',
    fatherName: 'Suresh Rao',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-24pu-0104',
    name: 'Chirag Mehta',
    registerNumber: '24PU0104',
    satsNumber: 'SATS10884923',
    className: '1PUC',
    stream: 'Science',
    combination: 'PCMC',
    dob: '2008-11-12',
    gender: 'Male',
    fatherName: 'Kishore Mehta',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-24pu-0201',
    name: 'Deepak Kumar',
    registerNumber: '24PU0201',
    satsNumber: 'SATS10884930',
    className: '1PUC',
    stream: 'Commerce',
    combination: 'CEBA',
    dob: '2008-03-18',
    gender: 'Male',
    fatherName: 'Gopal Kumar',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-24pu-0202',
    name: 'Divya Reddy',
    registerNumber: '24PU0202',
    satsNumber: 'SATS10884931',
    className: '1PUC',
    stream: 'Commerce',
    combination: 'CEBA',
    dob: '2008-07-25',
    gender: 'Female',
    fatherName: 'Venkat Reddy',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0101',
    name: 'Eshwar Murthy',
    registerNumber: '23PU0101',
    satsNumber: 'SATS10773810',
    className: '2PUC',
    stream: 'Science',
    combination: 'PCMB',
    dob: '2007-04-10',
    gender: 'Male',
    fatherName: 'Narayana Murthy',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0102',
    name: 'Farhan Khan',
    registerNumber: '23PU0102',
    satsNumber: 'SATS10773811',
    className: '2PUC',
    stream: 'Science',
    combination: 'PCMC',
    dob: '2007-08-15',
    gender: 'Male',
    fatherName: 'Abdul Khan',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0201',
    name: 'Gowri Shankar',
    registerNumber: '23PU0201',
    satsNumber: 'SATS10773820',
    className: '2PUC',
    stream: 'Commerce',
    combination: 'CEBA',
    dob: '2007-02-05',
    gender: 'Female',
    fatherName: 'Shankar Gowda',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0202',
    name: 'Harish Varma',
    registerNumber: '23PU0202',
    satsNumber: 'SATS10773821',
    className: '2PUC',
    stream: 'Commerce',
    combination: 'SEBA',
    dob: '2007-12-01',
    gender: 'Male',
    fatherName: 'Prasad Varma',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0301',
    name: 'Isha Nair',
    registerNumber: '23PU0301',
    satsNumber: 'SATS10773830',
    className: '2PUC',
    stream: 'Arts',
    combination: 'HEBA',
    dob: '2007-06-19',
    gender: 'Female',
    fatherName: 'Ravi Nair',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'std-23pu-0302',
    name: 'Jayant Kulkarni',
    registerNumber: '23PU0302',
    satsNumber: 'SATS10773831',
    className: '2PUC',
    stream: 'Arts',
    combination: 'HEBA',
    dob: '2007-10-08',
    gender: 'Male',
    fatherName: 'Sanjay Kulkarni',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function getProfilesKey(scope: string = 'guest'): string {
  return `dutyflow_${scope}_student_master_profiles`;
}

function getClearedMarkerKey(scope: string = 'guest'): string {
  return `dutyflow_${scope || 'guest'}_student_master_cleared`;
}

/**
 * Normalizes a student photo URL so legacy localhost or relative storage paths
 * are rewritten to the active Supabase project URL, and non-storage local URLs are rejected.
 */
export function normalizeStudentPhotoUrl(photoUrl?: string | null): string | undefined {
  if (!photoUrl || typeof photoUrl !== 'string') return undefined;
  const trimmed = photoUrl.trim();
  if (!trimmed || trimmed === '__IDB_SAVED__') return undefined;

  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  const baseOrigin = supabaseUrl.replace(/\/+$/, '');

  // Rewrite relative Supabase storage path
  if (trimmed.startsWith('/storage/v1/object/')) {
    return `${baseOrigin}${trimmed}`;
  }

  // Rewrite legacy localhost/127.0.0.1/0.0.0.0 URLs if they point to Supabase storage
  if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?\//i.test(trimmed)) {
    const storageIdx = trimmed.indexOf('/storage/v1/object/');
    if (storageIdx !== -1) {
      return `${baseOrigin}${trimmed.slice(storageIdx)}`;
    }
    return undefined;
  }

  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }

  // Handle raw relative bucket object paths (e.g. "student-photos/<instId>/<roll>.jpg")
  if (!trimmed.includes('://') && /^[a-zA-Z0-9_\-./]+$/.test(trimmed) && /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(trimmed)) {
    const cleanPath = trimmed.replace(/^\/+/, '');
    if (cleanPath.startsWith(`${STORAGE_BUCKET}/`)) {
      return `${baseOrigin}/storage/v1/object/public/${cleanPath}`;
    }
    return `${baseOrigin}/storage/v1/object/public/${STORAGE_BUCKET}/${cleanPath}`;
  }

  return undefined;
}

/**
 * Checks whether a student photoUrl is a valid renderable image URL or data URL.
 */
export function isValidStudentPhotoUrl(photoUrl?: string | null): boolean {
  return Boolean(normalizeStudentPhotoUrl(photoUrl));
}

/**
 * Appends a cache-busting query parameter (?v=<timestamp>) to remote HTTP(S) URLs while leaving data URLs intact.
 */
export function withCacheBuster(url: string, version?: string | number): string {
  const normalized = normalizeStudentPhotoUrl(url);
  if (!normalized) return '';
  if (normalized.startsWith('data:image/')) return normalized;
  const v = version ?? Date.now();
  try {
    const parsed = new URL(normalized);
    parsed.searchParams.delete('t');
    parsed.searchParams.set('v', String(v));
    return parsed.toString();
  } catch {
    const sep = normalized.includes('?') ? '&' : '?';
    return `${normalized}${sep}v=${v}`;
  }
}

function normalizeProfileDates(profiles: StudentMasterProfile[]): StudentMasterProfile[] {
  const usedIds = new Set<string>();
  return profiles.map((p, idx) => {
    let uniqueId = p.id || `std-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 8)}`;
    if (usedIds.has(uniqueId)) {
      const regSuffix = (p.registerNumber || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || String(idx);
      let candidate = `${uniqueId}-${regSuffix}`;
      let counter = 2;
      while (usedIds.has(candidate)) {
        candidate = `${uniqueId}-${regSuffix}-${counter++}`;
      }
      uniqueId = candidate;
    }
    usedIds.add(uniqueId);

    return {
      ...p,
      id: uniqueId,
      dob: normalizeDobToISO(p.dob) || undefined,
      photoUrl: normalizeStudentPhotoUrl(p.photoUrl),
    };
  });
}

/**
 * Loads student master profiles from IndexedDB, LocalStorage, or Supabase workspace.
 * If never initialized, initializes with DEMO_STUDENT_PROFILES.
 * If explicitly cleared ([]), returns [] and never re-seeds demo data.
 */
export async function getStudentMasterProfiles(scope: string = 'guest'): Promise<StudentMasterProfile[]> {
  const key = getProfilesKey(scope);
  let hasExplicitEmpty = false;

  if (typeof window !== 'undefined') {
    try {
      if (localStorage.getItem(getClearedMarkerKey(scope)) === 'true') {
        hasExplicitEmpty = true;
      }
    } catch (_) {}
  }

  // 1. When authenticated (UUID scope), fetch authoritative cloud workspace from Supabase first
  // so photos/records updated from localhost or live production sync identically across environments.
  if (isUUID(scope)) {
    try {
      const workspace = await fetchUserWorkspaceFromDatabase(scope);
      if (workspace && Array.isArray(workspace.studentMasterProfiles)) {
        if (workspace.studentMasterProfiles.length > 0) {
          let idbPhotoMap: Map<string, string> | null = null;
          try {
            const fromIdb = await idbGet<StudentMasterProfile[]>(key);
            if (Array.isArray(fromIdb)) {
              idbPhotoMap = new Map(
                fromIdb
                  .filter((p) => isValidStudentPhotoUrl(p.photoUrl))
                  .map((p) => [p.id, p.photoUrl!])
              );
            }
          } catch (_) {}

          const merged = workspace.studentMasterProfiles.map((p) => {
            const normalizedUrl = normalizeStudentPhotoUrl(p.photoUrl);
            if (!normalizedUrl && idbPhotoMap?.has(p.id)) {
              return { ...p, photoUrl: idbPhotoMap.get(p.id) };
            }
            return { ...p, photoUrl: normalizedUrl };
          });

          const normalized = normalizeProfileDates(merged);
          if (typeof window !== 'undefined') {
            try {
              localStorage.removeItem(getClearedMarkerKey(scope));
            } catch (_) {}
          }
          await idbSet(key, normalized).catch(() => {});
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(key, JSON.stringify(normalized));
            } catch (_) {}
          }
          return normalized;
        }
        hasExplicitEmpty = true;
      }
    } catch (_) {}
  }

  // 2. Try IndexedDB (guest mode or offline fallback)
  try {
    const fromIdb = await idbGet<StudentMasterProfile[]>(key);
    if (Array.isArray(fromIdb)) {
      if (fromIdb.length > 0 && !hasExplicitEmpty) return normalizeProfileDates(fromIdb);
      hasExplicitEmpty = true;
    }
  } catch (_) {}

  // 3. Try LocalStorage
  if (typeof window !== 'undefined' && !hasExplicitEmpty) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          if (parsed.length > 0) {
            const normalized = normalizeProfileDates(parsed);
            idbSet(key, normalized).catch(() => {});
            return normalized;
          }
          hasExplicitEmpty = true;
        }
      }
    } catch (_) {}
  }

  if (hasExplicitEmpty) {
    return [];
  }

  // 4. Fallback: Initialize with sample profiles only when never initialized
  const demo = [...DEMO_STUDENT_PROFILES];
  await saveStudentMasterProfiles(demo, scope);
  return demo;
}

/**
 * Persists student master profiles across IndexedDB, LocalStorage, and Supabase.
 */
export async function saveStudentMasterProfiles(
  profiles: StudentMasterProfile[],
  scope: string = 'guest',
  institutionCode: string = '001'
): Promise<{ cloudSaved: boolean }> {
  const key = getProfilesKey(scope);
  let cloudSaved = false;
  const normalizedProfiles = normalizeProfileDates(profiles);

  // Strip huge photos from localStorage/cloud to avoid quota errors; keep full objects in IndexedDB
  await idbSet(key, normalizedProfiles);

  const lightCopy = normalizedProfiles.map((p) => {
    if (p.photoUrl && p.photoUrl.length > 2000) {
      return { ...p, photoUrl: '__IDB_SAVED__' };
    }
    return p;
  });

  if (typeof window !== 'undefined') {
    try {
      if (profiles.length === 0) {
        localStorage.setItem(getClearedMarkerKey(scope), 'true');
      } else {
        localStorage.removeItem(getClearedMarkerKey(scope));
      }
      localStorage.setItem(key, JSON.stringify(lightCopy));
    } catch (_) {
      // LocalStorage exceeded; IndexedDB preserves full data safely
    }
  }

  // Persist to Supabase central workspace when authenticated
  if (isUUID(scope)) {
    try {
      cloudSaved = await syncUserWorkspaceToDatabase(scope, {
        studentMasterProfiles: lightCopy,
      });
    } catch (_) {
      cloudSaved = false;
    }
  }

  // Sync lightweight Student Directory to student-portal server & cloud workspace
  if (typeof window !== 'undefined') {
    try {
      const portalLight = lightCopy.map((p) => ({
        id: p.id,
        name: p.name,
        registerNumber: p.registerNumber,
        satsNumber: p.satsNumber,
        className: p.className,
        stream: p.stream,
        combination: p.combination,
        language: p.language,
        dob: p.dob,
        gender: p.gender,
        fatherName: p.fatherName,
        email: p.email,
        photoUrl: isValidStudentPhotoUrl(p.photoUrl) && p.photoUrl !== '__IDB_SAVED__' ? p.photoUrl : undefined,
        photoPath: p.photoPath,
        photoUpdatedAt: p.photoUpdatedAt,
        isHallTicketPublished: Boolean(p.isHallTicketPublished),
        hallTicketPublishedAt: p.hallTicketPublishedAt,
        hallTicketExamName: p.hallTicketExamName,
      }));
      const res = await fetch('/api/student-portal/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync-workspace',
          institutionCode: institutionCode || '001',
          institutionId: isUUID(scope) ? scope : undefined,
          workspace: { studentMasterProfiles: portalLight },
        }),
      });
      if (res.ok && !isUUID(scope)) {
        cloudSaved = true;
      }
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('dutyflow:student-directory-updated'));
  }

  return { cloudSaved };
}

/**
 * Deletes all stored student directory records locally and in Supabase.
 */
export async function clearAllStudentProfiles(
  scope: string = 'guest',
  institutionCode: string = '001'
): Promise<{ cloudCleared: boolean }> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getClearedMarkerKey(scope), 'true');
      localStorage.setItem(getClearedMarkerKey('guest'), 'true');
    } catch (_) {}
  }
  if (scope !== 'guest') {
    await idbSet(getProfilesKey('guest'), []).catch(() => {});
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(getProfilesKey('guest'), '[]');
      } catch (_) {}
    }
  }
  const { cloudSaved } = await saveStudentMasterProfiles([], scope, institutionCode);
  return { cloudCleared: cloudSaved };
}

/**
 * Inserts or updates an individual student master profile.
 */
export async function upsertStudentProfile(
  profile: StudentMasterProfile,
  scope: string = 'guest',
  institutionCode: string = '001'
): Promise<StudentMasterProfile[]> {
  const existing = await getStudentMasterProfiles(scope);
  const now = new Date().toISOString();

  const idx = existing.findIndex((p) => p.id === profile.id || p.registerNumber.trim().toUpperCase() === profile.registerNumber.trim().toUpperCase());
  let updatedList: StudentMasterProfile[];

  if (idx !== -1) {
    updatedList = [...existing];
    updatedList[idx] = {
      ...existing[idx],
      ...profile,
      updatedAt: now,
    };
  } else {
    updatedList = [
      {
        ...profile,
        id: profile.id || `std-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`,
        createdAt: now,
        updatedAt: now,
      },
      ...existing,
    ];
  }

  await saveStudentMasterProfiles(updatedList, scope, institutionCode);
  return updatedList;
}

/**
 * Deletes a single student profile.
 */
export async function deleteStudentProfile(
  id: string,
  scope: string = 'guest',
  institutionCode: string = '001'
): Promise<StudentMasterProfile[]> {
  const existing = await getStudentMasterProfiles(scope);
  const filtered = existing.filter((p) => p.id !== id);
  await saveStudentMasterProfiles(filtered, scope, institutionCode);
  return filtered;
}

/**
 * Clears all student profiles.
 */
export async function clearStudentProfiles(scope: string = 'guest'): Promise<void> {
  await saveStudentMasterProfiles([], scope);
}

/**
 * Publishes or unpublishes Hall Tickets for a specific list of student IDs
 * and persists the state permanently to Supabase + Student Portal sync.
 */
export async function setHallTicketPublishState(
  studentIds: string[],
  publish: boolean,
  examName: string = 'Examination',
  scope: string = 'guest',
  institutionCode: string = '001'
): Promise<{ profiles: StudentMasterProfile[]; cloudSaved: boolean }> {
  const existing = await getStudentMasterProfiles(scope);
  const targetSet = new Set(studentIds);
  const now = new Date().toISOString();

  const updated = existing.map((p) => {
    if (!targetSet.has(p.id)) return p;
    return {
      ...p,
      isHallTicketPublished: publish,
      hallTicketPublishedAt: publish ? now : undefined,
      hallTicketExamName: publish ? examName : undefined,
      updatedAt: now,
    };
  });

  const { cloudSaved } = await saveStudentMasterProfiles(updated, scope, institutionCode);
  return { profiles: updated, cloudSaved };
}

/**
 * Cleans a filename to isolate the register number:
 * e.g. "24PU0101.jpg" -> "24PU0101"
 * e.g. "1a01 (1).png" -> "1A01"
 * e.g. "24PU0101_passport.png" -> "24PU0101"
 * e.g. "IMG_24PU0101.jpeg" -> "24PU0101"
 */
export function extractRegisterNumberFromFileName(fileName: string): string {
  const baseName = fileName.split(/[/\\]/).pop() || fileName;
  // Strip extension
  const withoutExt = baseName.replace(/\.[^/.]+$/, '').trim();
  // Strip duplicate copy suffix like " (1)" and common prefixes/suffixes
  const cleaned = withoutExt
    .replace(/\s*\(\d+\)$/, '')
    .replace(/^img[-_\s]+/i, '')
    .replace(/^photo[-_\s]+/i, '')
    .replace(/^pic[-_\s]+/i, '')
    .replace(/[-_\s]+photo$/i, '')
    .replace(/[-_\s]+passport$/i, '')
    .replace(/[-_\s]+img$/i, '')
    .trim();

  return cleaned.toUpperCase();
}

function getStudentIdentifierCandidates(profile: StudentMasterProfile): string[] {
  const anyP = profile as unknown as Record<string, unknown>;
  const rawValues = [
    profile.registerNumber,
    profile.satsNumber,
    anyP.register_no,
    anyP.register_number,
    anyP.rollNo,
    anyP.rollNumber,
    anyP.roll_no,
  ];
  return rawValues
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toUpperCase());
}

export function findMatchingStudentIndex(
  extractedReg: string,
  profiles: StudentMasterProfile[]
): number {
  const normExtracted = extractedReg.trim().toUpperCase();
  if (!normExtracted) return -1;
  const alnumExtracted = normExtracted.replace(/[^A-Z0-9]/g, '');
  const tokens = normExtracted.split(/[^A-Z0-9]+/).filter(Boolean);

  // Pass 1: exact trimmed case-insensitive match
  const exactIdx = profiles.findIndex((p) =>
    getStudentIdentifierCandidates(p).some((cand) => cand === normExtracted)
  );
  if (exactIdx !== -1) return exactIdx;

  // Pass 2: alphanumeric-normalized match (handles hyphens/spaces like 1A-01 vs 1A01)
  if (alnumExtracted) {
    const alnumIdx = profiles.findIndex((p) =>
      getStudentIdentifierCandidates(p).some(
        (cand) => cand.replace(/[^A-Z0-9]/g, '') === alnumExtracted
      )
    );
    if (alnumIdx !== -1) return alnumIdx;
  }

  // Pass 3: token-boundary match (e.g. STD_1A01_PHOTO matches 1A01, without matching 1A01 inside 1A010)
  return profiles.findIndex((p) =>
    getStudentIdentifierCandidates(p).some((cand) => {
      const alnumCand = cand.replace(/[^A-Z0-9]/g, '');
      return alnumCand.length >= 3 && tokens.includes(alnumCand);
    })
  );
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export interface PdfImageSource {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
}

async function convertDataUrlToJpeg(dataUrl: string): Promise<PdfImageSource | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 200;
        canvas.height = img.naturalHeight || img.height || 240;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.92), format: 'JPEG' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function detectImageMimeFromBytes(bytes: Uint8Array, urlHint?: string): string {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (urlHint) {
    const cleanUrl = urlHint.split('?')[0].toLowerCase();
    if (cleanUrl.endsWith('.png')) return 'image/png';
    if (cleanUrl.endsWith('.webp')) return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Resolves a student photo URL (data URL or remote Supabase Storage URL) into a jsPDF-compatible image source.
 */
export async function resolvePdfImageSource(photoUrl?: string | null): Promise<PdfImageSource | null> {
  const url = normalizeStudentPhotoUrl(photoUrl);
  if (!url) return null;

  try {
    let dataUrl = url;
    if (!url.startsWith('data:image/')) {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return null;
      const blob = await response.blob();
      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const detectedMime =
        blob.type && blob.type.startsWith('image/')
          ? blob.type
          : detectImageMimeFromBytes(bytes, url);

      const typedBlob = new Blob([bytes], { type: detectedMime });
      if (typeof FileReader !== 'undefined') {
        dataUrl = await fileToDataUrl(typedBlob);
      } else {
        const buf = Buffer.from(bytes);
        dataUrl = `data:${detectedMime};base64,${buf.toString('base64')}`;
      }
    }

    if (dataUrl.includes('image/png')) {
      return { dataUrl, format: 'PNG' };
    }
    if (dataUrl.includes('image/jpeg') || dataUrl.includes('image/jpg')) {
      return { dataUrl, format: 'JPEG' };
    }
    return await convertDataUrlToJpeg(dataUrl);
  } catch {
    return null;
  }
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mimeType }), mimeType };
}

function getImageExtension(fileName: string, mimeType?: string): string {
  const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  if (extMatch && ['jpg', 'jpeg', 'png', 'webp'].includes(extMatch[1])) {
    return extMatch[1];
  }
  if (mimeType?.includes('png')) return 'png';
  if (mimeType?.includes('webp')) return 'webp';
  return 'jpg';
}

const PHOTO_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365; // 1 year

/**
 * Uploads a single student passport photo to Supabase Storage (`dutyflow-files`)
 * and returns a cache-busted signed/public URL and storage path.
 */
export async function uploadStudentPhotoToStorage(
  fileOrDataUrl: File | Blob | string,
  fileName: string,
  registerNumber: string,
  scope: string
): Promise<{ photoUrl: string | null; photoPath: string | null; error: string | null }> {
  if (!isUUID(scope)) {
    return { photoUrl: null, photoPath: null, error: 'Not authenticated' };
  }

  let uploadPayload: File | Blob;
  let mimeType: string;

  if (typeof fileOrDataUrl === 'string') {
    const converted = dataUrlToBlob(fileOrDataUrl);
    uploadPayload = converted.blob;
    mimeType = converted.mimeType;
  } else {
    uploadPayload = fileOrDataUrl;
    mimeType = (fileOrDataUrl as File).type || 'image/jpeg';
  }

  const ext = getImageExtension(fileName, mimeType);
  const safeReg = registerNumber.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '_');
  let filePath = `${scope}/student-photos/${safeReg}.${ext}`;

  // Try image MIME first; if bucket restricts image/* MIME types (415 InvalidMimeType),
  // convert to ArrayBuffer and upload as application/octet-stream so storage-js uses options.contentType
  // instead of FormData's File.type.
  let { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, uploadPayload, {
      contentType: mimeType,
      upsert: true,
    });

  if (uploadError && /mime\s*type|InvalidMimeType|415/i.test(uploadError.message || '')) {
    const rawBuffer = await uploadPayload.arrayBuffer();
    const retryOctet = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, rawBuffer, {
        contentType: 'application/octet-stream',
        upsert: true,
      });
    uploadError = retryOctet.error;

    if (uploadError && /row-level security|AccessDenied|403|already exists/i.test(uploadError.message || '')) {
      filePath = `${scope}/student-photos/${safeReg}_${Date.now()}.${ext}`;
      const retryUnique = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, rawBuffer, {
          contentType: 'application/octet-stream',
          upsert: false,
        });
      uploadError = retryUnique.error;
    }
  } else if (uploadError && /row-level security|AccessDenied|403|already exists/i.test(uploadError.message || '')) {
    // If upsert UPDATE is blocked by RLS on existing object, upload a unique timestamped path without upsert.
    filePath = `${scope}/student-photos/${safeReg}_${Date.now()}.${ext}`;
    const retryUnique = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, uploadPayload, {
        contentType: mimeType,
        upsert: false,
      });
    uploadError = retryUnique.error;
  }

  if (uploadError) {
    return { photoUrl: null, photoPath: null, error: uploadError.message };
  }

  const version = Date.now();
  const { data: signedData, error: signedErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(filePath, PHOTO_SIGNED_URL_TTL_SECONDS);

  if (!signedErr && signedData?.signedUrl) {
    return {
      photoUrl: withCacheBuster(signedData.signedUrl, version),
      photoPath: filePath,
      error: null,
    };
  }

  const { data: publicData } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(filePath);

  if (publicData?.publicUrl) {
    return {
      photoUrl: withCacheBuster(publicData.publicUrl, version),
      photoPath: filePath,
      error: null,
    };
  }

  return {
    photoUrl: null,
    photoPath: filePath,
    error: signedErr?.message || 'Failed to generate photo URL after upload.',
  };
}

export interface BulkPhotoInputItem {
  file?: File;
  fileName: string;
  dataUrl?: string;
}

/**
 * Maps multiple uploaded image files to student profiles by matching filename with Register Number,
 * uploads matched photos to Supabase Storage in controlled batches, and persists updated profiles.
 */
export async function bulkMapStudentPhotos(
  photoFiles: BulkPhotoInputItem[],
  profiles: StudentMasterProfile[],
  scope: string = 'guest',
  institutionCode: string = '001',
  onProgress?: (completed: number, total: number) => void
): Promise<{
  updatedProfiles: StudentMasterProfile[];
  result: BulkPhotoMatchResult;
}> {
  const updatedProfiles = [...profiles];
  const matchedRegs: string[] = [];
  const unmatchedFiles: string[] = [];
  const failedFiles: string[] = [];
  const errors: string[] = [];

  interface MatchedUploadTask {
    matchIndex: number;
    item: BulkPhotoInputItem;
    registerNumber: string;
  }

  const tasks: MatchedUploadTask[] = [];

  for (const item of photoFiles) {
    const extractedReg = extractRegisterNumberFromFileName(item.fileName);
    const matchIndex = findMatchingStudentIndex(extractedReg, updatedProfiles);

    if (matchIndex !== -1) {
      tasks.push({
        matchIndex,
        item,
        registerNumber: updatedProfiles[matchIndex].registerNumber,
      });
    } else {
      unmatchedFiles.push(item.fileName);
    }
  }

  const totalTasks = tasks.length;
  let completedTasks = 0;
  const BATCH_SIZE = 8;
  const useCloudStorage = isUUID(scope);

  for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
    const batch = tasks.slice(i, i + BATCH_SIZE);

    await Promise.all(
      batch.map(async (task) => {
        const now = new Date().toISOString();
        try {
          if (useCloudStorage) {
            const source = task.item.file || task.item.dataUrl;
            if (!source) {
              failedFiles.push(task.item.fileName);
              errors.push(`${task.item.fileName}: Missing image data`);
              return;
            }
            const uploaded = await uploadStudentPhotoToStorage(
              source,
              task.item.fileName,
              task.registerNumber,
              scope
            );
            if (uploaded.error || !uploaded.photoUrl) {
              failedFiles.push(task.item.fileName);
              errors.push(`${task.item.fileName}: ${uploaded.error || 'Upload failed'}`);
              return;
            }
            updatedProfiles[task.matchIndex] = {
              ...updatedProfiles[task.matchIndex],
              photoUrl: uploaded.photoUrl,
              photoPath: uploaded.photoPath || undefined,
              photoUpdatedAt: now,
              updatedAt: now,
            };
            matchedRegs.push(task.registerNumber);
          } else {
            let localDataUrl = task.item.dataUrl;
            if ((!localDataUrl || localDataUrl.startsWith('blob:')) && task.item.file) {
              localDataUrl = await fileToDataUrl(task.item.file);
            }
            if (!localDataUrl) {
              failedFiles.push(task.item.fileName);
              errors.push(`${task.item.fileName}: Missing local image data`);
              return;
            }
            updatedProfiles[task.matchIndex] = {
              ...updatedProfiles[task.matchIndex],
              photoUrl: localDataUrl,
              photoUpdatedAt: now,
              updatedAt: now,
            };
            matchedRegs.push(task.registerNumber);
          }
        } catch (err: any) {
          failedFiles.push(task.item.fileName);
          errors.push(`${task.item.fileName}: ${err?.message || 'Unexpected upload error'}`);
        } finally {
          completedTasks += 1;
          onProgress?.(completedTasks, totalTasks);
        }
      })
    );
  }

  const { cloudSaved } = await saveStudentMasterProfiles(
    updatedProfiles,
    scope,
    institutionCode
  );

  return {
    updatedProfiles,
    result: {
      matchedCount: matchedRegs.length,
      uploadedCount: matchedRegs.length,
      failedCount: failedFiles.length,
      unmatchedCount: unmatchedFiles.length,
      matchedRegisterNumbers: matchedRegs,
      unmatchedFileNames: unmatchedFiles,
      failedFileNames: failedFiles,
      cloudSaved,
      errors: errors.length > 0 ? errors : undefined,
    },
  };
}

/**
 * Parses an Excel or CSV file containing student master directory records.
 */
export async function parseStudentDirectoryExcel(file: File): Promise<BulkUploadParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    return {
      validProfiles: [],
      totalRows: 0,
      duplicateCount: 0,
      errors: [{ row: 0, reason: 'Empty workbook: No sheets found.' }],
    };
  }

  const worksheet = workbook.Sheets[sheetName];
  const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (rows.length < 2) {
    return {
      validProfiles: [],
      totalRows: 0,
      duplicateCount: 0,
      errors: [{ row: 0, reason: 'File does not contain any data rows.' }],
    };
  }

  // 1. Identify Header Row
  let headerIndex = -1;
  let headers: string[] = [];

  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const candidate = rows[i].map((c) => String(c).toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
    const hasName = candidate.some((c) => c.includes('name') || c.includes('student'));
    const hasReg = candidate.some((c) => c.includes('reg') || c.includes('roll') || c.includes('admission'));

    if (hasName && hasReg) {
      headerIndex = i;
      headers = candidate;
      break;
    }
  }

  if (headerIndex === -1) {
    headerIndex = 0;
    headers = rows[0].map((c) => String(c).toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
  }

  const findCol = (keywords: string[]): number => {
    return headers.findIndex((h) => keywords.some((kw) => h.includes(kw)));
  };

  const colName = findCol(['studentname', 'fullname', 'name', 'candidatename']);
  const colReg = findCol(['registerno', 'registernumber', 'regno', 'rollno', 'registration', 'hallticketno']);
  const colSats = findCol(['sats', 'satsid', 'satsno', 'admissionno', 'admissionid', 'collegeid']);
  const colClass = findCol(['class', 'course', 'grade', 'standard', 'year']);
  const colStream = findCol(['stream', 'faculty', 'branch']);
  const colComb = findCol(['combination', 'comb', 'subjects', 'group']);
  const colLanguage = findCol(['language', 'secondlanguage', '2ndlanguage', 'iilanguage', 'lang']);
  const colDob = findCol(['dob', 'dateofbirth', 'birthdate']);
  const colGender = findCol(['gender', 'sex']);
  const colFather = findCol(['fathername', 'fathersname', 'parentname', 'father', 'guardian']);
  const colEmail = findCol(['email', 'emailid', 'mail']);

  if (colName === -1 || colReg === -1) {
    return {
      validProfiles: [],
      totalRows: rows.length - (headerIndex + 1),
      duplicateCount: 0,
      errors: [
        {
          row: headerIndex + 1,
          reason: 'Missing mandatory headers: Could not identify "Student Name" or "Register Number" columns.',
        },
      ],
    };
  }

  const validProfiles: StudentMasterProfile[] = [];
  const errors: { row: number; reason: string }[] = [];
  const seenRegs = new Set<string>();
  let duplicateCount = 0;
  const now = new Date().toISOString();

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => String(c).trim() === '')) continue;

    const rawName = String(row[colName] || '').trim();
    const rawReg = String(row[colReg] || '').trim().toUpperCase();

    if (!rawName) {
      errors.push({ row: r + 1, reason: 'Student Name is empty.' });
      continue;
    }

    if (!rawReg) {
      errors.push({ row: r + 1, reason: 'Register Number is empty.' });
      continue;
    }

    if (seenRegs.has(rawReg)) {
      duplicateCount++;
      continue;
    }
    seenRegs.add(rawReg);

    const satsNumber = colSats !== -1 ? String(row[colSats] || '').trim() : undefined;
    const className = colClass !== -1 && String(row[colClass] || '').trim() ? String(row[colClass]).trim().toUpperCase() : '1PUC';
    let stream = colStream !== -1 && String(row[colStream] || '').trim() ? String(row[colStream]).trim() : 'Science';
    let combination = colComb !== -1 && String(row[colComb] || '').trim() ? String(row[colComb]).trim().toUpperCase() : 'PCMB';

    // Normalize stream based on combination if stream wasn't explicitly given
    if (
      combination.includes('CEBA') ||
      combination.includes('SEBA') ||
      combination.includes('HEBA') ||
      combination.includes('MEBA') ||
      combination.includes('MSBA') ||
      combination.includes('BASM') ||
      combination.includes('BAMS') ||
      combination.includes('MBEA')
    ) {
      if (!row[colStream]) stream = 'Commerce';
    } else if (combination.includes('PCMB') || combination.includes('PCMC') || combination.includes('PCME')) {
      if (!row[colStream]) stream = 'Science';
    }

    // Parse DOB strictly to timezone-naive 'YYYY-MM-DD' (using XLSX.SSF.parse_date_code for Excel serials)
    let dob: string | undefined = undefined;
    if (colDob !== -1 && row[colDob] !== undefined && row[colDob] !== null && row[colDob] !== '') {
      const rawDobCell = row[colDob];
      if (typeof rawDobCell === 'number' && Number.isFinite(rawDobCell) && XLSX.SSF?.parse_date_code) {
        const parsed = XLSX.SSF.parse_date_code(rawDobCell);
        if (parsed && parsed.y && parsed.m && parsed.d) {
          dob = `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        }
      }
      if (!dob) {
        dob = normalizeDobToISO(rawDobCell);
      }
    }

    let gender: string | undefined = undefined;
    if (colGender !== -1 && row[colGender]) {
      const g = String(row[colGender]).trim().toLowerCase();
      if (g.startsWith('m')) gender = 'Male';
      else if (g.startsWith('f')) gender = 'Female';
      else gender = String(row[colGender]).trim();
    }

    const fatherName = colFather !== -1 ? String(row[colFather] || '').trim() || undefined : undefined;
    const emailVal = colEmail !== -1 ? String(row[colEmail] || '').trim() || undefined : undefined;
    const rawLang = colLanguage !== -1 ? String(row[colLanguage] || '').trim() : '';
    const language = rawLang
      ? rawLang.charAt(0).toUpperCase() + rawLang.slice(1).toLowerCase()
      : undefined;

    validProfiles.push({
      id: `std-${rawReg.replace(/[^A-Z0-9_-]/g, '')}-${Date.now()}-${r}-${Math.random().toString(36).substring(2, 8)}`,
      name: rawName,
      registerNumber: rawReg,
      satsNumber: satsNumber || undefined,
      className,
      stream,
      combination,
      language,
      dob,
      gender,
      fatherName,
      email: emailVal,
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    validProfiles,
    totalRows: rows.length - (headerIndex + 1),
    duplicateCount,
    errors,
  };
}

/**
 * Generates and downloads a pre-formatted Excel template for bulk student directory upload.
 */
export function downloadStudentDirectoryTemplate(): void {
  const headers = [
    'Sl No',
    'Student Full Name',
    'Register Number',
    'SATS ID',
    'Class',
    'Stream',
    'Combination',
    'Language',
    'Date of Birth',
    'Gender',
    'Father Name',
  ];

  const sampleRows = [
    [1, 'Aarav Patel', '24PU0101', 'SATS10884920', '1PUC', 'Science', 'PCMB', 'Kannada', '2008-05-14', 'Male', 'Rajesh Patel'],
    [2, 'Ananya Sharma', '24PU0102', 'SATS10884921', '1PUC', 'Science', 'PCMB', 'Hindi', '2008-09-22', 'Female', 'Mahesh Sharma'],
    [3, 'Bhavya Rao', '24PU0103', 'SATS10884922', '1PUC', 'Science', 'PCMC', 'Sanskrit', '2008-01-30', 'Female', 'Suresh Rao'],
    [4, 'Deepak Kumar', '24PU0201', 'SATS10884930', '1PUC', 'Commerce', 'CEBA', 'Kannada', '2008-03-18', 'Male', 'Gopal Kumar'],
    [5, 'Eshwar Murthy', '23PU0101', 'SATS10773810', '2PUC', 'Science', 'PCMB', 'Sanskrit', '2007-04-10', 'Male', 'Narayana Murthy'],
  ];

  const data = [headers, ...sampleRows];
  const ws = XLSX.utils.aoa_to_sheet(data);

  // Set nice column widths
  ws['!cols'] = [
    { wch: 8 },  // Sl No
    { wch: 24 }, // Name
    { wch: 18 }, // Register Number
    { wch: 18 }, // SATS ID
    { wch: 12 }, // Class
    { wch: 14 }, // Stream
    { wch: 14 }, // Combination
    { wch: 14 }, // Language
    { wch: 14 }, // DOB
    { wch: 10 }, // Gender
    { wch: 22 }, // Father Name
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Student Directory');

  XLSX.writeFile(wb, 'DutyFlow_Student_Master_Directory_Template.xlsx');
}

/**
 * Exports the active directory list to Excel (.xlsx).
 */
export function exportStudentDirectoryToExcel(profiles: StudentMasterProfile[]): void {
  const headers = [
    'Sl No',
    'Student Full Name',
    'Register Number',
    'SATS ID',
    'Class',
    'Stream',
    'Combination',
    'Language',
    'Date of Birth',
    'Gender',
    'Father Name',
    'Photo Attached',
  ];

  const rows = profiles.map((p, idx) => [
    idx + 1,
    p.name,
    p.registerNumber,
    p.satsNumber || '—',
    p.className,
    p.stream,
    p.combination,
    p.language || '—',
    formatDobToDDMMYYYY(p.dob, '—'),
    p.gender || '—',
    p.fatherName || '—',
    p.photoUrl ? 'YES' : 'NO',
  ]);

  const data = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);

  ws['!cols'] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 22 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Student Directory');

  XLSX.writeFile(wb, `DutyFlow_Student_Master_Directory_${new Date().toISOString().split('T')[0]}.xlsx`);
}
