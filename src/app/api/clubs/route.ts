import { NextResponse } from "next/server";
import { generateSupabaseJWT } from "@/lib/jwt";

export const dynamic = "force-dynamic";

type Leader = { club_name?: string; name: string; designation: string };

function normalizeDesignation(value: string) {
  const raw = value.trim().toLowerCase();
  if (raw === "president" || raw.startsWith("president")) return "President";
  if (raw === "secretary" || raw.includes("secretary")) return "Secretary";
  if (raw.includes("vice") && raw.includes("president")) return "Vice President";
  return value.trim();
}

function pickLeaders(...sources: Leader[][]) {
  const normalized = sources.flat().map((l) => ({
    ...l,
    designation: normalizeDesignation(l.designation || ""),
    name: String(l.name || "").trim(),
  }));
  const president = normalized.find((l) => l.designation === "President" && l.name);
  const secretary = normalized.find((l) => l.designation === "Secretary" && l.name);
  const ordered: Leader[] = [];
  if (president) ordered.push({ name: president.name, designation: "President" });
  if (secretary) ordered.push({ name: secretary.name, designation: "Secretary" });
  if (!ordered.length) {
    return normalized.filter((l) => l.name).slice(0, 2);
  }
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
      `${supabaseUrl}/rest/v1/club_leaders_directory?select=club_name,name,designation`,
      { headers }
    );

    let leadersData: any[] = [];
    if (leadersRes.ok) {
      leadersData = await leadersRes.json();
    }

    // Fallback: portal officers (President / Secretary) when directory row is missing.
    const officersRes = await fetch(
      `${supabaseUrl}/rest/v1/member_roles?or=(role.eq.President,role.ilike.%2ASecretary%2A)&deleted_at=is.null` +
        `&select=role,club_id,member_profiles(first_name,last_name,club_id,deleted_at)`,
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
          list.push({ name, designation: row.role });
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
        }));
      const fromPortal = officersByClub.get(club.id) || [];
      // Prefer portal officers (current year), fill gaps from directory.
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
