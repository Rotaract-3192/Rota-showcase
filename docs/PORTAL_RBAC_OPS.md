# Portal RBAC — Operations Guide

**Audience:** District admins, ZRRs, and maintainers  
**Last updated:** 2026-12-01  
**Source of truth for day-to-day role rules** (architecture history lives in [L7_RBAC_Permissions.md](./L7_RBAC_Permissions.md)).

---

## Active roles that grant portal access

Canonical labels (Users Edit, sidebar, badges) — legacy titles like “Joint Secretary” map to these:

| Role | Scope | Notes |
|------|--------|--------|
| President | One club | Unique per club |
| Vice President | One club | Unique per club |
| Secretary | One club | Multiple allowed (soft cap 3); includes Joint / Admin Secretary titles |
| ZRR | One zone | Max 2 per zone; may also hold a club role |
| DRS | District-wide | No club required |
| PR Team | District (publications) | Narrow admin surface |
| District Admin / Super Admin | District-wide | Full Mission Control |

**No role → no portal access.** Signing in with Clerk alone is not enough. The account must have an active `member_roles` row (and usually a linked `member_profiles` row). Users without a role see a block / unauthorized message and should ask an admin to assign one — not submit a duplicate access request for the same email.

---

## Hard rules (enforced in app + DB)

1. **No role → no access**  
   Portal and admin APIs require at least one portal-access role.

2. **One club officer role per person**  
   President / VP / Secretary / DRS / Admin-style club or district roles: assigning a new club role replaces the previous *club* role for that person.

3. **ZRR + club role allowed**  
   A person may be ZRR *and* hold one club officer role at the same time. ZRR is zone-scoped; club role is club-scoped.

4. **One President per club**  
   Second President assignment is rejected until the existing President role is cleared.

5. **One Vice President per club**  
   Same uniqueness as President.

6. **Multiple Secretaries per club**  
   Soft cap: **3** Secretaries per club (migration **023** removes the old one-Secretary unique index). If you still see a Secretary unique-index error, run `023` in Supabase SQL Editor.

7. **Two ZRRs per zone**  
   Zones: Arnava, Pravaha, Taranga, Varuna, Sagara, Samudhra. A third ZRR in the same zone is rejected.

---

## Where to edit what

| What | Where |
|------|--------|
| Assign / change role, club, ZRR zone | Admin → **Users** |
| Club board (Pres / VP / Secretaries) display | Admin → **Clubs** (read from Users roles; refresh on page open) |
| Change a club’s **zone** | Admin → **Clubs** → club detail → Zone (District Admin / DRS) |
| Approve project reports | Admin → **Activities Review** |
| Browse zone/district submissions (read-focused) | Admin → **Project Moderation** |

Club officers (Pres / VP / Secretaries) are **not** edited as free-text on Clubs. Edit the person in **Users**; Clubs reflects portal roles after refetch.

---

## Invite & login tips

- Invite from **Users → Invite User** (or club create with President/Secretary emails).  
- Prefer **Resend invite / Relink login** over a new access request when Clerk and `member_profiles` are out of sync.  
- ZRR invites **require a zone**.  
- Test accounts must have both Clerk credentials **and** a district profile + role.

---

## Quick checks when something looks wrong

| Symptom | Likely cause |
|---------|----------------|
| “No portal role” / unauthorized after Clerk login | Profile missing or role soft-deleted |
| President conflict on save | Leftover President role on another (or same) member |
| Clubs board stale after Users edit | Hard refresh Clubs (page remounts `/api/clubs`) |
| Report form says “not assigned to a club” but dashboard shows club | `/api/profile/me` vs portal actor mismatch — check profile link |
| Cannot invite ZRR | Zone already has 2 ZRRs |

---

## Related code

- Limits: `src/lib/club-officer-roles.ts`  
- Actor / scoping: `src/lib/portal-auth.ts`  
- Invite: `src/lib/invite-user.ts`  
- Access gate: `hasPortalAccessRole` in `src/lib/member-sync.ts`
