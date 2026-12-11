-- AI Visibility Tracker schema. Applied on startup; every statement is idempotent.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS industry_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  data TEXT NOT NULL              -- JSON: services, buyers, markets, competitors, prompt seeds
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  template_id TEXT REFERENCES industry_templates(id),
  aliases TEXT NOT NULL DEFAULT '[]',
  domains TEXT NOT NULL DEFAULT '[]',
  buyers TEXT NOT NULL DEFAULT '[]',
  markets TEXT NOT NULL DEFAULT '[]',
  services TEXT NOT NULL DEFAULT '[]',      -- [{name, priority: primary|secondary}]
  competitors TEXT NOT NULL DEFAULT '[]',   -- [{name, aliases[], domains[]}]
  brand_facts TEXT NOT NULL DEFAULT '[]',
  execution_owner_type TEXT NOT NULL CHECK (execution_owner_type IN ('agency','in_house')),
  execution_owner_name TEXT NOT NULL,
  strategist_name TEXT NOT NULL,
  account_manager_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prompts (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('suggested','approved','archived')),
  service TEXT,
  intent TEXT,
  source_note TEXT,
  fixture_key TEXT,                -- sample mode: which seeded answer this prompt plays back
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prompt_versions (
  id TEXT PRIMARY KEY,
  prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (prompt_id, version)
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('baseline','followup')),
  mode TEXT NOT NULL CHECK (mode IN ('sample','live')),
  collection_method TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','completed','partial','failed')),
  brief_id TEXT REFERENCES briefs(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS checks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
  status TEXT NOT NULL CHECK (status IN ('pending','success','failed')),
  answer TEXT,
  error TEXT,
  attempt INTEGER NOT NULL DEFAULT 1,
  attempt_log TEXT NOT NULL DEFAULT '[]',   -- [{attempt, at, status, error?}]
  model TEXT,
  cost_usd REAL,                            -- OpenRouter charge, summed over attempts (live only)
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS citations (
  id TEXT PRIMARY KEY,
  check_id TEXT NOT NULL REFERENCES checks(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT,
  domain TEXT NOT NULL,
  is_owned INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mentions (
  id TEXT PRIMARY KEY,
  check_id TEXT NOT NULL REFERENCES checks(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  is_client INTEGER NOT NULL,
  auto_present INTEGER NOT NULL,
  matched_term TEXT,
  ambiguous INTEGER NOT NULL DEFAULT 0,
  manual_present INTEGER,                   -- strategist correction; NULL = use auto_present
  manual_note TEXT,
  UNIQUE (check_id, brand)
);

CREATE TABLE IF NOT EXISTS gaps (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
  competitor TEXT NOT NULL,
  is_recommendation INTEGER,                -- strategist verification; NULL = not yet verified
  actionable INTEGER,                       -- strategist assessment; NULL = not yet assessed
  override_score REAL,
  override_note TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (client_id, prompt_version_id, competitor)
);

CREATE TABLE IF NOT EXISTS gap_checks (
  gap_id TEXT NOT NULL REFERENCES gaps(id) ON DELETE CASCADE,
  check_id TEXT NOT NULL REFERENCES checks(id) ON DELETE CASCADE,
  PRIMARY KEY (gap_id, check_id)
);

CREATE TABLE IF NOT EXISTS briefs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  gap_id TEXT NOT NULL REFERENCES gaps(id),
  type TEXT NOT NULL CHECK (type IN ('page_update','outreach','correction')),
  title TEXT NOT NULL,
  buyer_question TEXT NOT NULL,
  evidence TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  recommended_action TEXT NOT NULL,
  deliverable TEXT NOT NULL,
  effort TEXT NOT NULL,
  draft_method TEXT NOT NULL,               -- 'template' | 'model:<name>'
  status TEXT NOT NULL CHECK (status IN ('draft','approved','with_owner','shipped')),
  owner_type TEXT CHECK (owner_type IN ('agency','in_house')),
  owner_name TEXT,
  followup_owner TEXT NOT NULL,
  next_action TEXT NOT NULL DEFAULT '',
  waiting_on_client INTEGER NOT NULL DEFAULT 0,
  approved_at TEXT,
  handed_off_at TEXT,
  shipped_url TEXT,
  shipped_at TEXT,
  followup_due TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brief_notes (
  id TEXT PRIMARY KEY,
  brief_id TEXT NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_checks_run ON checks(run_id);
CREATE INDEX IF NOT EXISTS idx_checks_pv ON checks(prompt_version_id);
CREATE INDEX IF NOT EXISTS idx_runs_client ON runs(client_id);
CREATE INDEX IF NOT EXISTS idx_briefs_client ON briefs(client_id);

-- Access: people who can sign in, and their sessions. "Reset demo data" never touches these tables.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','member','viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,                      -- SHA-256 of the cookie token; the token itself is never stored
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Workspace settings (key/value) and the OpenRouter models available for live work.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,                -- OpenRouter model id, e.g. openai/gpt-5.5
  label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  default_for_checks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
