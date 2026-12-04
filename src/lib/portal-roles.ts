/**
 * Canonical portal roles used for RBAC, Users Edit dropdown, and UI labels.
 * Legacy / free-text titles map here so the portal stays consistent.
 */

export const CANONICAL_PORTAL_ROLES = [
  "President",
  "Vice President",
  "Secretary",
  "Joint Secretary",
  "ZRR",
  "PR Team",
  "DRS",
  "District Admin",
  "Super Admin",
] as const;

export type CanonicalPortalRole = (typeof CANONICAL_PORTAL_ROLES)[number];

const CANONICAL_SET = new Set<string>(CANONICAL_PORTAL_ROLES);

/**
 * Maps free-text / legacy role strings to a canonical portal role.
 * Returns null for empty, "No role", "Member", or unrecognized titles.
 */
export function normalizePortalRole(role: unknown): CanonicalPortalRole | null {
  const raw = String(role || "").trim();
  if (!raw) return null;
  if (CANONICAL_SET.has(raw)) return raw as CanonicalPortalRole;

  const key = raw.toLowerCase();
  if (key === "no role" || key === "member" || key === "general member") return null;

  if (key.includes("super admin")) return "Super Admin";
  if (key.includes("district admin") || key === "admin" || key === "administrator") {
    return "District Admin";
  }
  if (key === "drs" || key.includes("district rotaract")) return "DRS";
  if (
    key === "pr team" ||
    key === "pr director" ||
    key.includes("district pr") ||
    key.includes("public relations")
  ) {
    return "PR Team";
  }
  if (key === "zrr" || key.includes("zonal rotaract")) return "ZRR";
  if (key.includes("vice") && key.includes("president")) return "Vice President";
  if (key === "president" || key.startsWith("president")) return "President";
  // Joint Secretary before generic Secretary (also: "Jt. Secretary", "JS")
  if (
    key.includes("joint secretary") ||
    key.includes("jt. secretary") ||
    key.includes("jt secretary") ||
    key === "js" ||
    key === "joint sec" ||
    key === "jt sec"
  ) {
    return "Joint Secretary";
  }
  // Secretary - Administration, Club Secretary, etc.
  if (key.includes("secretary")) return "Secretary";

  return null;
}

/** Prefer district-wide / ZRR labels, then club officer roles. */
export function pickPrimaryRole(roles: string[] | null | undefined): string {
  const normalized = (roles || [])
    .map((r) => normalizePortalRole(r))
    .filter(Boolean) as CanonicalPortalRole[];

  if (normalized.includes("Super Admin")) return "Super Admin";
  if (normalized.includes("District Admin")) return "District Admin";
  if (normalized.includes("DRS")) return "DRS";
  if (normalized.includes("PR Team")) return "PR Team";
  if (normalized.includes("ZRR")) return "ZRR";
  if (normalized.includes("President")) return "President";
  if (normalized.includes("Vice President")) return "Vice President";
  if (normalized.includes("Joint Secretary")) return "Joint Secretary";
  if (normalized.includes("Secretary")) return "Secretary";
  return "General Member";
}

/** Club board roles that require a club affiliation. */
export function roleRequiresClub(role: string | null | undefined): boolean {
  const r = normalizePortalRole(role);
  return (
    r === "President" ||
    r === "Vice President" ||
    r === "Secretary" ||
    r === "Joint Secretary"
  );
}
