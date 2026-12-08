-- JAMHANE veritabanı şeması (SQLite, ilişkisel, 3NF'e yakın)
-- Mükerrer kayıtlar UNIQUE kısıtlarıyla veritabanı seviyesinde engellenir.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT,
  must_change_pw INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_admin INTEGER NOT NULL DEFAULT 0,
  bio TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,               -- token'ın SHA-256 özeti (ham token yalnızca çerezde)
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('reset','activate','verify_email')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  year INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '',
  rules TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  phase TEXT NOT NULL DEFAULT 'application' CHECK (phase IN ('application','selection','training','jam','judging','completed')),
  app_open TEXT, app_close TEXT, confirm_hours INTEGER NOT NULL DEFAULT 72,
  training_start TEXT, jam_start TEXT, jam_end TEXT, results_at TEXT,
  theme_reveal_at TEXT,
  jam_theme TEXT,                    -- gizli: yalnızca reveal zamanından sonra sunucu döndürür
  quota_programmer INTEGER NOT NULL DEFAULT 16 CHECK (quota_programmer >= 0),
  quota_designer INTEGER NOT NULL DEFAULT 8 CHECK (quota_designer >= 0),
  team_count INTEGER NOT NULL DEFAULT 8,
  team_programmers INTEGER NOT NULL DEFAULT 2,
  team_designers INTEGER NOT NULL DEFAULT 1,
  attendance_threshold INTEGER NOT NULL DEFAULT 70 CHECK (attendance_threshold BETWEEN 0 AND 100),
  priority_years TEXT NOT NULL DEFAULT '[2,3]',          -- JSON
  priority_bonus REAL NOT NULL DEFAULT 10,
  prior_reject_bonus REAL NOT NULL DEFAULT 5,
  creative_config TEXT NOT NULL DEFAULT '[{"kind":"concept","label":"Kavram","count":2},{"kind":"color","label":"Renk","count":2},{"kind":"sentence","label":"Cümle","count":1}]',
  creative_deadline TEXT,
  optional_fields TEXT NOT NULL DEFAULT '{"github":false,"portfolio":false,"experience":false,"tools":false,"motivation":true}', -- true = zorunlu
  current_theme_id INTEGER,
  copied_from INTEGER REFERENCES events(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_events_year ON events(year);

-- Görsel tema sürümleri: düzenleme yeni satır oluşturur, eskiler asla değişmez.
CREATE TABLE IF NOT EXISTS event_themes (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  primary_color TEXT NOT NULL, accent_color TEXT NOT NULL, bg_color TEXT NOT NULL,
  font TEXT NOT NULL, layout TEXT NOT NULL DEFAULT 'map' CHECK (layout IN ('map','poster','grid')),
  pattern TEXT NOT NULL DEFAULT 'dots',
  tagline TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, version)
);

CREATE TABLE IF NOT EXISTS event_roles (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('organizer','trainer','assistant','jury','participant')),
  PRIMARY KEY (user_id, event_id, role)
);
CREATE INDEX IF NOT EXISTS ix_roles_event ON event_roles(event_id, role);

CREATE TABLE IF NOT EXISTS faculties (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, faculty_id INTEGER NOT NULL REFERENCES faculties(id), name TEXT NOT NULL,
  UNIQUE (faculty_id, name)
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  user_id INTEGER REFERENCES users(id),
  full_name TEXT NOT NULL, student_no TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE,
  faculty_id INTEGER NOT NULL REFERENCES faculties(id),
  department_id INTEGER NOT NULL REFERENCES departments(id),
  grade_year INTEGER NOT NULL CHECK (grade_year BETWEEN 1 AND 6),
  gpa REAL NOT NULL CHECK (gpa BETWEEN 0 AND 4),
  category TEXT NOT NULL CHECK (category IN ('programmer','designer')),
  transcript_file TEXT NOT NULL,
  github TEXT, portfolio TEXT, experience TEXT, tools TEXT, motivation TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','waitlisted','rejected','confirmed','declined','expired')),
  manual_reason TEXT,
  prior_rejections INTEGER NOT NULL DEFAULT 0,
  github_stats TEXT,
  accepted_at TEXT, confirm_deadline TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, student_no),
  UNIQUE (event_id, email)
);
CREATE INDEX IF NOT EXISTS ix_app_event_status ON applications(event_id, status, category);
CREATE INDEX IF NOT EXISTS ix_app_student ON applications(student_no);

CREATE TABLE IF NOT EXISTS criteria (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('application','jury')),
  name TEXT NOT NULL,
  weight REAL NOT NULL CHECK (weight > 0 AND weight <= 100),
  max_score INTEGER NOT NULL DEFAULT 10 CHECK (max_score BETWEEN 1 AND 100),
  UNIQUE (event_id, scope, name)
);

CREATE TABLE IF NOT EXISTS application_scores (
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  organizer_id INTEGER NOT NULL REFERENCES users(id),
  criterion_id INTEGER NOT NULL REFERENCES criteria(id),
  score REAL NOT NULL,
  PRIMARY KEY (application_id, organizer_id, criterion_id)
);
CREATE TABLE IF NOT EXISTS application_notes (
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  organizer_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL,
  PRIMARY KEY (application_id, organizer_id)
);

CREATE TABLE IF NOT EXISTS email_outbox (
  id INTEGER PRIMARY KEY,
  to_addr TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT
);

CREATE TABLE IF NOT EXISTS trainings (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  planned_minutes INTEGER NOT NULL CHECK (planned_minutes > 0),
  actual_minutes INTEGER CHECK (actual_minutes >= 0),
  approved_by INTEGER REFERENCES users(id), approved_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_trainings_event ON trainings(event_id, starts_at);

CREATE TABLE IF NOT EXISTS training_staff (
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('trainer','assistant')),
  PRIMARY KEY (training_id, user_id)
);

CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY,
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('note','slides','pdf','code','video','link')),
  title TEXT NOT NULL, url TEXT, file TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY,
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL, answer TEXT, answered_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS training_feedback (
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5), comment TEXT,
  PRIMARY KEY (training_id, user_id)
);

-- Ücret tarifeleri: en spesifik tarife kazanır (kişi+eğitim > kişi > rol).
CREATE TABLE IF NOT EXISTS rates (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('trainer','assistant')),
  user_id INTEGER REFERENCES users(id),
  training_id INTEGER REFERENCES trainings(id),
  hourly_kurus INTEGER NOT NULL CHECK (hourly_kurus >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Hakediş: onay anındaki tarife ve süre "snapshot" olarak saklanır; tarife değişse de korunur.
CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY,
  training_id INTEGER NOT NULL REFERENCES trainings(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL,
  minutes INTEGER NOT NULL, hourly_kurus INTEGER NOT NULL, amount_kurus INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid')),
  paid_at TEXT, payment_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (training_id, user_id)
);
CREATE TABLE IF NOT EXISTS payout_adjustments (
  id INTEGER PRIMARY KEY,
  payout_id INTEGER NOT NULL REFERENCES payouts(id),
  by_user INTEGER NOT NULL REFERENCES users(id),
  old_minutes INTEGER, new_minutes INTEGER, old_amount INTEGER, new_amount INTEGER,
  reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY,
  training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('present','late','excused','absent')),
  method TEXT NOT NULL CHECK (method IN ('qr','manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (training_id, user_id)
);
CREATE TABLE IF NOT EXISTS attendance_log (
  id INTEGER PRIMARY KEY,
  attendance_id INTEGER NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  by_user INTEGER NOT NULL REFERENCES users(id),
  old_status TEXT, new_status TEXT NOT NULL, reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS creative_inputs (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, idx INTEGER NOT NULL, value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (event_id, user_id, kind, idx)
);

CREATE TABLE IF NOT EXISTS team_generations (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  by_user INTEGER NOT NULL REFERENCES users(id),
  seed INTEGER NOT NULL, plan TEXT NOT NULL, applied INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL, motto TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#ff5a36',
  repo_url TEXT,
  generation_id INTEGER REFERENCES team_generations(id),
  UNIQUE (event_id, name)
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL CHECK (category IN ('programmer','designer')),
  task TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (team_id, user_id),
  UNIQUE (event_id, user_id)          -- bir kişi bir etkinlikte tek takımda
);
CREATE TABLE IF NOT EXISTS team_changes (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  by_user INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL, detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS team_tasks (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL, assignee INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done'))
);
CREATE TABLE IF NOT EXISTS devlogs (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  team_id INTEGER NOT NULL REFERENCES teams(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','claimed','resolved')),
  claimed_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  team_id INTEGER NOT NULL UNIQUE REFERENCES teams(id),
  title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT '',
  engine TEXT NOT NULL DEFAULT '', tech TEXT NOT NULL DEFAULT '',
  repo_url TEXT, download_url TEXT, video_url TEXT, instructions TEXT NOT NULL DEFAULT '',
  final_version_id INTEGER,
  published INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS game_versions (
  id INTEGER PRIMARY KEY,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  html5_dir TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (game_id, version)
);

CREATE TABLE IF NOT EXISTS jury_reviews (
  game_id INTEGER NOT NULL REFERENCES games(id),
  jury_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted')),
  feedback TEXT NOT NULL DEFAULT '',
  submitted_at TEXT,
  PRIMARY KEY (game_id, jury_id)
);
CREATE TABLE IF NOT EXISTS jury_scores (
  game_id INTEGER NOT NULL REFERENCES games(id),
  jury_id INTEGER NOT NULL REFERENCES users(id),
  criterion_id INTEGER NOT NULL REFERENCES criteria(id),
  score REAL NOT NULL,
  PRIMARY KEY (game_id, jury_id, criterion_id)
);
-- Onaylanmış değerlendirme değiştirilemez (DB tetikleyicisi ikinci savunma hattı).
CREATE TRIGGER IF NOT EXISTS trg_lock_submitted_scores
BEFORE UPDATE ON jury_scores
WHEN (SELECT status FROM jury_reviews WHERE game_id = OLD.game_id AND jury_id = OLD.jury_id) = 'submitted'
BEGIN SELECT RAISE(ABORT, 'submitted review is locked'); END;

CREATE TABLE IF NOT EXISTS awards (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL, game_id INTEGER REFERENCES games(id), rank INTEGER,
  UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  game_id INTEGER NOT NULL REFERENCES games(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, user_id)           -- kişi başı etkinlikte tek oy
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  audience TEXT NOT NULL DEFAULT 'all',
  title TEXT NOT NULL, body TEXT NOT NULL,
  publish_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', link TEXT,
  read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_notif_user ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS media_posts (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  file TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'event' CHECK (visibility IN ('public','event')),
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS media_likes (
  post_id INTEGER NOT NULL REFERENCES media_posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS media_reports (
  post_id INTEGER NOT NULL REFERENCES media_posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  event_id INTEGER NOT NULL REFERENCES events(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('participant','trainer','assistant','jury','award')),
  title TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT, revoke_reason TEXT,
  UNIQUE (event_id, user_id, kind, title)
);

CREATE TABLE IF NOT EXISTS sponsors (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL, url TEXT, tier TEXT NOT NULL DEFAULT 'destekçi',
  cash_kurus INTEGER NOT NULL DEFAULT 0, in_kind TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS budget_items (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category TEXT NOT NULL, amount_kurus INTEGER NOT NULL CHECK (amount_kurus >= 0), note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS org_tasks (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL, assignee INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, detail TEXT,
  ip TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_log(entity, entity_id);

-- Arcade kabini skor tablosu. Skor oyunun kendisinin bildirdiği değerdir ve doğrulanamaz: yalnızca eğlence amaçlıdır,
-- jüri puanına ve halk oylamasına hiçbir şekilde karışmaz. Kişi başı oyun başına en iyi skor tutulur.
CREATE TABLE IF NOT EXISTS game_scores (
  game_id INTEGER NOT NULL REFERENCES games(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 1000000000),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX IF NOT EXISTS ix_game_scores_top ON game_scores(game_id, score DESC);
