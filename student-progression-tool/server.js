const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const open = require('open');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOADS_DIR = path.join(__dirname, 'uploads');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));

// ── Uploads ──────────────────────────────────────────────
const ALLOWED_EXT = new Set(['.wav', '.mp3', '.aif', '.aiff', '.zip', '.als']);
const AUDIO_EXT = new Set(['.wav', '.mp3', '.aif', '.aiff']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOADS_DIR, String(req.params.id));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return cb(new Error(`Unsupported file type: ${ext}. Allowed: ${[...ALLOWED_EXT].join(', ')}`));
    }
    cb(null, true);
  },
});

function isAudio(filePath) {
  if (!filePath) return false;
  return AUDIO_EXT.has(path.extname(filePath).toLowerCase());
}

// ── Students ─────────────────────────────────────────────
app.get('/api/students', (req, res) => {
  const students = db.prepare('SELECT * FROM students ORDER BY name COLLATE NOCASE').all();
  res.json(students);
});

app.get('/api/students/:id', (req, res) => {
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  res.json(student);
});

app.post('/api/students', (req, res) => {
  const { name, start_date, focus_area } = req.body;
  if (!name || !start_date) {
    return res.status(400).json({ error: 'name and start_date are required' });
  }
  const info = db
    .prepare('INSERT INTO students (name, start_date, focus_area) VALUES (?, ?, ?)')
    .run(name.trim(), start_date, focus_area ? focus_area.trim() : null);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(student);
});

app.put('/api/students/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Student not found' });
  const { name, start_date, focus_area } = req.body;
  db.prepare('UPDATE students SET name = ?, start_date = ?, focus_area = ? WHERE id = ?').run(
    name ?? existing.name,
    start_date ?? existing.start_date,
    focus_area ?? existing.focus_area,
    req.params.id
  );
  res.json(db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id));
});

app.delete('/api/students/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Student not found' });
  db.prepare('DELETE FROM students WHERE id = ?').run(req.params.id);
  const dir = path.join(UPLOADS_DIR, String(req.params.id));
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  res.status(204).end();
});

// ── Weekly logs ──────────────────────────────────────────
function withAudioFlag(log) {
  return { ...log, koala_is_audio: isAudio(log.koala_file_path) };
}

app.get('/api/students/:id/logs', (req, res) => {
  const logs = db
    .prepare('SELECT * FROM weekly_logs WHERE student_id = ? ORDER BY week_date ASC, id ASC')
    .all(req.params.id);
  res.json(logs.map(withAudioFlag));
});

app.post('/api/students/:id/logs', (req, res, next) => {
  upload.single('koala_file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, (req, res) => {
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const {
    week_date,
    melodics_grade,
    melodics_accuracy,
    melodics_streak,
    melodics_songs_completed,
    koala_notes,
    instructor_notes,
  } = req.body;

  if (!week_date) return res.status(400).json({ error: 'week_date is required' });

  const koalaFilePath = req.file
    ? path.relative(__dirname, req.file.path).split(path.sep).join('/')
    : null;
  const koalaOriginalName = req.file ? req.file.originalname : null;

  const info = db
    .prepare(
      `INSERT INTO weekly_logs
        (student_id, week_date, melodics_grade, melodics_accuracy, melodics_streak,
         melodics_songs_completed, koala_file_path, koala_original_name, koala_notes, instructor_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.params.id,
      week_date,
      melodics_grade || null,
      melodics_accuracy ? Number(melodics_accuracy) : null,
      melodics_streak ? Number(melodics_streak) : null,
      melodics_songs_completed ? Number(melodics_songs_completed) : null,
      koalaFilePath,
      koalaOriginalName,
      koala_notes || null,
      instructor_notes || null
    );

  const log = db.prepare('SELECT * FROM weekly_logs WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(withAudioFlag(log));
});

app.delete('/api/logs/:id', (req, res) => {
  const log = db.prepare('SELECT * FROM weekly_logs WHERE id = ?').get(req.params.id);
  if (!log) return res.status(404).json({ error: 'Log not found' });
  if (log.koala_file_path) {
    const full = path.join(__dirname, log.koala_file_path);
    if (fs.existsSync(full)) fs.unlinkSync(full);
  }
  db.prepare('DELETE FROM weekly_logs WHERE id = ?').run(req.params.id);
  res.status(204).end();
});

// ── Reports ──────────────────────────────────────────────
function buildReportData(studentId) {
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
  if (!student) return null;
  const logs = db
    .prepare('SELECT * FROM weekly_logs WHERE student_id = ? ORDER BY week_date ASC, id ASC')
    .all(studentId);
  return { student, logs };
}

function formatDate(d) {
  // Date-only strings ("YYYY-MM-DD") must be parsed as local dates, not UTC,
  // or toLocaleDateString rolls them back a day in negative-UTC-offset zones.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(d);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function reportMarkdown(student, logs) {
  const lines = [];
  lines.push(`# Progress Report — ${student.name}`);
  lines.push('');
  lines.push(`**Focus area:** ${student.focus_area || 'N/A'}  `);
  lines.push(`**Start date:** ${formatDate(student.start_date)}  `);
  lines.push(`**Generated:** ${formatDate(new Date().toISOString())}`);
  lines.push('');
  if (!logs.length) {
    lines.push('_No weekly logs recorded yet._');
    return lines.join('\n');
  }
  lines.push('## Weekly Progress');
  lines.push('');
  lines.push('| Week | Melodics Grade | Accuracy % | Streak (days) | Songs Completed | Koala Notes |');
  lines.push('|---|---|---|---|---|---|');
  for (const log of logs) {
    lines.push(
      `| ${formatDate(log.week_date)} | ${log.melodics_grade ?? '—'} | ${
        log.melodics_accuracy ?? '—'
      } | ${log.melodics_streak ?? '—'} | ${log.melodics_songs_completed ?? '—'} | ${
        log.koala_notes ? log.koala_notes.replace(/\|/g, '\\|') : '—'
      } |`
    );
  }
  lines.push('');
  lines.push('## Instructor Notes');
  lines.push('');
  const withNotes = logs.filter((l) => l.instructor_notes);
  if (!withNotes.length) {
    lines.push('_No instructor notes recorded._');
  } else {
    for (const log of withNotes) {
      lines.push(`**${formatDate(log.week_date)}:** ${log.instructor_notes}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

app.get('/api/students/:id/report.md', (req, res) => {
  const data = buildReportData(req.params.id);
  if (!data) return res.status(404).json({ error: 'Student not found' });
  const md = reportMarkdown(data.student, data.logs);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${data.student.name.replace(/\s+/g, '_')}_progress_report.md"`
  );
  res.send(md);
});

app.get('/api/students/:id/report', (req, res) => {
  const data = buildReportData(req.params.id);
  if (!data) return res.status(404).send('Student not found');
  const { student, logs } = data;

  const rows = logs
    .map(
      (l) => `<tr>
        <td>${formatDate(l.week_date)}</td>
        <td>${l.melodics_grade ?? '—'}</td>
        <td>${l.melodics_accuracy ?? '—'}</td>
        <td>${l.melodics_streak ?? '—'}</td>
        <td>${l.melodics_songs_completed ?? '—'}</td>
        <td>${l.koala_notes ? escapeHtml(l.koala_notes) : '—'}</td>
      </tr>`
    )
    .join('\n');

  const notes = logs
    .filter((l) => l.instructor_notes)
    .map((l) => `<p><strong>${formatDate(l.week_date)}:</strong> ${escapeHtml(l.instructor_notes)}</p>`)
    .join('\n');

  res.send(`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(student.name)} — Progress Report</title>
<style>
  body { font-family: -apple-system, Segoe UI, Arial, sans-serif; max-width: 800px; margin: 2rem auto; color: #1a1a1a; }
  h1 { margin-bottom: 0.25rem; }
  .meta { color: #555; margin-bottom: 1.5rem; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 2rem; }
  th, td { border: 1px solid #ccc; padding: 8px 10px; text-align: left; font-size: 0.9rem; }
  th { background: #f2f2f2; }
  h2 { margin-top: 2rem; border-bottom: 2px solid #333; padding-bottom: 0.25rem; }
  @media print { body { margin: 0.5in; } }
</style>
</head>
<body>
  <h1>Progress Report — ${escapeHtml(student.name)}</h1>
  <p class="meta">
    Focus area: ${escapeHtml(student.focus_area || 'N/A')}<br>
    Start date: ${formatDate(student.start_date)}<br>
    Generated: ${formatDate(new Date().toISOString())}
  </p>
  <h2>Weekly Progress</h2>
  ${
    logs.length
      ? `<table>
    <thead><tr><th>Week</th><th>Melodics Grade</th><th>Accuracy %</th><th>Streak</th><th>Songs Completed</th><th>Koala Notes</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`
      : '<p><em>No weekly logs recorded yet.</em></p>'
  }
  <h2>Instructor Notes</h2>
  ${notes || '<p><em>No instructor notes recorded.</em></p>'}
  <script>window.onload = () => window.print();</script>
</body>
</html>`);
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

db.init().then(() => {
  app.listen(PORT, () => {
    const url = `http://localhost:${PORT}`;
    console.log(`Student Progression Tool running at ${url}`);
    open(url).catch(() => {});
  });
}).catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
