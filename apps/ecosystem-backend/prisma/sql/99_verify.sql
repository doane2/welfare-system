-- Run in the Neon SQL Editor after migrating and seeding.
SELECT r.rolname FROM pg_auth_members m
  JOIN pg_roles r ON r.oid = m.roleid JOIN pg_roles u ON u.oid = m.member
  WHERE u.rolname = 'ecosystem_app';                                        -- expect: no rows
SELECT table_schema, table_name, privilege_type FROM information_schema.role_table_grants
  WHERE grantee IN ('ecosystem_app', 'PUBLIC') AND table_schema IN ('public', 'tally'); -- expect: no rows
SELECT count(*) FROM information_schema.tables WHERE table_schema = 'ecosystem';
SELECT c.name, a.alias FROM ecosystem."PrayerCell" c
  JOIN ecosystem."CellAccountAlias" a ON a."cellId" = c.id ORDER BY c.name;  -- expect: 6 rows
