# Tally backend (Crater LED Display Mission)

Isolated from welfare:
- DB: same Neon database, Postgres schema `tally`, tables prefixed `tally_`
- Prisma client generated to `src/generated/prisma` (never touches welfare's client)
- Env vars prefixed `TALLY_`, own JWT secret, own admin table
- Routes mounted under `/api/tally/*`
- Never import code from apps/backend