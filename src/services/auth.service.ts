import { createServerSupabaseClient } from '@/lib/supabase-server';
import { handleSupabaseError } from '@/lib/supabase';
import { authRepository } from '@/repositories/auth.repository';
import type { Database } from '@/types/database.types';
import { isDistrictRole } from '@/lib/member-sync';
import { normalizePortalRole, pickPrimaryRole } from '@/lib/portal-roles';

type MemberProfile = Database['public']['Tables']['member_profiles']['Row'];
type MemberRole = Database['public']['Tables']['member_roles']['Row'];
type Club = Database['public']['Tables']['clubs']['Row'];
type District = Database['public']['Tables']['districts']['Row'];

export interface AuthUserProfile {
  profile: MemberProfile;
  roles: MemberRole[];
  club: Club | null;
  district: District | null;
  primaryRole: string;
}

export class AuthService {
  /**
   * Fetches the complete contextual profile for an authenticated Clerk user (auth_id).
   * Roles are returned with canonical portal labels for consistent UI / dropdowns.
   */
  async getFullUserProfile(authId: string): Promise<AuthUserProfile | null> {
    try {
      const supabase = await createServerSupabaseClient();

      const { data: profileRows } = await supabase
        .from('member_profiles')
        .select('*')
        .eq('auth_id', authId)
        .is('deleted_at', null);

      const profileList = profileRows || [];
      if (profileList.length === 0) return null;

      const profileWithRoles = await Promise.all(
        profileList.map(async (p) => {
          const { data: roleRows } = await supabase
            .from('member_roles')
            .select('*')
            .eq('member_id', p.id)
            .is('deleted_at', null);
          return { profile: p, roles: roleRows || [] };
        })
      );

      const districtMatch = profileWithRoles.find((row) =>
        row.roles.some((r) => isDistrictRole(r.role))
      );
      const chosen = districtMatch || profileWithRoles.find((row) => row.profile.club_id) || profileWithRoles[0];
      const profile = chosen.profile;
      const roles = (chosen.roles || []).map((r) => ({
        ...r,
        role: normalizePortalRole(r.role) || r.role,
      }));

      let club: Club | null = null;
      let district: District | null = null;

      const clubId =
        profile.club_id ||
        (roles || []).find((r) => r.club_id)?.club_id ||
        null;

      if (clubId) {
        const { data: clubData } = await supabase
          .from('clubs')
          .select('*')
          .eq('id', clubId)
          .is('deleted_at', null)
          .maybeSingle();
        club = clubData as Club | null;

        if (club?.district_id) {
          const { data: distData } = await supabase
            .from('districts')
            .select('*')
            .eq('id', club.district_id)
            .is('deleted_at', null)
            .maybeSingle();
          district = distData as District | null;
        }
      }

      return {
        profile,
        roles: roles || [],
        club,
        district,
        primaryRole: pickPrimaryRole(roles.map((r) => r.role)),
      };
    } catch (err) {
      handleSupabaseError(err, 'AuthService.getFullUserProfile');
      return null;
    }
  }

  /** Load by member_profiles.id after linkAndLoadMemberProfile (avoids auth_id race). */
  async getFullUserProfileByMemberId(memberId: string): Promise<AuthUserProfile | null> {
    try {
      const supabase = await createServerSupabaseClient();
      const { data: profile } = await supabase
        .from('member_profiles')
        .select('*')
        .eq('id', memberId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!profile) return null;

      const { data: roleRows } = await supabase
        .from('member_roles')
        .select('*')
        .eq('member_id', profile.id)
        .is('deleted_at', null);

      const roles = (roleRows || []).map((r) => ({
        ...r,
        role: normalizePortalRole(r.role) || r.role,
      }));

      let club: Club | null = null;
      let district: District | null = null;
      const clubId = profile.club_id || roles.find((r) => r.club_id)?.club_id || null;

      if (clubId) {
        const { data: clubData } = await supabase
          .from('clubs')
          .select('*')
          .eq('id', clubId)
          .is('deleted_at', null)
          .maybeSingle();
        club = clubData as Club | null;

        if (club?.district_id) {
          const { data: distData } = await supabase
            .from('districts')
            .select('*')
            .eq('id', club.district_id)
            .is('deleted_at', null)
            .maybeSingle();
          district = distData as District | null;
        }
      }

      return {
        profile,
        roles,
        club,
        district,
        primaryRole: pickPrimaryRole(roles.map((r) => r.role)),
      };
    } catch (err) {
      handleSupabaseError(err, 'AuthService.getFullUserProfileByMemberId');
      return null;
    }
  }

  async findById(id: string) {
    return authRepository.findById(id);
  }

  async findMany(options: any = {}) {
    return authRepository.findMany(options);
  }

  async create(payload: Database['public']['Tables']['member_profiles']['Insert']) {
    return authRepository.create(payload);
  }

  async update(id: string, payload: Database['public']['Tables']['member_profiles']['Update']) {
    return authRepository.update(id, payload);
  }

  async delete(id: string) {
    return authRepository.softDelete(id);
  }
}

export const authService = new AuthService();
