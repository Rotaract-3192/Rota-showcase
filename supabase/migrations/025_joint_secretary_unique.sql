-- 025_joint_secretary_unique.sql
-- Club board: 1 Joint Secretary per club (optional).
-- Soft-delete duplicate Joint Secretary rows (keep newest), then unique index.

WITH ranked AS (
  SELECT
    mr.id,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(mr.club_id, mp.club_id)
      ORDER BY mr.created_at DESC NULLS LAST, mr.id DESC
    ) AS rn
  FROM member_roles mr
  LEFT JOIN member_profiles mp ON mp.id = mr.member_id
  WHERE mr.deleted_at IS NULL
    AND mr.role = 'Joint Secretary'
    AND COALESCE(mr.club_id, mp.club_id) IS NOT NULL
)
UPDATE member_roles
SET deleted_at = NOW()
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS unq_member_roles_one_joint_secretary_per_club
  ON member_roles (club_id)
  WHERE deleted_at IS NULL
    AND role = 'Joint Secretary'
    AND club_id IS NOT NULL;
