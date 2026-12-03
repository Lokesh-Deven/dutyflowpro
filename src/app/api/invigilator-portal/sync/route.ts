import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import {
  getInvigilatorDataServer,
  saveInvigilatorDataServer,
} from '@/lib/server-published-store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

function normalizeIdentifier(id: string): string {
  return (id || '').trim().toLowerCase();
}

/**
 * GET /api/invigilator-portal/sync
 *
 * Resolves institution by code, then returns the invigilator directory,
 * saved allotments (with room-invigilator assignments), and published
 * seating allocations from the shared server store + Supabase fallback.
 *
 * Query params:
 *   institutionCode - 3-digit code (e.g. '001')
 *   institutionId   - optional UUID
 *   identifier      - email or mobile of the invigilator
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const institutionCode = (searchParams.get('institutionCode') || '').trim();
    const institutionIdParam = (searchParams.get('institutionId') || '').trim();
    const identifier = (searchParams.get('identifier') || '').trim();

    if (!institutionCode && !institutionIdParam) {
      return NextResponse.json(
        { success: false, error: 'Institution code or id is required.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    let institutionId: string = institutionIdParam;
    let resolvedCode: string = institutionCode;
    let institutionName: string = 'Institution';
    let invigilatorDirectory: any[] = [];
    let savedAllotments: any[] = [];

    // Step 1: Load from shared server store (file-persisted, cross-device)
    const serverData = getInvigilatorDataServer(resolvedCode, institutionId);
    if (serverData) {
      if (serverData.institutionName && institutionName === 'Institution') {
        institutionName = serverData.institutionName;
      }
      if (serverData.institutionId && !institutionId) {
        institutionId = serverData.institutionId;
      }
      invigilatorDirectory = serverData.invigilatorDirectory || [];
      savedAllotments = serverData.savedAllotments || [];
    }

    // Step 2: Resolve institution from Supabase if needed
    if (!institutionId && resolvedCode) {
      const cleanFormatted = resolvedCode.padStart(3, '0');
      try {
        const { data: regData } = await supabase
          .from('institution_code_registry')
          .select('institution_id, institution_code, institution_name')
          .eq('institution_code', cleanFormatted)
          .maybeSingle();

        if (regData?.institution_id) {
          institutionId = regData.institution_id;
          resolvedCode = regData.institution_code;
          institutionName = regData.institution_name || institutionName;
        } else {
          const { data: profData } = await supabase
            .from('profiles')
            .select('id, institution_code, institution_name')
            .eq('institution_code', cleanFormatted)
            .maybeSingle();

          if (profData?.id) {
            institutionId = profData.id;
            resolvedCode = profData.institution_code || cleanFormatted;
            institutionName = profData.institution_name || institutionName;
          }
        }
      } catch (_) {}
    }

    // Step 3: Query Supabase directly FIRST for fresh invigilator directory & saved allotments
    if (institutionId) {
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(institutionId);
      if (isUUID) {
        try {
          const [profRes, allotmentsRes] = await Promise.all([
            supabase
              .from('profiles')
              .select('invigilator_directory, institution_name')
              .eq('id', institutionId)
              .maybeSingle(),
            supabase
              .from('saved_allotments')
              .select('*')
              .eq('user_id', institutionId)
              .order('created_at', { ascending: false }),
          ]);

          if (profRes.data?.invigilator_directory && Array.isArray(profRes.data.invigilator_directory) && profRes.data.invigilator_directory.length > 0) {
            invigilatorDirectory = profRes.data.invigilator_directory;
          }
          if (profRes.data?.institution_name) {
            institutionName = profRes.data.institution_name;
          }

          const allotmentsData = allotmentsRes.data;
          if (allotmentsData && Array.isArray(allotmentsData) && allotmentsData.length > 0) {
            const dbAllotments: any[] = [];
            for (const row of allotmentsData) {
              if (row.assignments?._record_type !== 'SeatingAllocation' && row.id !== `dutyflow_workspace_${institutionId}`) {
                dbAllotments.push({
                  id: row.id,
                  name: row.name,
                  invigilators: row.invigilators || [],
                  examinations: row.examinations || [],
                  assignments: row.assignments || {},
                  createdAt: row.created_at,
                  status: row.status || 'Draft',
                  roomAllocations: row.assignments?.roomAllocations || row.room_allocations || undefined,
                });
              }
            }
            if (dbAllotments.length > 0) {
              savedAllotments = dbAllotments;
            }
          }
        } catch (_) {}

        // SECURITY DEFINER RPC fallback when RLS blocks direct saved_allotments reads
        if (savedAllotments.length === 0) {
          try {
            const { data: rpcData } = await supabase.rpc('get_invigilator_portal_sync_data', {
              p_institution_code: resolvedCode || '',
              p_institution_id: institutionId || null,
            });
            if (rpcData?.success && Array.isArray(rpcData.savedAllotments) && rpcData.savedAllotments.length > 0) {
              savedAllotments = rpcData.savedAllotments;
            }
            if (rpcData?.success && Array.isArray(rpcData.invigilatorDirectory) && invigilatorDirectory.length === 0) {
              invigilatorDirectory = rpcData.invigilatorDirectory;
            }
          } catch (_) {}
        }

        // Persist fresh Supabase data to server store
        if (invigilatorDirectory.length > 0 || savedAllotments.length > 0) {
          saveInvigilatorDataServer({
            institutionCode: resolvedCode,
            institutionId,
            institutionName,
            invigilatorDirectory,
            savedAllotments,
          });
        }
      }
    }

    // Step 4: Find matching invigilator if identifier provided
    let matchedInvigilator: any = null;
    if (identifier) {
      const cleanId = normalizeIdentifier(identifier);
      const cleanMob = cleanId.replace(/[^0-9]/g, '');

      const matchesInv = (inv: any): boolean => {
        if (!inv) return false;
        const em = (inv.email || '').trim().toLowerCase();
        const mob = (inv.mobile || '').trim().replace(/[^0-9]/g, '');
        if (em && em === cleanId) return true;
        if (mob && cleanMob && cleanMob.length >= 6) {
          return mob === cleanMob || mob.endsWith(cleanMob) || cleanMob.endsWith(mob);
        }
        return false;
      };

      for (const inv of invigilatorDirectory) {
        if (matchesInv(inv)) {
          matchedInvigilator = inv;
          break;
        }
      }

      // Also search within saved allotment invigilator lists
      if (!matchedInvigilator) {
        for (const allot of savedAllotments) {
          if (Array.isArray(allot.invigilators)) {
            const found = allot.invigilators.find(matchesInv);
            if (found) {
              matchedInvigilator = found;
              break;
            }
          }
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        institutionId,
        institutionCode: resolvedCode,
        institutionName,
        invigilatorDirectory,
        savedAllotments,
        roomPublishMap: serverData?.roomPublishMap || {},
        allocations: serverData?.allocations || [],
        matchedInvigilator,
        allocationsCount: serverData?.allocations?.length || 0,
        timestamp: new Date().toISOString(),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in invigilator-portal sync API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

/**
 * POST /api/invigilator-portal/sync
 *
 * Syncs invigilator directory and allotments to the server store
 * so they are accessible from any device.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = (body.action || '').trim();
    const institutionCode = (body.institutionCode || '').trim() || '001';
    const institutionId = (body.institutionId || '').trim();
    const institutionName = (body.institutionName || '').trim();

    if (action === 'sync-invigilators') {
      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
        invigilatorDirectory: body.invigilatorDirectory || [],
        savedAllotments: body.savedAllotments || [],
      });

      return NextResponse.json(
        { success: true, synced: true },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (action === 'sync-publishing') {
      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
        roomPublishMap: body.roomPublishMap || {},
      });

      return NextResponse.json(
        { success: true, synced: true },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // Fallback: redirect as GET
    const getUrl = new URL(req.url);
    if (institutionCode) getUrl.searchParams.set('institutionCode', institutionCode);
    if (institutionId) getUrl.searchParams.set('institutionId', institutionId);
    if (body.identifier) getUrl.searchParams.set('identifier', body.identifier);

    return GET(new NextRequest(getUrl.toString(), { headers: req.headers }));
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Invalid request body' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }
}
