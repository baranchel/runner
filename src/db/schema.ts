// The phone's copy of the user's data + the outbox. Same column names as the cloud (supabase/schema.sql).
import * as SQLite from 'expo-sqlite'

export const db = SQLite.openDatabaseSync('chronodrom.db')

const VERSION = 16 // 15 was used by dropped code (RA-31) on some phones; bump + add an `if (v < N)` block to change the schema later

const v = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0
if (v < 1) {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS run_types (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, hue INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, healthkit_uuid TEXT, type_id TEXT, name TEXT NOT NULL, date TEXT NOT NULL,
      started_at TEXT, calories INTEGER,
      distance_km REAL NOT NULL, time_sec INTEGER NOT NULL,
      avg_hr INTEGER, max_hr INTEGER, min_hr INTEGER, elev_gain INTEGER, cadence INTEGER, stride_m REAL,
      source TEXT NOT NULL, notes TEXT,
      splits TEXT NOT NULL, segments TEXT, zones TEXT, weather TEXT, edits TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS pending_ops (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      tbl TEXT NOT NULL, row_id TEXT NOT NULL, kind TEXT NOT NULL, patch TEXT NOT NULL,
      failed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    PRAGMA user_version = ${VERSION};
  `)
}
if (v >= 1 && v < 2) db.execSync('ALTER TABLE runs ADD COLUMN started_at TEXT;')
if (v >= 1 && v < 3) db.execSync(`ALTER TABLE runs ADD COLUMN calories INTEGER; PRAGMA user_version = ${VERSION};`)
if (v < 4) db.execSync(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY, unit TEXT, first_name TEXT, last_name TEXT, dob TEXT, sex TEXT,
    height_cm REAL, weight_kg REAL, resting_hr REAL, vo2max REAL, hr_max REAL,
    hr_max_manual INTEGER NOT NULL DEFAULT 0, updated_at TEXT
  );
  PRAGMA user_version = ${VERSION};
`)
// RA-9: HR histogram replaces stored zones; zone settings on the profile.
// A fresh install runs every block (v = 0), so the v1 tables get altered here too.
// One transaction: a failure part-way must not leave hr_hist added with user_version still 4 (crash on every launch).
if (v < 5) db.withTransactionSync(() => db.execSync(`
  ALTER TABLE runs ADD COLUMN hr_hist TEXT;
  ALTER TABLE runs DROP COLUMN zones;
  ALTER TABLE profiles ADD COLUMN zone_method TEXT;
  ALTER TABLE profiles ADD COLUMN lthr REAL;
  ALTER TABLE profiles ADD COLUMN zone_bounds TEXT;
  PRAGMA user_version = ${VERSION};
`))
// Real HR chart line (replaces the fake seeded one).
if (v < 6) db.execSync(`ALTER TABLE runs ADD COLUMN hr_curve TEXT; PRAGMA user_version = ${VERSION};`)
// v7 and v8 check the real column, not only user_version: RA-29 and RA-39 were built in parallel and
// both used v7, so a dev phone can be at v7 with either column missing ("no such column" on every write).
const hasColumn = (table: string, col: string) =>
  db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`).some(c => c.name === col)
// RA-29: Insights hide/order choice (JSON text, like zone_bounds).
if (!hasColumn('profiles', 'insights_layout')) db.execSync('ALTER TABLE profiles ADD COLUMN insights_layout TEXT;')
// RA-39: new runs wait for the user's type answer (Dashboard card).
if (!hasColumn('runs', 'needs_type')) db.execSync('ALTER TABLE runs ADD COLUMN needs_type INTEGER NOT NULL DEFAULT 0;')
// RA-8: shoes + the run's shoe + each type's default shoe.
db.execSync(`CREATE TABLE IF NOT EXISTS shoes (
  id TEXT PRIMARY KEY, brand TEXT NOT NULL, model TEXT NOT NULL, name TEXT, color TEXT,
  in_use_from TEXT NOT NULL, limit_km REAL NOT NULL, extra_km REAL NOT NULL DEFAULT 0,
  retired INTEGER NOT NULL DEFAULT 0, alert_level INTEGER NOT NULL DEFAULT 0,
  card_dismissed INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);`)
if (!hasColumn('runs', 'shoe_id')) db.execSync('ALTER TABLE runs ADD COLUMN shoe_id TEXT;')
if (!hasColumn('run_types', 'default_shoe_id')) db.execSync('ALTER TABLE run_types ADD COLUMN default_shoe_id TEXT;')
// RA-42: the run's sub-type (JSON text).
if (!hasColumn('runs', 'sub_type')) db.execSync('ALTER TABLE runs ADD COLUMN sub_type TEXT;')
// RA-43: the run's stride length (m).
if (!hasColumn('runs', 'stride_m')) db.execSync('ALTER TABLE runs ADD COLUMN stride_m REAL;')
// RA-6: units + week start (null = phone region), Apple's mile splits.
for (const c of ['temp_unit TEXT', 'weight_unit TEXT', 'height_unit TEXT', 'week_start INTEGER'])
  if (!hasColumn('profiles', c.split(' ')[0])) db.execSync(`ALTER TABLE profiles ADD COLUMN ${c};`)
if (!hasColumn('runs', 'splits_mi')) db.execSync('ALTER TABLE runs ADD COLUMN splits_mi TEXT;')
// RA-37: fastest stretch per badge distance; the badge values already celebrated (JSON text).
if (!hasColumn('runs', 'bests')) db.execSync('ALTER TABLE runs ADD COLUMN bests TEXT;')
if (!hasColumn('profiles', 'badges_seen')) db.execSync('ALTER TABLE profiles ADD COLUMN badges_seen TEXT;')
// First day the app uses runs from (null = all).
if (!hasColumn('profiles', 'runs_from')) db.execSync('ALTER TABLE profiles ADD COLUMN runs_from TEXT;')
// RA-48: username; zone starts for the server's per-zone times (JSON text).
// Pull the profile again: an older app version may have pulled it and dropped the username it didn't know.
if (!hasColumn('profiles', 'username')) db.execSync("ALTER TABLE profiles ADD COLUMN username TEXT; DELETE FROM sync_state WHERE key = 'pulled:profiles';")
if (!hasColumn('profiles', 'zone_starts')) db.execSync('ALTER TABLE profiles ADD COLUMN zone_starts TEXT;')
// RA-23: personal targets. Progress and medals are computed, never stored.
db.execSync(`CREATE TABLE IF NOT EXISTS targets (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, period TEXT, repeats INTEGER NOT NULL DEFAULT 0,
  goal_km REAL, goal_runs INTEGER, goal_sec INTEGER,
  starts_on TEXT NOT NULL, due_on TEXT, ended_on TEXT, position REAL NOT NULL DEFAULT 0,
  celebrated_on TEXT, deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);`)
// RA-54: the coach who set a target, and whether the user has seen it.
// Pull the targets again: an older app version may have pulled a coach's target and dropped these two.
if (!hasColumn('targets', 'set_by')) db.execSync("ALTER TABLE targets ADD COLUMN set_by TEXT; DELETE FROM sync_state WHERE key = 'pulled:targets';")
if (!hasColumn('targets', 'notice')) db.execSync('ALTER TABLE targets ADD COLUMN notice TEXT;')
// GPS routes of the user's own runs. Never in the outbox; friends and coaches get theirs from uploadRoutes.ts. points '' = the run has none.
db.execSync('CREATE TABLE IF NOT EXISTS routes (run_id TEXT PRIMARY KEY, points TEXT NOT NULL);')
// Place name of the route ("Tel Aviv, Israel"). NULL = not looked up yet, '' = Apple knows none.
if (!hasColumn('routes', 'place')) db.execSync('ALTER TABLE routes ADD COLUMN place TEXT;')
// RA-79 how hard a run felt; RA-77 indoor. Pull the runs again: an older app version may have pulled one and dropped these two.
if (!hasColumn('runs', 'rpe')) db.execSync("ALTER TABLE runs ADD COLUMN rpe INTEGER; DELETE FROM sync_state WHERE key = 'pulled:runs';")
if (!hasColumn('runs', 'indoor')) db.execSync('ALTER TABLE runs ADD COLUMN indoor INTEGER;')
// RA-59: which messages the user wants (JSON text). Pull the profile again: an older app version may have dropped it.
if (!hasColumn('profiles', 'notify')) db.execSync("ALTER TABLE profiles ADD COLUMN notify TEXT; DELETE FROM sync_state WHERE key = 'pulled:profiles';")
// RA-71: profile photo. Pull the profile again: an older app version may have dropped it.
if (!hasColumn('profiles', 'photo')) db.execSync("ALTER TABLE profiles ADD COLUMN photo TEXT; DELETE FROM sync_state WHERE key = 'pulled:profiles';")
if (!hasColumn('runs', 'photo')) db.execSync("ALTER TABLE runs ADD COLUMN photo TEXT; DELETE FROM sync_state WHERE key = 'pulled:runs';")  // RA-70
// RA-66: a merged run's parts (JSON text); merged_into = this run is a part and is hidden. Both or neither: one transaction.
if (!hasColumn('runs', 'merged_into')) db.withTransactionSync(() => db.execSync("ALTER TABLE runs ADD COLUMN merge TEXT; ALTER TABLE runs ADD COLUMN merged_into TEXT; DELETE FROM sync_state WHERE key = 'pulled:runs';"))
// RA-67: the shared list of races (only ever pulled) and the user's own ones.
db.execSync(`CREATE TABLE IF NOT EXISTS races (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 1, city TEXT, code TEXT NOT NULL,
  country TEXT NOT NULL, country_name TEXT NOT NULL, tz TEXT NOT NULL, surface TEXT, distances TEXT NOT NULL DEFAULT '[]',
  website TEXT, photo TEXT, photo_credit TEXT, cancelled INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS my_races (
  id TEXT PRIMARY KEY, race_id TEXT, status TEXT NOT NULL, distance_km REAL, target_sec INTEGER, run_id TEXT, no_run INTEGER NOT NULL DEFAULT 0,
  name TEXT, date TEXT, city TEXT, start_time TEXT, website TEXT, added_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, updated_at TEXT
);`)
if (v < 16) db.execSync(`PRAGMA user_version = ${VERSION};`)
