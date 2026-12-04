# L7 Architecture — RBAC & Permissions
### Rotaract District 3192 Web Portal

**Version:** 2.0  
**Last Updated:** 2026-12-04  
**Purpose:** Architecture-level RBAC model as implemented in the Next.js + Clerk + Supabase portal.  
**Ops day-to-day rules:** See [PORTAL_RBAC_OPS.md](./PORTAL_RBAC_OPS.md) (preferred for admins).  
**Audience:** Security / backend / product.

---

## Table of Contents
1. [Current role model](#current-role-model)
2. [Assignment rules](#assignment-rules)
3. [Boundary & scoping](#boundary--scoping)
4. [Permission summary](#permission-summary)
5. [Auth stack (Clerk)](#auth-stack-clerk)
6. [Data model notes](#data-model-notes)
7. [Security practices](#security-practices)

---

## Current role model

The older “11 roles / Board of Directors / inheritance ladder” design is **retired**. Live roles:

| Role | Boundary |
|------|----------|
| Public / Visitor | Public showcase only |
| President | Club (exactly 1; required board seat) |
| Vice President | Club (exactly 1 if set; optional; **not** President) |
| Secretary | Club (1+; soft cap 3) |
| Joint Secretary | Club (exactly 1 if set; optional) |
| ZRR | Zone (max 2) |
| PR Team | District publications |
| DRS | District-wide admin |
| District Admin | District-wide admin |
| Super Admin | District-wide + elevated |

**No role = no portal.** Clerk authentication without an active `member_roles` row does not grant Command Center or club portal access.

```mermaid
graph TD
  Public[Public Showcase] --> Auth[Clerk Sign-in]
  Auth --> Gate{Active portal role?}
  Gate -->|No| Blocked[Access blocked]
  Gate -->|Yes| Actor[PortalActor]
  Actor --> Club[Club portal]
  Actor --> Zone[ZRR Mission Control zone-scoped]
  Actor --> Dist[DRS / District Admin full MC]
  Actor --> PR[PR Team limited admin]
```

---

## Assignment rules

Enforced in `assertRoleAssignmentLimits` / invite + Users PATCH:

| Rule | Detail |
|------|--------|
| One club role / person | New club/district non-ZRR role replaces prior club roles |
| ZRR + club | Allowed; ZRR cleared only when assigning another ZRR |
| 1 President / club | Unique (VP is a separate role and does not fill this seat) |
| 1 VP / club | Unique; optional |
| Multi-Secretary | Soft cap 3; DB migration **023** |
| 1 Joint Secretary / club | Unique; optional (migration **025**) |
| 2 ZRRs / zone | Hard cap |
| Orphan officer roles | Soft-deleted members’ unique club roles are cleared on next assignment attempt |

Canonical zone names: Arnava, Pravaha, Taranga, Varuna, Sagara, Samudhra (`src/lib/zones.ts`).

---

## Boundary & scoping

`PortalActor` (`src/lib/portal-auth.ts`):

| Actor | Sees |
|-------|------|
| Club officer | Own `club_id` records |
| ZRR | Clubs / activities in assigned `zone` |
| District-wide (DRS, District Admin, Super Admin) | All zones |
| PR Team | Publications-focused admin; not full district ops |

Row checks use `assertCanAccessClubRecord` / `scopedClubIds` / `resolveAdminZoneFilter`.

---

## Permission summary

*Legend:* ✓ allowed · [Club] / [Zone] scoped · — denied

| Capability | Club Pres/VP/Sec | ZRR | PR Team | DRS / Dist Admin |
|------------|------------------|-----|---------|------------------|
| Portal dashboard / report activities | [Club] | [Zone] view | Limited | ✓ |
| Club members roster | [Club] | — | — | ✓ |
| Activities Review (approve) | — | [Zone] | — | ✓ |
| Project Moderation (list) | — | [Zone] | — | ✓ |
| Users invite / role edit | — | Avoid* | — | ✓ |
| Soft-delete users | — | Avoid* | — | ✓ |
| Add club / change club zone | — | — | — | ✓ |
| Announcements / settings | — | Partial | Partial | ✓ |

\*Today `requireAdminActor` treats ZRR as an admin actor for many `/api/admin/*` routes. **Tightening ZRR write access (e.g. user delete) is a known follow-up** — do not rely on UI alone.

**Approvals** belong in **Activities Review**. **Project Moderation** is the zone/district submission browser (pending + published), not a second Feature/Hide workflow.

---

## Auth stack (Clerk)

1. User signs in with Clerk (email/password, OTP / client trust as configured).  
2. App resolves `member_profiles` by `auth_id` / email (`linkAndLoadMemberProfile`).  
3. Active `member_roles` build `PortalActor`.  
4. API routes call `requirePortalActor` / `requireAdminActor` — **not** Clerk publicMetadata alone.

JWT custom claims for role are optional future optimization; runtime still loads roles from Supabase for correctness.

---

## Data model notes

- `member_profiles` — person; `club_id` home club; `auth_id` → Clerk  
- `member_roles` — soft-delete via `deleted_at`; role + optional `club_id` / `zone`  
- Club board officers for UI come from portal roles (Pres / VP / Secretaries), not free-text club fields  

---

## Security practices

1. Least privilege: prefer club roles; ZRR only with a zone.  
2. Deny by default when actor or scope is missing.  
3. Prefer Relink / Resend invite over duplicate access requests for the same email.  
4. Audit sensitive admin mutations where logging exists.  
5. Keep ops docs (`PORTAL_RBAC_OPS.md`) aligned when changing caps or roles.

---

*For API shapes, see L8. For schema, see L6 / supabase docs.*
