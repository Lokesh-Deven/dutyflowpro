"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback, useMemo } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { useRouter } from 'next/navigation';
import { isUUID } from './storage-service';
import { getOrCreateInstitutionCode, registerLocalInstitution, formatInstitutionCode, ensureInstitutionCodeRegistryRecord } from './institution-service';

export type SubscriptionStatus = 'Subscribed' | 'Unsubscribed' | 'Free Access';
export type DownloadCategory = 'master_roster' | 'individual_profile' | 'daywise_profile';

export interface DownloadQuota {
  master_roster: number;
  individual_profile: number;
  daywise_profile: number;
}

export const QUOTA_LIMITS: Record<DownloadCategory, number> = {
  master_roster: 3,
  individual_profile: 3,
  daywise_profile: 3,
};

export interface UserProfile {
  id: string; // Internal Institution ID (UUID)
  institution_id: string; // Internal Institution ID (UUID)
  institution_code: string; // 3-digit User-facing Institution Code (e.g. '001')
  email: string;
  institution_name: string;
  approval_status: 'pending' | 'approved' | 'rejected' | 'suspended';
  approved_at?: string | null;
  approved_by?: string | null;
  rejection_reason?: string | null;
  subscription_status: SubscriptionStatus;
  subscription_start_date: string | null;
  subscription_end_date: string | null;
  download_count: number;
  master_roster_downloads: number;
  individual_profile_downloads: number;
  daywise_profile_downloads: number;
  signatory_name?: string | null;
  signatory_designation?: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isSubscribed: boolean;
  isUnsubscribed: boolean;
  isFreeAccess: boolean;
  isApproved: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  quota: DownloadQuota;
  canDownload: (category: DownloadCategory) => { allowed: boolean; remaining: number; current: number; max: number };
  recordCategoryDownload: (category: DownloadCategory, count?: number) => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (institutionName: string, email: string, password: string) => Promise<{ error: Error | null; needsEmailConfirmation?: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (updated: Partial<UserProfile>) => Promise<{ error: Error | null }>;
  recordDownload: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
}

export const DEFAULT_GUEST_PROFILE: UserProfile = {
  id: 'guest-session',
  institution_id: 'guest-session',
  institution_code: '001',
  email: 'guest@dutyflow.in',
  institution_name: 'Guest Profile',
  approval_status: 'approved',
  subscription_status: 'Free Access',
  subscription_start_date: new Date().toISOString(),
  subscription_end_date: null,
  download_count: 0,
  master_roster_downloads: 0,
  individual_profile_downloads: 0,
  daywise_profile_downloads: 0,
  signatory_name: null,
  signatory_designation: null,
};

const getGuestProfile = (): UserProfile => {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('dutyflow_guest_profile');
      if (stored) {
        const parsed = JSON.parse(stored);
        delete parsed.institution_logo;
        const email = parsed.email === 'guestuser@dutyflow.in' ? 'guest@dutyflow.in' : (parsed.email || 'guest@dutyflow.in');
        return {
          ...DEFAULT_GUEST_PROFILE,
          ...parsed,
          email,
        };
      }
    } catch (_) { }
  }
  return DEFAULT_GUEST_PROFILE;
};

// Helper to construct an authenticated UserProfile from Supabase User object
export const createProfileFromUser = (currentUser: User, dbData?: any): UserProfile => {
  const meta = currentUser.user_metadata || {};
  const institutionName = (dbData?.institution_name && dbData.institution_name !== 'Guest Profile' ? dbData.institution_name : null)
    || (meta.institution_name as string)
    || (currentUser.email ? currentUser.email.split('@')[0] : 'Institution');

  const signatoryName = dbData?.signatory_name
    || (meta.signatory_name as string)
    || null;

  const signatoryDesignation = dbData?.signatory_designation
    || (meta.signatory_designation as string)
    || null;

  const subscriptionStatus = (dbData?.subscription_status as SubscriptionStatus)
    || 'Free Access';

  const downloadCount = dbData?.download_count ?? 0;
  const isGuest = currentUser.id === 'guest-session';
  const approvalStatus = (dbData?.approval_status as 'pending' | 'approved' | 'rejected' | 'suspended')
    || (isGuest ? 'approved' : (dbData?.institution_code ? 'approved' : 'pending'));

  const institutionCode = dbData?.institution_code
    ? formatInstitutionCode(dbData.institution_code)
    : (isGuest ? '001' : (meta.institution_code ? formatInstitutionCode(meta.institution_code) : ''));
  const institutionId = dbData?.institution_id || currentUser.id;

  return {
    id: currentUser.id,
    institution_id: institutionId,
    institution_code: institutionCode,
    email: dbData?.email || currentUser.email || '',
    institution_name: institutionName,
    approval_status: approvalStatus,
    approved_at: dbData?.approved_at || null,
    approved_by: dbData?.approved_by || null,
    rejection_reason: dbData?.rejection_reason || null,
    subscription_status: subscriptionStatus,
    subscription_start_date: dbData?.subscription_start_date || dbData?.created_at || currentUser.created_at || new Date().toISOString(),
    subscription_end_date: dbData?.subscription_end_date || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    download_count: downloadCount,
    master_roster_downloads: downloadCount,
    individual_profile_downloads: downloadCount,
    daywise_profile_downloads: downloadCount,
    signatory_name: signatoryName,
    signatory_designation: signatoryDesignation,
  };
};

export const clearActiveAllotmentStorage = (userId?: string) => {
  if (typeof window === 'undefined') return;
  try {
    // Strictly clear transient guest data so it never leaks into user workspace
    const guestKeys = [
      'dutyflow_guest_examinations',
      'dutyflow_guest_invigilators',
      'dutyflow_guest_active_allotment',
      'dutyflow_guest_profile',
    ];
    guestKeys.forEach((k) => localStorage.removeItem(k));
  } catch (_) { }
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const fetchProfile = useCallback(async (currentUser: User) => {
    if (!currentUser?.id || currentUser.id === 'guest-session') {
      setProfile(getGuestProfile());
      setIsLoading(false);
      return;
    }

    // Preserve existing authenticated profile while re-fetching so approval_status never flickers
    setProfile(prev => {
      if (prev && prev.id === currentUser.id && prev.institution_name !== 'Guest Profile') {
        return prev;
      }
      return createProfileFromUser(currentUser);
    });

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (error) {
        console.error('Error fetching profile from database:', error.message || error);
        setProfile(prev => (prev && prev.id === currentUser.id ? prev : createProfileFromUser(currentUser)));
        return;
      }

      if (data) {
        const code = data.institution_code || '';
        const rawStatus = data.approval_status as 'pending' | 'approved' | 'rejected' | 'suspended' | undefined;
        const approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended' =
          rawStatus === 'rejected' || rawStatus === 'suspended'
            ? rawStatus
            : rawStatus === 'approved' || Boolean(code)
              ? 'approved'
              : 'pending';

        if (code) {
          registerLocalInstitution(code, currentUser.id, currentUser.email || '', data.institution_name || 'Institution');
        }
        setProfile(createProfileFromUser(currentUser, { ...data, approval_status: approvalStatus, institution_code: code, institution_id: currentUser.id }));
      } else {
        // First-time user without profile row: construct pending profile with NO code
        const newProfile = createProfileFromUser(currentUser, { approval_status: 'pending', institution_code: '', institution_id: currentUser.id });
        setProfile(newProfile);

        const insertRow = {
          id: currentUser.id,
          institution_id: currentUser.id,
          institution_code: '', // Assigned ONLY after Super Admin approval
          email: currentUser.email || '',
          institution_name: newProfile.institution_name,
          approval_status: 'pending',
          subscription_status: newProfile.subscription_status,
          subscription_start_date: newProfile.subscription_start_date,
          subscription_end_date: newProfile.subscription_end_date,
          download_count: 0,
          signatory_name: newProfile.signatory_name,
          signatory_designation: newProfile.signatory_designation,
        };
        try {
          await supabase.from('profiles').upsert(insertRow);
        } catch (_) {}
      }
    } catch (err: any) {
      console.error('Error in fetchProfile:', err?.message || err);
      setProfile(prev => (prev && prev.id === currentUser.id ? prev : createProfileFromUser(currentUser)));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    let activeUserId: string | null = null;

    // Initial session load
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        activeUserId = session.user.id;
        fetchProfile(session.user);
      } else {
        activeUserId = null;
        setProfile(getGuestProfile());
        setIsLoading(false);
      }
    }).catch(err => {
      console.error('getSession error:', err);
      if (isMounted) {
        setProfile(getGuestProfile());
        setIsLoading(false);
      }
    });

    // Auth state listener (avoid resetting profile on TOKEN_REFRESHED / repeated events for same user)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        if (event === 'SIGNED_IN' && activeUserId !== session.user.id) {
          clearActiveAllotmentStorage(session.user.id);
        }
        if (event === 'PASSWORD_RECOVERY') {
          activeUserId = session.user.id;
          fetchProfile(session.user);
          router.push('/reset-password');
          return;
        }
        const userChanged = activeUserId !== session.user.id;
        activeUserId = session.user.id;
        if (userChanged || event === 'USER_UPDATED') {
          fetchProfile(session.user);
        }
      } else {
        activeUserId = null;
        setProfile(getGuestProfile());
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  // Subscription plans temporarily suspended — full unrestricted access granted to all users
  const isSubscribed = true;
  const isUnsubscribed = false;
  const isFreeAccess = false;

  const isGuest = !user || user.id === 'guest-session';
  const approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended' = isGuest
    ? 'approved'
    : (profile?.approval_status === 'rejected' || profile?.approval_status === 'suspended'
        ? profile.approval_status
        : (profile?.approval_status === 'approved' || Boolean(profile?.institution_code) ? 'approved' : 'pending'));
  const isApproved = approvalStatus === 'approved';

  const refreshProfile = useCallback(async () => {
    if (user && user.id !== 'guest-session') {
      await fetchProfile(user);
    }
  }, [user, fetchProfile]);

  // Auto-refresh periodically ONLY when profile is hydrated and genuinely pending approval
  useEffect(() => {
    if (isLoading || !user || user.id === 'guest-session' || !profile || profile.id !== user.id || isApproved) return;
    const interval = setInterval(() => {
      refreshProfile();
    }, 30000);
    return () => clearInterval(interval);
  }, [isLoading, user, profile, isApproved, refreshProfile]);

  const quota: DownloadQuota = useMemo(() => ({
    master_roster: profile?.master_roster_downloads ?? 0,
    individual_profile: profile?.individual_profile_downloads ?? 0,
    daywise_profile: profile?.daywise_profile_downloads ?? 0,
  }), [profile?.master_roster_downloads, profile?.individual_profile_downloads, profile?.daywise_profile_downloads]);

  const canDownload = useCallback((category: DownloadCategory) => {
    // If institution is awaiting Super Admin approval, downloads and exports are restricted
    if (!isApproved) {
      return {
        allowed: false,
        remaining: 0,
        current: quota[category] || 0,
        max: 0,
      };
    }
    // Unrestricted downloads while subscription plans are suspended
    return {
      allowed: true,
      remaining: 9999,
      current: quota[category] || 0,
      max: 9999,
    };
  }, [isApproved, quota]);

  const recordCategoryDownload = async (category: DownloadCategory, count: number = 1) => {
    const incrementAmount = Math.max(1, count);
    const countKey = category === 'master_roster'
      ? 'master_roster_downloads'
      : category === 'individual_profile'
        ? 'individual_profile_downloads'
        : 'daywise_profile_downloads';

    if (!user) {
      setProfile(prev => {
        const currentProfile = prev || DEFAULT_GUEST_PROFILE;
        const newProfile: UserProfile = {
          ...currentProfile,
          [countKey]: (currentProfile[countKey] || 0) + incrementAmount,
          download_count: (currentProfile.download_count || 0) + incrementAmount,
        };

        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('dutyflow_guest_profile', JSON.stringify(newProfile));
          } catch (_) { }
        }
        return newProfile;
      });
      return;
    }

    try {
      setProfile(prev => {
        if (!prev) return null;
        return {
          ...prev,
          [countKey]: (prev[countKey] || 0) + incrementAmount,
          download_count: (prev.download_count || 0) + incrementAmount,
        };
      });

      // Update Supabase Database
      await supabase.rpc('increment_category_download', {
        p_user_id: user.id,
        p_category: category,
        p_count: incrementAmount,
      });
    } catch (err) {
      console.error('Failed to increment category download in database:', err);
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { error };
      }

      if (data.user) {
        clearActiveAllotmentStorage(data.user.id);
        setIsLoading(true);
        setUser(data.user);
        setSession(data.session);
        await fetchProfile(data.user);
      }

      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const signUp = async (institutionName: string, email: string, password: string) => {
    try {
      const trimmedInst = institutionName.trim();
      const trimmedEmail = email.trim();

      const redirectUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/dashboard/examination-timetable`
        : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            institution_name: trimmedInst,
          },
        },
      });

      if (error) {
        return { error };
      }

      if (data.user) {
        clearActiveAllotmentStorage(data.user.id);
        const now = new Date();
        const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

        // Always register the pending institution in Supabase so the Super Admin console sees it immediately
        try {
          await fetch('/api/auth/register-pending-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: data.user.id,
              email: trimmedEmail,
              institutionName: trimmedInst,
            }),
          });
        } catch (apiErr) {
          console.warn('register-pending-profile notification warning:', apiErr);
        }

        // NOTE: Institution Code is NOT assigned on sign up.
        // It is generated and assigned ONLY after Super Admin approval.
        const newProfileData: UserProfile = {
          id: data.user.id,
          institution_id: data.user.id,
          institution_code: '', // Assigned ONLY after Super Admin approval
          email: trimmedEmail,
          institution_name: trimmedInst,
          approval_status: 'pending',
          subscription_status: 'Free Access',
          subscription_start_date: now.toISOString(),
          subscription_end_date: endDate.toISOString(),
          download_count: 0,
          master_roster_downloads: 0,
          individual_profile_downloads: 0,
          daywise_profile_downloads: 0,
          signatory_name: null,
          signatory_designation: null,
        };

        if (data.session) {
          setUser(data.user);
          setSession(data.session);
          setProfile(newProfileData);
          const insertRow: any = {
            id: data.user.id,
            institution_id: data.user.id,
            institution_code: '', // Pending approval
            email: trimmedEmail,
            institution_name: trimmedInst,
            approval_status: 'pending',
            subscription_status: 'Free Access',
            subscription_start_date: now.toISOString(),
            subscription_end_date: endDate.toISOString(),
            download_count: 0,
          };
          try {
            await supabase.from('profiles').upsert(insertRow);
          } catch (_) {
            try {
              delete insertRow.institution_id;
              delete insertRow.institution_code;
              delete insertRow.approval_status;
              await supabase.from('profiles').upsert(insertRow);
            } catch (__) {}
          }
          return { error: null, needsEmailConfirmation: false };
        } else {
          return { error: null, needsEmailConfirmation: true };
        }
      }

      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const updateProfile = async (updated: Partial<UserProfile>) => {
    if (!user || !isUUID(user.id)) {
      const updatedProfile = { ...(profile || DEFAULT_GUEST_PROFILE), ...updated };
      setProfile(updatedProfile);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('dutyflow_guest_profile', JSON.stringify(updatedProfile));
        } catch (_) { }
      }
      return { error: null };
    }
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ ...updated, updated_at: new Date().toISOString() })
        .eq('id', user.id);

      if (error) return { error };

      if (updated.institution_name !== undefined) {
        supabase.auth.updateUser({
          data: {
            institution_name: updated.institution_name,
          }
        }).catch(err => console.error('Error updating user metadata:', err));

        Promise.resolve(
          supabase
            .from('institution_code_registry')
            .update({
              institution_name: updated.institution_name,
              updated_at: new Date().toISOString(),
            })
            .eq('institution_id', user.id)
        ).catch(() => {});
      }

      setProfile(prev => prev ? { ...prev, ...updated } : null);
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const recordDownload = async () => {
    await recordCategoryDownload('master_roster');
  };

  const signOut = async () => {
    try {
      if (user) {
        await supabase.auth.signOut();
      }
      setUser(null);
      setSession(null);
      setProfile(DEFAULT_GUEST_PROFILE);
      clearActiveAllotmentStorage();

      // Clean up all local storage session items on sign out
      if (typeof window !== 'undefined') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('dutyflow_')) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
      }

      router.push('/');
    } catch (err) {
      console.error('Error signing out:', err);
      router.push('/');
    }
  };

  const resetPassword = async (email: string) => {
    try {
      const cleanEmail = email.trim();
      const redirectUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/reset-password`
        : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });
      if (error) {
        return { error };
      }
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const updatePassword = async (newPassword: string) => {
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        return { error };
      }
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      session,
      profile,
      isLoading,
      isSubscribed,
      isUnsubscribed,
      isFreeAccess,
      isApproved,
      approvalStatus,
      quota,
      canDownload,
      recordCategoryDownload,
      signIn,
      signUp,
      signOut,
      refreshProfile,
      updateProfile,
      recordDownload,
      resetPassword,
      updatePassword,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
