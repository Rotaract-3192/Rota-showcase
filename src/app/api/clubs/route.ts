import { NextResponse } from "next/server";
import { generateSupabaseJWT } from "@/lib/jwt";
import { normalizePortalRole } from "@/lib/portal-roles";

export const dynamic = "force-dynamic";

type Leader = {
  club_name?: string;
  name: string;
  designation: string;
  email?: string | null;
  phone?: string | null;
};

function normalizeDesignation(value: string) {
  return normalizePortalRole(value) || value.trim();
}

function isBoardRole(designation: string) {
  return (
    designation === "President" ||
    designation === "Vice President" ||
    designation === "Secretary" ||
    designation === "Joint Secretary"
  );
}

/** Prefer portal officers; fill missing board seats from directory. */
function pickLeaders(portal: Leader[], directory: Leader[]) {
  const normalize = (list: Leader[]) =>
    list
      .map((l) => ({
        ...l,
        designation: normalizeDesignation(l.designation || ""),
        name: String(l.name || "").trim(),
        email: l.email || null,
        phone: l.phone || null,
      }))
      .filter((l) => l.name && isBoardRole(l.designation));

  const fromPortal = normalize(portal);
  const fromDirectory = normalize(directory);

  const president =
    fromPortal.find((l) => l.designation === "President") ||
    fromDirectory.find((l) => l.designation === "President");
  const vicePresident =
    fromPortal.find((l) => l.designation === "Vice President") ||
    fromDirectory.find((l) => l.designation === "Vice President");
  const secretaries = fromPortal.filter((l) => l.designation === "Secretary");
  if (!secretaries.length) {
    const dirSec = fromDirectory.find((l) => l.designation === "Secretary");
    if (dirSec) secretaries.push(dirSec);
  }
  const jointSecretary =
    fromPortal.find((l) => l.designation === "Joint Secretary") ||
    fromDirectory.find((l) => l.designation === "Joint Secretary");

  const ordered: Leader[] = [];
  if (president) ordered.push(president);
  if (vicePresident) ordered.push(vicePresident);
  ordered.push(...secretaries);
  if (jointSecretary) ordered.push(jointSecretary);
  return ordered;
}

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const apiKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  try {
    const bearerToken = await generateSupabaseJWT("service_role");
    const headers = {
      apikey: apiKey,
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
    };

    const res = await fetch(
      `${supabaseUrl}/rest/v1/clubs?select=id,name,logo_url,charter_date,member_count,total_projects,total_points,zone,description,email,club_type,club_email,partner_rotary_club&deleted_at=is.null&order=name`,
      {
        headers: {
          ...headers,
          Range: "0-999",
          Prefer: "count=exact",
        },
      }
    );

    if (!res.ok) {
      const errorText = await res.text();
      console.error("Supabase clubs fetch failed:", res.status, errorText);
      return NextResponse.json({ error: errorText }, { status: res.status });
    }

    const clubsData = await res.json();

    const leadersRes = await fetch(
      `${supabaseUrl}/rest/v1/club_leaders_directory?select=club_name,name,designation,email,phone`,
      { headers }
    );

    let leadersData: any[] = [];
    if (leadersRes.ok) {
      leadersData = await leadersRes.json();
    }

    // Portal officers are source of truth for current board (Users roles).
    const officersRes = await fetch(
      `${supabaseUrl}/rest/v1/member_roles?or=(role.eq.President,role.eq.Vice%20President,role.eq.Secretary,role.eq.Joint%20Secretary,role.ilike.%2ASecretary%2A)&deleted_at=is.null` +
        `&select=role,club_id,member_profiles(first_name,last_name,email,phone,club_id,deleted_at)`,
      { headers }
    );
    const officersByClub = new Map<string, Leader[]>();
    if (officersRes.ok) {
      const officerRows = await officersRes.json();
      if (Array.isArray(officerRows)) {
        for (const row of officerRows) {
          const profile = row.member_profiles;
          if (!profile || profile.deleted_at) continue;
          const clubId = row.club_id || profile.club_id;
          if (!clubId) continue;
          const name = `${profile.first_name || ""} ${profile.last_name || ""}`.trim();
          if (!name) continue;
          const list = officersByClub.get(clubId) || [];
          list.push({
            name,
            designation: row.role,
            email: profile.email || null,
            phone: profile.phone || null,
          });
          officersByClub.set(clubId, list);
        }
      }
    }

    const clubsWithLeaders = clubsData.map((club: any) => {
      const clubName = String(club.name || "").trim().toLowerCase();
      const fromDirectory = (leadersData || [])
        .filter((l: any) => String(l.club_name || "").trim().toLowerCase() === clubName)
        .map((l: any) => ({
          name: l.name,
          designation: l.designation,
          email: l.email || null,
          phone: l.phone || null,
        }));
      const fromPortal = officersByClub.get(club.id) || [];
      const leaders = pickLeaders(fromPortal, fromDirectory);

      return {
        ...club,
        leaders,
      };
    });

    return NextResponse.json(clubsWithLeaders);
  } catch (error: any) {
    console.error("Supabase clubs fetch exception:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
