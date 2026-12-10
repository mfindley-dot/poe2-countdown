-- Normalized Self-Hosted PostgreSQL Schema for GLG Guild Hall
-- Compatible with standalone Express REST adapter (server_migration/server.js)

CREATE TABLE IF NOT EXISTS guild_kv (
  name TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guild_members (
  handle TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  passcode_hash TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT 'Ezomyte',
  favorite_class TEXT NOT NULL DEFAULT 'Shadow',
  equipped_weapon_id TEXT,
  pob_summary JSONB,
  achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
  lifetime_stash JSONB NOT NULL DEFAULT '{}'::jsonb,
  vault_contributions INTEGER NOT NULL DEFAULT 0,
  dopamine_clicks INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS arcade_runs (
  id BIGSERIAL PRIMARY KEY,
  run_key TEXT UNIQUE NOT NULL,
  handle TEXT NOT NULL,
  display_name TEXT NOT NULL,
  char_class TEXT NOT NULL,
  ascendancy TEXT,
  weapon_name TEXT,
  waystone_tier INTEGER NOT NULL DEFAULT 1,
  wave INTEGER NOT NULL DEFAULT 1,
  kills INTEGER NOT NULL DEFAULT 0,
  bosses_slain INTEGER NOT NULL DEFAULT 0,
  score_tenths INTEGER NOT NULL DEFAULT 0,
  is_deduction BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_arcade_runs_handle ON arcade_runs (handle);
CREATE INDEX IF NOT EXISTS idx_arcade_runs_score ON arcade_runs (score_tenths DESC);

CREATE TABLE IF NOT EXISTS vault_items (
  item_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'guild',
  owner_handle TEXT,
  tab_index INTEGER NOT NULL DEFAULT 0,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vault_items_scope ON vault_items (scope, owner_handle, tab_index);
