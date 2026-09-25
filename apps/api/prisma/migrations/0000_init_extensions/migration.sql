-- Extensions the whole schema depends on.
CREATE EXTENSION IF NOT EXISTS postgis;   -- geography columns, ST_DWithin, GiST indexes
CREATE EXTENSION IF NOT EXISTS vector;    -- pgvector, reserved for image matching v2
CREATE EXTENSION IF NOT EXISTS citext;    -- case-insensitive emails
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()
