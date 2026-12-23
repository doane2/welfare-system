-- Once the books are closed, past totals stay as they are.
CREATE OR REPLACE FUNCTION ecosystem.guard_closed_money() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  closed date;
  was boolean := false;
BEGIN
  SELECT NULLIF(value, '')::date INTO closed FROM ecosystem."Setting" WHERE key = 'BOOKS_CLOSED_TO';
  IF closed IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN was := OLD.status::text = 'POSTED'; END IF;

  IF was AND (OLD."paidAt" + interval '3 hours')::date <= closed THEN
    -- A real payment replacing a hand-typed entry is allowed, so no money is ever refused.
    IF NEW.status::text = 'VOIDED' AND NEW."voidReason" LIKE 'Replaced by the payment record%' THEN RETURN NEW; END IF;
    -- Linking the payment record to a counted entry keeps its date and place.
    IF OLD."transactionId" IS NULL AND NEW."transactionId" IS NOT NULL THEN
      NEW."paidAt" := OLD."paidAt";
      IF TG_TABLE_NAME = 'ChurchGift' THEN NEW.fund := OLD.fund;
      ELSE NEW."cellId" := OLD."cellId"; NEW."harambeeId" := OLD."harambeeId";
      END IF;
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW."paidAt" IS DISTINCT FROM OLD."paidAt"
      OR (to_jsonb(NEW) -> 'fund') IS DISTINCT FROM (to_jsonb(OLD) -> 'fund')
      OR (to_jsonb(NEW) -> 'cellId') IS DISTINCT FROM (to_jsonb(OLD) -> 'cellId')
      OR (to_jsonb(NEW) -> 'harambeeId') IS DISTINCT FROM (to_jsonb(OLD) -> 'harambeeId')
    THEN RAISE EXCEPTION 'BOOKS_CLOSED: closed up to %', closed; END IF;
  ELSIF NEW.status::text = 'POSTED' AND (NEW."paidAt" + interval '3 hours')::date <= closed THEN
    -- Late real payments count on the first open day. The payment record keeps the true time.
    IF NOT was AND NEW."transactionId" IS NOT NULL THEN
      NEW."paidAt" := (closed + 1)::timestamp - interval '3 hours';
    ELSE RAISE EXCEPTION 'BOOKS_CLOSED: closed up to %', closed;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION ecosystem.guard_closed_income() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE closed date;
BEGIN
  SELECT NULLIF(value, '')::date INTO closed FROM ecosystem."Setting" WHERE key = 'BOOKS_CLOSED_TO';
  IF closed IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."receivedOn" <= closed THEN RAISE EXCEPTION 'BOOKS_CLOSED: closed up to %', closed; END IF;
  ELSIF LEAST(OLD."receivedOn", NEW."receivedOn") <= closed
    AND (NEW.amount, NEW."receivedOn", NEW."voidedAt") IS DISTINCT FROM (OLD.amount, OLD."receivedOn", OLD."voidedAt")
  THEN RAISE EXCEPTION 'BOOKS_CLOSED: closed up to %', closed;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS closed_books ON ecosystem."CellContribution";
CREATE TRIGGER closed_books BEFORE INSERT OR UPDATE ON ecosystem."CellContribution" FOR EACH ROW EXECUTE FUNCTION ecosystem.guard_closed_money();
DROP TRIGGER IF EXISTS closed_books ON ecosystem."ChurchGift";
CREATE TRIGGER closed_books BEFORE INSERT OR UPDATE ON ecosystem."ChurchGift" FOR EACH ROW EXECUTE FUNCTION ecosystem.guard_closed_money();
DROP TRIGGER IF EXISTS closed_books ON ecosystem."Income";
CREATE TRIGGER closed_books BEFORE INSERT OR UPDATE ON ecosystem."Income" FOR EACH ROW EXECUTE FUNCTION ecosystem.guard_closed_income();