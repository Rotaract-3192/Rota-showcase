import { NextResponse } from "next/server";
import { generateSupabaseJWT } from "@/lib/jwt";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

async function supabaseFetch(path: string, options: RequestInit = {}) {
  const bearerToken = await generateSupabaseJWT("service_role");
  const res = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    ...options,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${bearerToken}`,
      "Content-Type": "application/json",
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

/**
 * Public district-wide KPIs for the marketing homepage (no auth).
 * Counts published activities only.
 */
export async function GET() {
  try {
    const clubs =
      (await supabaseFetch("/clubs?select=id&deleted_at=is.null", {
        headers: { Range: "0-4999" },
      })) || [];

    const activities =
      (await supabaseFetch(
        "/activities?select=id,volunteers,volunteer_hours,beneficiaries,activity_expenses,cash_contribution,in_kind_contribution&deleted_at=is.null&status=eq.PUBLISHED",
        { headers: { Range: "0-4999" } }
      )) || [];

    let totalVolunteers = 0;
    let volunteerHours = 0;
    let totalBeneficiaries = 0;
    let contributions = 0;

    for (const act of activities as any[]) {
      totalVolunteers += Number(act.volunteers) || 0;
      volunteerHours += Number(act.volunteer_hours) || 0;
      totalBeneficiaries += Number(act.beneficiaries) || 0;
      const cash = Number(act.cash_contribution) || 0;
      const inKind = Number(act.in_kind_contribution) || 0;
      const expenses = Number(act.activity_expenses) || 0;
      contributions += cash + inKind > 0 ? cash + inKind : expenses;
    }

    return NextResponse.json({
      stats: {
        totalProjects: Array.isArray(activities) ? activities.length : 0,
        totalVolunteers,
        totalBeneficiaries,
        volunteerHours,
        contributions,
        activeClubs: Array.isArray(clubs) ? clubs.length : 0,
      },
    });
  } catch (err: any) {
    console.error("GET /api/public/district-stats error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load district stats" },
      { status: 500 }
    );
  }
}
