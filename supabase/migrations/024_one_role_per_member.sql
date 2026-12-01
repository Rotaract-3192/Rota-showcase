-- 024_one_role_per_member.sql
-- Rules:
--   • One club officer / admin role per person (President, VP, Secretary, DRS, etc.)
--   • ZRR may coexist with that club role (zone role is separate)
--   • Soft-delete extras; keep the newest of each kind

-- Extra non-ZRR roles → keep newest
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY member_id
      ORDER BY created_at DESC NULLS LAST, id DESC
    ) AS rn
  FROM member_roles
  WHERE deleted_at IS NULL
    AND lower(btrim(role)) <> 'zrr'
)
UPDATE member_roles
SET deleted_at = NOW()
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

-- Extra ZRR roles on the same person → keep newest
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY member_id
      ORDER BY created_at DESC NULLS LAST, id DESC
    ) AS rn
  FROM member_roles
  WHERE deleted_at IS NULL
    AND lower(btrim(role)) = 'zrr'
)
UPDATE member_roles
SET deleted_at = NOW()
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);
