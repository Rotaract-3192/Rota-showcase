-- 023_drop_one_secretary_unique.sql
-- Production still rejects a 2nd Secretary because migration 021's unique index
-- was never dropped. Safe to re-run. App allows up to 3 Secretaries per club.

DROP INDEX IF EXISTS public.unq_member_roles_one_secretary_per_club;
DROP INDEX IF EXISTS unq_member_roles_one_secretary_per_club;

-- If someone created it as a named table constraint instead of an index:
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'unq_member_roles_one_secretary_per_club'
  ) THEN
    ALTER TABLE public.member_roles
      DROP CONSTRAINT unq_member_roles_one_secretary_per_club;
  END IF;
END $$;
