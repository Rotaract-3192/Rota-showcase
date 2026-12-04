import { NextRequest, NextResponse } from 'next/server';
import { generateSupabaseJWT } from '@/lib/jwt';
import { canonicalizeZone, isZrrRole } from '@/lib/zones';
import { jsonAuthzError, requireAdminActor } from '@/lib/portal-auth';
import { assertRoleAssignmentLimits } from '@/lib/club-officer-roles';
import { normalizePortalRole, roleRequiresClub } from '@/lib/portal-roles';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

function normalizeAssignedRole(role: unknown): string | null {
  return normalizePortalRole(role);
}

function nullIfEmptyUuid(value: unknown): string | null {
  const trimmed = String(value || '').trim();
  return trimmed ? trimmed : null;
}

function humanizeUsersApiError(status: number, errorText: string): string {
  try {
    const parsed = JSON.parse(errorText);
    const code = String(parsed?.code || '');
    const message = String(parsed?.message || '');
    if (code === '23505' && message.includes('unq_member_roles_one_president_per_club')) {
      return (
        'This club already has a President (Vice President does not count as President). ' +
        'Search Users for anyone with a leftover President role on this club — they may mainly show as ZRR/Admin if they hold two roles — then clear that President role and retry.'
      );
    }
    if (code === '23505' && message.includes('unq_member_roles_one_vp_per_club')) {
      return 'This club already has a Vice President. Clear that role first, then retry.';
    }
    if (code === '23505' && message.includes('unq_member_roles_one_joint_secretary_per_club')) {
      return 'This club already has a Joint Secretary. Clear that role first, then retry.';
    }
    if (code === '23505' && message.includes('unq_member_roles_one_secretary_per_club')) {
      return 'Secretary unique index is still active in the database. Run migration 023 in Supabase SQL Editor, then retry.';
    }
    if (parsed?.message) return parsed.message;
  } catch {
    // fall through
  }
  return `Supabase error (${status}): ${errorText}`;
}

async function supabaseFetch(path: string, options: RequestInit = {}) {
  const bearerToken = await generateSupabaseJWT('service_role');
  const headers = {
    'apikey': apiKey,
    'Authorization': `Bearer ${bearerToken}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
    ...options.headers,
  };

  const res = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(humanizeUsersApiError(res.status, errorText));
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function GET() {
  try {
    await requireAdminActor();
    const data = await supabaseFetch(
      '/member_profiles?deleted_at=is.null&select=id,first_name,last_name,email,phone,created_at,club_id,auth_id,clubs(name,zone),member_roles(role,zone,club_id)&member_roles.deleted_at=is.null'
    );
    return NextResponse.json(data);
  } catch (err: any) {
    const authz = jsonAuthzError(err);
    if (authz) return NextResponse.json(authz.body, { status: authz.status });
    console.error('GET /api/admin/users error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await requireAdminActor();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 });

    const now = new Date().toISOString();
    await supabaseFetch(`/member_roles?member_id=eq.${id}&deleted_at=is.null`, {
      method: 'PATCH',
      body: JSON.stringify({ deleted_at: now }),
    });
    await supabaseFetch(`/member_profiles?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ deleted_at: now }),
    });

    return NextResponse.json({ success: true, softDeleted: true });
  } catch (err: any) {
    const authz = jsonAuthzError(err);
    if (authz) return NextResponse.json(authz.body, { status: authz.status });
    console.error('DELETE /api/admin/users error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await requireAdminActor();
    const body = await req.json();
    const { id, first_name, last_name, phone, club_id, role, zone } = body;

    if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 });

    const assignedRole = normalizeAssignedRole(role);
    if (role && !assignedRole) {
      return NextResponse.json({
        error: 'Pick a valid portal role (President, Secretary, etc.). "No role" cannot be saved.',
      }, { status: 400 });
    }

    // Empty string is not a valid uuid — DRS / District Admin often have no club.
    const normalizedClubId = nullIfEmptyUuid(club_id);

    const assignedZone = assignedRole && isZrrRole(assignedRole) ? canonicalizeZone(zone) : null;
    if (assignedRole && isZrrRole(assignedRole) && !assignedZone) {
      return NextResponse.json({
        error: 'ZRR accounts need an assigned zone (the zone they oversee), not their home club zone.',
      }, { status: 400 });
    }

    await supabaseFetch(`/member_profiles?id=eq.${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        first_name,
        last_name,
        phone: phone || null,
        club_id: normalizedClubId,
      }),
    });

    let assigned: { role: string; club_id: string | null; zone: string | null } | null = null;

    if (assignedRole) {
      if (roleRequiresClub(assignedRole) && !normalizedClubId) {
        return NextResponse.json({
          error: `${assignedRole} requires a club affiliation.`,
        }, { status: 400 });
      }

      try {
        await assertRoleAssignmentLimits({
          role: assignedRole,
          clubId: normalizedClubId,
          zone: assignedZone,
          excludeMemberId: id,
        });
      } catch (uniqueErr: any) {
        return NextResponse.json({ error: uniqueErr.message }, { status: 409 });
      }

      const now = new Date().toISOString();
      const assigningZrr = isZrrRole(assignedRole);
      const roleClubId = assigningZrr ? null : normalizedClubId;

      // One club role per person; ZRR may coexist with a club officer role.
      const activeRolesRaw = await supabaseFetch(
        `/member_roles?member_id=eq.${id}&deleted_at=is.null&select=id,role,club_id,zone`
      );
      const activeRoles = Array.isArray(activeRolesRaw) ? activeRolesRaw : [];
      const toClear = activeRoles.filter((row: { role?: string }) => {
        const isZrr = isZrrRole(String(row.role || ''));
        return assigningZrr ? isZrr : !isZrr;
      });
      for (const row of toClear) {
        await supabaseFetch(`/member_roles?id=eq.${row.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ deleted_at: now }),
        });
      }

      const sameRoleRowsRaw = await supabaseFetch(
        `/member_roles?member_id=eq.${id}&role=eq.${encodeURIComponent(assignedRole)}&select=id,club_id&order=deleted_at.asc.nullsfirst,created_at.desc`
      );
      const sameRoleRows = Array.isArray(sameRoleRowsRaw) ? sameRoleRowsRaw : [];

      let row: any = null;
      if (sameRoleRows.length > 0) {
        const patched = await supabaseFetch(`/member_roles?id=eq.${sameRoleRows[0].id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            deleted_at: null,
            club_id: roleClubId,
            zone: assignedZone,
          }),
        });
        row = Array.isArray(patched) ? patched[0] : patched;
      } else {
        const created = await supabaseFetch('/member_roles', {
          method: 'POST',
          body: JSON.stringify({
            member_id: id,
            role: assignedRole,
            club_id: roleClubId,
            zone: assignedZone,
          }),
        });
        row = Array.isArray(created) ? created[0] : created;
      }

      if (!row?.id || row.role !== assignedRole) {
        return NextResponse.json({
          error: `Role save did not persist (${assignedRole}). Refresh and try again.`,
        }, { status: 500 });
      }

      assigned = {
        role: row.role,
        club_id: row.club_id || roleClubId,
        zone: row.zone || assignedZone,
      };
    }

    return NextResponse.json({ success: true, role: assigned });
  } catch (err: any) {
    const authz = jsonAuthzError(err);
    if (authz) return NextResponse.json(authz.body, { status: authz.status });
    console.error('PATCH /api/admin/users error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
