-- Database-level rules Prisma cannot express. Applied as migration 0002_guards.
CREATE UNIQUE INDEX "one_primary_admin" ON ecosystem."User" ("isPrimary") WHERE "isPrimary";
CREATE UNIQUE INDEX "one_active_cell_per_member" ON ecosystem."CellMembership" ("memberId") WHERE "leftAt" IS NULL;
CREATE UNIQUE INDEX "one_leader_one_secretary_per_cell" ON ecosystem."RoleAssignment" ("cellId", role)
  WHERE "revokedAt" IS NULL AND role IN ('CELL_LEADER', 'CELL_SECRETARY');
CREATE UNIQUE INDEX "one_primary_alias_per_cell" ON ecosystem."CellAccountAlias" ("cellId") WHERE "isPrimary";

ALTER TABLE ecosystem."RoleAssignment" ADD CONSTRAINT "cell_role_needs_cell"
  CHECK (role NOT IN ('CELL_LEADER', 'CELL_SECRETARY') OR "cellId" IS NOT NULL);
ALTER TABLE ecosystem."CellContribution" ADD CONSTRAINT "contribution_positive" CHECK (amount > 0);
ALTER TABLE ecosystem."CellAccountAlias" ADD CONSTRAINT "alias_format" CHECK (alias ~ '^[A-Z0-9]{2,12}$');

-- Max 3 active holders of each administrative role (the primary admin counts as one).
CREATE FUNCTION ecosystem.enforce_role_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role::text IN ('SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER') AND NEW."revokedAt" IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('eco_role_' || NEW.role::text));
    IF (SELECT count(*) FROM ecosystem."RoleAssignment" r
        WHERE r.role = NEW.role AND r."revokedAt" IS NULL AND r.id <> NEW.id
          AND (r."endsAt" IS NULL OR r."endsAt" > (now() AT TIME ZONE 'utc'))) >= 3 THEN
      RAISE EXCEPTION 'ROLE_LIMIT: % already has 3 active holders', NEW.role;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER role_limit BEFORE INSERT OR UPDATE ON ecosystem."RoleAssignment"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.enforce_role_limit();

-- The seeded primary administrator cannot be removed, demoted or suspended.
CREATE FUNCTION ecosystem.protect_primary_user() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."isPrimary" THEN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'PRIMARY_ADMIN: cannot be deleted'; END IF;
    IF NOT NEW."isPrimary" OR NEW.status::text IN ('SUSPENDED', 'DEACTIVATED') THEN
      RAISE EXCEPTION 'PRIMARY_ADMIN: cannot be demoted or suspended';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_primary BEFORE UPDATE OR DELETE ON ecosystem."User"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.protect_primary_user();

CREATE FUNCTION ecosystem.protect_primary_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role::text = 'SYSTEM_ADMIN'
     AND EXISTS (SELECT 1 FROM ecosystem."User" u WHERE u.id = OLD."userId" AND u."isPrimary") THEN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'PRIMARY_ADMIN: role cannot be removed'; END IF;
    IF NEW."revokedAt" IS NOT NULL OR NEW."endsAt" IS NOT NULL OR NEW.role <> OLD.role OR NEW."userId" <> OLD."userId" THEN
      RAISE EXCEPTION 'PRIMARY_ADMIN: role cannot be changed';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_primary_role BEFORE UPDATE OR DELETE ON ecosystem."RoleAssignment"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.protect_primary_role();

-- Money and audit history is never deleted, and posted amounts never change.
CREATE FUNCTION ecosystem.forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'HISTORY_LOCKED: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END $$;
CREATE TRIGGER audit_locked BEFORE UPDATE OR DELETE ON ecosystem."AuditLog"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
CREATE TRIGGER contribution_no_delete BEFORE DELETE ON ecosystem."CellContribution"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
CREATE TRIGGER contribution_amount_locked BEFORE UPDATE OF amount, "cellId", "transactionId" ON ecosystem."CellContribution"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
CREATE TRIGGER mpesa_no_delete BEFORE DELETE ON ecosystem."MpesaTransaction"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
CREATE TRIGGER report_no_delete BEFORE DELETE ON ecosystem."CellReport"
  FOR EACH ROW EXECUTE FUNCTION ecosystem.forbid_change();
