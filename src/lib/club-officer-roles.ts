import { generateSupabaseJWT } from "@/lib/jwt";
import { normalizePortalRole } from "@/lib/portal-roles";
import { canonicalizeZone, isZrrRole } from "@/lib/zones";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Exactly one of these roles per club.
 * Vice President is separate from President — VP is never treated as President.
 */
export const UNIQUE_CLUB_OFFICER_ROLES = new Set([
  "President",
  "Vice President",
  "Joint Secretary",
]);

/** Secretaries may be several; soft-cap keeps boards tidy. */
export const MAX_SECRETARIES_PER_CLUB = 3;

/** ZRRs are district-wide by zone, not by club. */
export const MAX_ZRRS_PER_ZONE = 2;

export function isUniqueClubOfficerRole(role: string) {
  const canonical = normalizePortalRole(role) || String(role || "").trim();
  return UNIQUE_CLUB_OFFICER_ROLES.has(canonical);
}

async function supabaseFetch(path: string, options: RequestInit = {}) {
  const bearerToken = await generateSupabaseJWT("service_role");
  const res = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    ...options,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Supabase error (${res.status}): ${await res.text()}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export type ExistingClubOfficer = {
  roleId: string;
  memberId: string;
  name: string;
  email: string | null;
  profileDeleted: boolean;
};

function displayName(profile: any) {
  return `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() || "Another member";
}

/**
 * Finds another active unique officer for the same club.
 * Matches role.club_id, or the member's home club_id when role.club_id is empty.
 *
 * Includes soft-deleted profiles: those orphan role rows still trip the DB unique
 * index, so we detect them and soft-delete the orphan so a real assignment can proceed.
 * Vice President rows are never returned when looking for President (exact role match).
 */
export async function findExistingClubOfficer(
  clubId: string,
  role: string,
  excludeMemberId?: string | null
): Promise<ExistingClubOfficer | null> {
  const canonical = normalizePortalRole(role) || String(role || "").trim();
  if (!clubId || !isUniqueClubOfficerRole(canonical)) return null;

  const rows = await supabaseFetch(
    `/member_roles?role=eq.${encodeURIComponent(canonical)}&deleted_at=is.null` +
      `&select=id,member_id,club_id,member_profiles(id,first_name,last_name,email,club_id,deleted_at)`
  );
  if (!Array.isArray(rows)) return null;

  for (const row of rows) {
    const profile = row.member_profiles;
    if (excludeMemberId && row.member_id === excludeMemberId) continue;

    // Prefer the role's club_id; fall back to home club only when the role row has none.
    const scopedClub = row.club_id || profile?.club_id || null;
    if (scopedClub !== clubId) continue;

    const profileDeleted = !profile || Boolean(profile.deleted_at);

    // Orphan: role still active but member soft-deleted — clear it so unique index frees up.
    if (profileDeleted) {
      const now = new Date().toISOString();
      await supabaseFetch(`/member_roles?id=eq.${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ deleted_at: now }),
      });
      continue;
    }

    return {
      roleId: row.id,
      memberId: row.member_id,
      name: displayName(profile),
      email: profile.email || null,
      profileDeleted: false,
    };
  }
  return null;
}

async function countSecretariesInClub(clubId: string, excludeMemberId?: string | null) {
  const rows = await supabaseFetch(
    `/member_roles?role=eq.Secretary&deleted_at=is.null` +
      `&select=id,member_id,club_id,member_profiles(id,club_id,deleted_at,first_name,last_name,email)`
  );
  if (!Array.isArray(rows)) return { count: 0, holders: [] as ExistingClubOfficer[] };

  const holders: ExistingClubOfficer[] = [];
  for (const row of rows) {
    const profile = row.member_profiles;
    if (!profile || profile.deleted_at) continue;
    if (excludeMemberId && row.member_id === excludeMemberId) continue;
    const scopedClub = row.club_id || profile.club_id;
    if (scopedClub !== clubId) continue;
    holders.push({
      roleId: row.id,
      memberId: row.member_id,
      name: displayName(profile),
      email: profile.email || null,
      profileDeleted: false,
    });
  }
  return { count: holders.length, holders };
}

async function countZrrsInZone(zone: string, excludeMemberId?: string | null) {
  const rows = await supabaseFetch(
    `/member_roles?role=eq.ZRR&deleted_at=is.null&zone=eq.${encodeURIComponent(zone)}` +
      `&select=id,member_id,zone,member_profiles(id,deleted_at,first_name,last_name,email)`
  );
  if (!Array.isArray(rows)) return { count: 0, holders: [] as ExistingClubOfficer[] };

  const holders: ExistingClubOfficer[] = [];
  for (const row of rows) {
    const profile = row.member_profiles;
    if (!profile || profile.deleted_at) continue;
    if (excludeMemberId && row.member_id === excludeMemberId) continue;
    holders.push({
      roleId: row.id,
      memberId: row.member_id,
      name: displayName(profile),
      email: profile.email || null,
      profileDeleted: false,
    });
  }
  return { count: holders.length, holders };
}

/** Throws if assigning this role would break district limits. */
export async function assertRoleAssignmentLimits(options: {
  role: string;
  clubId?: string | null;
  zone?: string | null;
  excludeMemberId?: string | null;
}) {
  const role = normalizePortalRole(options.role) || String(options.role || "").trim();
  const clubId = options.clubId || null;
  const excludeMemberId = options.excludeMemberId || null;

  if (isUniqueClubOfficerRole(role)) {
    if (!clubId) {
      throw new Error(`${role} requires a club affiliation.`);
    }
    const existing = await findExistingClubOfficer(clubId, role, excludeMemberId);
    if (existing) {
      const who = existing.email ? `${existing.name} (${existing.email})` : existing.name;
      throw new Error(
        `This club already has a ${role}: ${who}. ` +
          `Open Users, search that email (they may also show as ZRR / Admin if they hold another role), ` +
          `and clear or change their leftover ${role} for this club first. ` +
          `Each club may only have one ${role}. Vice President is separate and does not count as President.`
      );
    }
    return;
  }

  if (role === "Secretary") {
    if (!clubId) {
      throw new Error("Secretary requires a club affiliation.");
    }
    const { count, holders } = await countSecretariesInClub(clubId, excludeMemberId);
    if (count >= MAX_SECRETARIES_PER_CLUB) {
      const names = holders
        .slice(0, 3)
        .map((h) => (h.email ? `${h.name} (${h.email})` : h.name))
        .join(", ");
      throw new Error(
        `This club already has ${count} Secretaries (${names}). Max ${MAX_SECRETARIES_PER_CLUB} Secretaries per club.`
      );
    }
    return;
  }

  if (isZrrRole(role)) {
    const zone = canonicalizeZone(options.zone);
    if (!zone) {
      throw new Error(
        "ZRR requires a zone (Arnava, Pravaha, Taranga, Varuna, Sagara, or Samudhra)."
      );
    }
    const { count, holders } = await countZrrsInZone(zone, excludeMemberId);
    if (count >= MAX_ZRRS_PER_ZONE) {
      const names = holders
        .map((h) => (h.email ? `${h.name} (${h.email})` : h.name))
        .join(", ");
      throw new Error(
        `${zone} already has ${count} ZRRs (${names}). Max ${MAX_ZRRS_PER_ZONE} ZRRs per zone.`
      );
    }
  }

  // DRS / District Admin / Super Admin / PR Team — no numeric cap.
}

/** @deprecated Use assertRoleAssignmentLimits */
export async function assertUniqueClubOfficerRole(
  clubId: string | null | undefined,
  role: string,
  excludeMemberId?: string | null
) {
  await assertRoleAssignmentLimits({ role, clubId, excludeMemberId });
}
