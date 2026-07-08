// Pure-JS/WASM SQLite (sql.js) — no native compilation required, so setup
// works the same way on Windows and Mac without build tools installed.
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'tracker.db');

let raw = null;

function persist() {
  fs.writeFileSync(DB_PATH, Buffer.from(raw.export()));
}

function prepare(sql) {
  return {
    get(...params) {
      const stmt = raw.prepare(sql);
      stmt.bind(params);
      let result;
      if (stmt.step()) result = stmt.getAsObject();
      stmt.free();
      return result;
    },
    all(...params) {
      const stmt = raw.prepare(sql);
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    },
    run(...params) {
      const stmt = raw.prepare(sql);
      stmt.bind(params);
      stmt.step();
      stmt.free();
      const idRow = raw.exec('SELECT last_insert_rowid() AS id');
      const lastInsertRowid = idRow.length ? idRow[0].values[0][0] : undefined;
      const changes = raw.getRowsModified();
      persist();
      return { lastInsertRowid, changes };
    },
  };
}

async function init() {
  const SQL = await initSqlJs();
  raw = fs.existsSync(DB_PATH) ? new SQL.Database(fs.readFileSync(DB_PATH)) : new SQL.Database();

  raw.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      focus_area TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weekly_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      week_date TEXT NOT NULL,
      melodics_grade TEXT,
      melodics_accuracy REAL,
      melodics_streak INTEGER,
      melodics_songs_completed INTEGER,
      koala_file_path TEXT,
      koala_original_name TEXT,
      koala_notes TEXT,
      instructor_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_weekly_logs_student ON weekly_logs(student_id, week_date);
  `);
  persist();
}

module.exports = { init, prepare, persist };
