-- Extensions the app depends on.
--   pgcrypto : gen_random_uuid() for every primary key
--   pg_trgm  : fuzzy customer/vehicle name search from Phase 1 onward
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
