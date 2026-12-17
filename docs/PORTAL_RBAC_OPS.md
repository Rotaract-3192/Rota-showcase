# Portal RBAC — Operations Guide

**Audience:** District admins, ZRRs, and maintainers  
**Last updated:** 2026-12-04  
**Source of truth for day-to-day role rules** (architecture history lives in [L7_RBAC_Permissions.md](./L7_RBAC_Permissions.md)).

---

## Active roles that grant portal access

Canonical labels (Users Edit, sidebar, badges). Legacy titles map into these.

| Role | Scope | Notes |
|------|--------|--------|
| President | One club | **Required** board seat; **exactly 1** per club |
| Vice President | One club | **Optional**; exactly 1 if assigned. **Not** the same as President |
| Secretary | One club | **1 or more** (soft cap 3) |
| Joint Secretary | One club | **Optional**; exactly 1 if assigned |
| ZRR | One zone | Max 2 per zone; may also hold a club role |
| DRS | District-wide | No club required |
| PR Team | District (publications) | Narrow admin surface |
| District Admin / Super Admin | District-wide | Full Mission Control |

**No role → no portal access.** Signing in with Clerk alone is not enough. The account must have an active `member_roles` row (and usually a linked `member_profiles` row).

---

## Club board (per club)

| Seat | Cap | Required? |
|------|-----|-----------|
| President | 1 | Yes |
| Vice President | 1 | No |
| Secretary | 1+ (soft max 3) | At least one recommended |
| Joint Secretary | 1 | No |

**Vice President is never treated as President.** Separate roles, separate unique indexes.

---

## Hard rules (enforced in app + DB)

1. **No role → no access**  
2. **One club officer role per person** — assigning a new club/district non-ZRR role replaces the previous club role.  
3. **ZRR + club role allowed**  
4. **One President / one VP / one Joint Secretary per club**  
5. **Multiple Secretaries** (soft cap 3; migration **023** for multi-Secretary index)  
6. **Two ZRRs per zone**  
7. **Orphan cleanup** — active President/VP/Joint Secretary rows on soft-deleted members are cleared automatically when assigning that seat, so the unique index can free up.

---

## “This club already has a President” troubleshooting

1. VP showing in Users is **not** the blocker.  
2. Search the whole Users list (not only the home-club filter) — someone may hold **President for this club** while their badge mainly shows ZRR/Admin, or their home club differs. Role badges list every active role.  
3. Soft-deleted members can leave an orphan President row; the next save attempt auto-clears those orphans. Retry once after deploy.  
4. If it still fails, search by email of the person named in the new error message and clear their President role.

---

## Where to edit what

| What | Where |
|------|--------|
| Assign / change role, club, ZRR zone | Admin → **Users** |
| Club board display | Admin → **Clubs** (from Users roles; refetches on open) |
| Change a club’s **zone** | Admin → **Clubs** → club detail → Zone (District Admin / DRS) |
| Approve project reports | Admin → **Activities Review** (all statuses in the zone, not only showcase) |
| Browse zone submissions | Admin → **Project Moderation** (pending + showcased). Public Impact Projects stays showcase-only. |

---

## Migrations

| Migration | Purpose |
|-----------|---------|
| 021 | Unique President (and old single Secretary) |
| 022 | Unique VP; drop single-Secretary index; ZRR trim |
| 023 | Multi-Secretary (if still needed in env) |
| 025 | Unique Joint Secretary per club |

---

## Related code

- Limits: `src/lib/club-officer-roles.ts`  
- Role labels: `src/lib/portal-roles.ts`  
- Actor / scoping: `src/lib/portal-auth.ts`  
- Invite: `src/lib/invite-user.ts`
