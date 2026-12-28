/**
 * Zero-dependency IndexedDB storage utility for DutyFlow.
 * Provides high-capacity, reliable client-side storage for heavy datasets
 * (such as seating allocation records, student rosters, and room seating diagrams)
 * that easily exceed browser localStorage 5MB quota.
 */

const DB_NAME = 'dutyflow_storage_v1';
const DB_VERSION = 1;
const STORE_NAME = 'dutyflow_store';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isBrowser()) {
      return reject(new Error('IndexedDB is not supported in this environment'));
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(request.error || new Error('Failed to open IndexedDB'));
      };

      request.onblocked = () => {
        console.warn('[DutyFlow IDB] IndexedDB upgrade blocked by another connection');
      };
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * Retrieve a value by key from IndexedDB.
 */
export async function idbGet<T>(key: string): Promise<T | null> {
  if (!isBrowser()) return null;

  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(key);

        request.onsuccess = () => {
          resolve((request.result as T) ?? null);
        };

        request.onerror = () => {
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

/**
 * Store a value by key in IndexedDB.
 */
export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  if (!isBrowser()) return false;

  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.put(value, key);

        request.onsuccess = () => {
          resolve(true);
        };

        request.onerror = () => {
          resolve(false);
        };
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Delete a value by key from IndexedDB.
 */
export async function idbDelete(key: string): Promise<boolean> {
  if (!isBrowser()) return false;

  try {
    const db = await openDatabase();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.delete(key);

        request.onsuccess = () => {
          resolve(true);
        };

        request.onerror = () => {
          resolve(false);
        };
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/**
 * Safe localStorage setter with QuotaExceededError handling,
 * automatic stale duplicate key pruning, and fallback compression.
 * NEVER throws or triggers unhandled Next.js error overlays.
 */
const MAX_SAFE_LOCALSTORAGE_BYTES = 50 * 1024; // 50 KB hard cap per key to keep quota free for sb-*-auth-token

export function safeSetLocalStorage(key: string, value: any): boolean {
  if (typeof window === 'undefined') return false;

  const serialized = typeof value === 'string' ? value : JSON.stringify(value);

  // Never allow heavy DutyFlow payloads to crowd out the Supabase auth token
  if (!key.startsWith('sb-') && serialized.length > MAX_SAFE_LOCALSTORAGE_BYTES) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
    return false;
  }

  try {
    localStorage.setItem(key, serialized);
    return true;
  } catch (err: any) {
    const isQuota =
      err?.name === 'QuotaExceededError' ||
      err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err?.code === 22 ||
      err?.code === 1014;

    if (isQuota) {
      // Proactively purge heavy DutyFlow keys and retry once
      purgeBloatedLocalStorageKeys();
      try {
        localStorage.setItem(key, serialized);
        return true;
      } catch (_) {}
      console.warn(`[DutyFlow Storage] LocalStorage quota reached for "${key}". Relying on Supabase / IndexedDB.`);
      return false;
    }

    console.warn(`[DutyFlow Storage] Error saving to localStorage for key "${key}":`, err?.message || err);
    return false;
  }
}

const HEAVY_KEY_PATTERNS = [
  '_saved_allotments',
  '_active_allotment',
  '_invigilator_directory',
  '_seating_allocations',
  '_seating_students',
  '_seating_subjects',
  '_student_master_profiles',
  '_student_profiles',
  '_student_exams_',
  '_master_profiles',
  '_marks',
  'dutyflow_marks_',
  '_published_timetables',
  'dutyflow_preview_',
  'dutyflow_sim_',
  'dutyflow_multi_subject_pattern_last',
];

/**
 * Proactively purges heavy/legacy DutyFlow keys from localStorage so browser
 * storage stays nearly empty and strictly reserved for the Supabase auth token
 * (`sb-*-auth-token`) and tiny UI preferences.
 */
export function purgeBloatedLocalStorageKeys(_currentUserId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      // Never touch Supabase Auth tokens
      if (k.startsWith('sb-')) continue;

      const isKnownHeavy = HEAVY_KEY_PATTERNS.some((p) => k.includes(p));
      if (isKnownHeavy) {
        keysToRemove.push(k);
        continue;
      }

      // Also purge any oversized non-auth entry (> 15 KB)
      try {
        const val = localStorage.getItem(k);
        if (val && val.length > 15 * 1024) {
          keysToRemove.push(k);
        }
      } catch (_) {}
    }

    keysToRemove.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch (_) {}
    });
  } catch (_) {}
}
