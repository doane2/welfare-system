# Go-live checklist

## Database
- [ ] On the production Neon branch, run prisma/sql/00_neon_bootstrap.sql once (new password).
- [ ] Create apps/ecosystem-backend/.env.production (never commit it).
- [ ] Run scripts/migrate-production.ps1, then prisma/sql/99_verify.sql.

## Hosting
- [ ] API (Render): NODE_ENV=production, ECO_FRONTEND_URL, new ECO_JWT_SECRET and callback secret.
- [ ] Web (Vercel): NEXT_PUBLIC_API_URL ends in /api.
- [ ] Choose a plan that does not sleep, or M-Pesa callbacks may be missed.

## Backups
- [ ] Add GitHub secrets ECO_BACKUP_DATABASE_URL and ECO_BACKUP_PASSPHRASE.
- [ ] Store the passphrase with two people. Without it a backup cannot be opened.
- [ ] Run the workflow by hand, decrypt the file and run scripts/restore-check.ps1.

## Data protection and handover
- [ ] Confirm the church's ODPC registration, consent wording and retention periods.
- [ ] Sign the data processing agreement and agree an account recovery procedure.

## Training
- [ ] Clerk: members, cells, appointments, meetings, agenda review.
- [ ] Treasurer: statement import and unmatched payments.
- [ ] Cell leaders: attendance, cash entries, reports.
- [ ] Department leaders: drafting and submitting agenda items.

## Done when
- [ ] A real payment is posted to the right cell and the member gets a receipt.
- [ ] An agenda item goes from a department to a recorded Board decision.
