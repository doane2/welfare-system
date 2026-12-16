-- Run ONCE per Neon branch, in the Neon SQL Editor, as the owner role (neondb_owner).
-- Replace the password first. Never commit the real one.
CREATE ROLE ecosystem_app WITH LOGIN PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT ecosystem_app TO CURRENT_USER;
CREATE SCHEMA ecosystem AUTHORIZATION ecosystem_app;

-- Narrow, read-only door into welfare. A plpgsql function creates no dependency on
-- welfare's tables, so welfare's "prisma db push" is not blocked by it.
CREATE SCHEMA eco_bridge;
CREATE FUNCTION eco_bridge.find_welfare_member(p_phone text, p_member_no text)
RETURNS TABLE (welfare_user_id text, full_name text, member_number text, phone text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  digits text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
BEGIN
  RETURN QUERY
  SELECT u.id::text, u."fullName"::text, u."memberNumber"::text, u.phone::text
  FROM public."User" u
  WHERE u.role::text = 'MEMBER'
    AND u."accountStatus"::text = 'ACTIVE'
    AND (
      (length(digits) = 9 AND right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 9) = digits)
      OR (coalesce(p_member_no, '') <> '' AND upper(u."memberNumber") = upper(p_member_no))
    )
  LIMIT 5;
END $$;

REVOKE ALL ON FUNCTION eco_bridge.find_welfare_member(text, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA eco_bridge TO ecosystem_app;
GRANT EXECUTE ON FUNCTION eco_bridge.find_welfare_member(text, text) TO ecosystem_app;
