const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

function toast(msg, isError) {
  toastEl.textContent = msg;
  toastEl.style.background = isError ? '#a92c2c' : '#1a1d23';
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function parseDateOnly(d) {
  // "YYYY-MM-DD" must be built from local parts, not passed to `new Date(str)`,
  // which parses as UTC midnight and can roll back a day when displayed locally.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(d);
}

function fmtDate(d) {
  if (!d) return '—';
  return parseDateOnly(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

async function api(path, options = {}) {
  const res = await fetch(path, options);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body.error) msg = body.error;
    } catch (_) { /* ignore */ }
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

// ── Router ───────────────────────────────────────────────
function router() {
  const hash = location.hash || '#/roster';
  const studentMatch = hash.match(/^#\/student\/(\d+)$/);
  if (studentMatch) {
    renderStudent(Number(studentMatch[1]));
  } else {
    renderRoster();
  }
}
window.addEventListener('hashchange', router);
window.addEventListener('DOMContentLoaded', router);

// ── Roster view ──────────────────────────────────────────
async function renderRoster() {
  app.innerHTML = `<div class="panel"><p>Loading roster…</p></div>`;
  let students;
  try {
    students = await api('/api/students');
  } catch (err) {
    app.innerHTML = `<div class="panel"><p class="error-text">${escapeHtml(err.message)}</p></div>`;
    return;
  }

  app.innerHTML = `
    <div class="panel">
      <div class="row">
        <h2>Add Student</h2>
      </div>
      <form class="stacked" id="addStudentForm">
        <div class="form-grid">
          <label>Name
            <input type="text" name="name" required placeholder="e.g. Jordan Reeves">
          </label>
          <label>Start Date
            <input type="date" name="start_date" required value="${new Date().toISOString().slice(0, 10)}">
          </label>
          <label>Instrument / Focus Area
            <input type="text" name="focus_area" placeholder="e.g. Pads + Beat-making">
          </label>
        </div>
        <div class="form-actions">
          <button type="submit" class="primary">Add Student</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <h2>Roster</h2>
      ${students.length ? `
        <table>
          <thead><tr><th>Name</th><th>Focus Area</th><th>Start Date</th><th></th></tr></thead>
          <tbody>
            ${students.map((s) => `
              <tr class="roster-row" data-id="${s.id}">
                <td>${escapeHtml(s.name)}</td>
                <td>${escapeHtml(s.focus_area) || '—'}</td>
                <td>${fmtDate(s.start_date)}</td>
                <td><button class="small danger" data-delete="${s.id}">Remove</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : `<p class="empty-state">No students yet. Add your first student above.</p>`}
    </div>
  `;

  document.getElementById('addStudentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await api('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      toast('Student added');
      renderRoster();
    } catch (err) {
      toast(err.message, true);
    }
  });

  app.querySelectorAll('.roster-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      location.hash = `#/student/${row.dataset.id}`;
    });
  });

  app.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delete;
      if (!confirm('Remove this student and all their logs? This cannot be undone.')) return;
      try {
        await api(`/api/students/${id}`, { method: 'DELETE' });
        toast('Student removed');
        renderRoster();
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

// ── Student detail view ─────────────────────────────────
async function renderStudent(id) {
  app.innerHTML = `<div class="panel"><p>Loading…</p></div>`;
  let student, logs;
  try {
    [student, logs] = await Promise.all([
      api(`/api/students/${id}`),
      api(`/api/students/${id}/logs`),
    ]);
  } catch (err) {
    app.innerHTML = `<div class="panel"><p class="error-text">${escapeHtml(err.message)}</p></div>`;
    return;
  }

  app.innerHTML = `
    <div class="panel">
      <div class="row">
        <div>
          <h2>${escapeHtml(student.name)}</h2>
          <p style="color:var(--muted); margin:0.2rem 0 0;">
            ${escapeHtml(student.focus_area) || 'No focus area set'} · Started ${fmtDate(student.start_date)}
          </p>
        </div>
        <div class="form-actions">
          <a class="btn small" href="/api/students/${id}/report.md" target="_blank">Download Markdown Report</a>
          <a class="btn small" href="/api/students/${id}/report" target="_blank">Print / Save as PDF</a>
          <button class="small danger" id="deleteStudentBtn">Remove Student</button>
        </div>
      </div>
    </div>

    <div class="panel">
      <h2>Progress Over Time</h2>
      <div class="chart-wrap" id="chartWrap"></div>
    </div>

    <div class="panel">
      <h2>Add Weekly Log</h2>
      <form class="stacked" id="addLogForm" enctype="multipart/form-data">
        <div class="form-grid">
          <label>Week Of
            <input type="date" name="week_date" required value="${new Date().toISOString().slice(0, 10)}">
          </label>
          <label>Melodics Grade
            <input type="text" name="melodics_grade" placeholder="e.g. Level 4 / B+">
          </label>
          <label>Melodics Accuracy %
            <input type="number" name="melodics_accuracy" min="0" max="100" step="0.1" placeholder="e.g. 87.5">
          </label>
          <label>Streak (days)
            <input type="number" name="melodics_streak" min="0" step="1" placeholder="e.g. 5">
          </label>
          <label>Songs/Lessons Completed
            <input type="number" name="melodics_songs_completed" min="0" step="1" placeholder="e.g. 3">
          </label>
          <label>Koala Sampler Export
            <input type="file" name="koala_file" accept=".wav,.mp3,.aif,.aiff,.zip,.als">
          </label>
        </div>
        <label>Koala Notes
          <textarea name="koala_notes" placeholder="e.g. Recreated the Funky Drummer break"></textarea>
        </label>
        <label>Instructor Notes
          <textarea name="instructor_notes" placeholder="What to work on next, breakthroughs, struggles…"></textarea>
        </label>
        <div class="form-actions">
          <button type="submit" class="primary">Save Weekly Log</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <h2>Log History</h2>
      <div id="logList">
        ${logs.length ? '' : '<p class="empty-state">No weekly logs yet. Add one above.</p>'}
      </div>
    </div>
  `;

  renderChart(logs);
  renderLogList(logs);

  document.getElementById('deleteStudentBtn').addEventListener('click', async () => {
    if (!confirm(`Remove ${student.name} and all their logs? This cannot be undone.`)) return;
    try {
      await api(`/api/students/${id}`, { method: 'DELETE' });
      toast('Student removed');
      location.hash = '#/roster';
    } catch (err) {
      toast(err.message, true);
    }
  });

  document.getElementById('addLogForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    try {
      await api(`/api/students/${id}/logs`, { method: 'POST', body: formData });
      toast('Weekly log saved');
      renderStudent(id);
    } catch (err) {
      toast(err.message, true);
    }
  });
}

function renderLogList(logs) {
  const container = document.getElementById('logList');
  if (!logs.length) return;
  const sorted = [...logs].sort((a, b) => b.week_date.localeCompare(a.week_date));
  container.innerHTML = sorted.map((log) => `
    <div class="log-card">
      <div class="log-head">
        <span class="log-date">${fmtDate(log.week_date)}</span>
        <button class="link-btn" data-delete-log="${log.id}">Delete</button>
      </div>
      <div class="stat-line">
        <span>Grade: <strong>${escapeHtml(log.melodics_grade) || '—'}</strong></span>
        <span>Accuracy: <strong>${log.melodics_accuracy ?? '—'}${log.melodics_accuracy != null ? '%' : ''}</strong></span>
        <span>Streak: <strong>${log.melodics_streak ?? '—'}</strong></span>
        <span>Songs Completed: <strong>${log.melodics_songs_completed ?? '—'}</strong></span>
      </div>
      ${log.koala_file_path ? renderKoalaFile(log) : ''}
      ${log.koala_notes ? `<div class="note-block"><div class="label">Koala Notes</div>${escapeHtml(log.koala_notes)}</div>` : ''}
      ${log.instructor_notes ? `<div class="note-block"><div class="label">Instructor Notes</div>${escapeHtml(log.instructor_notes)}</div>` : ''}
    </div>
  `).join('');

  container.querySelectorAll('[data-delete-log]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this weekly log?')) return;
      try {
        await api(`/api/logs/${btn.dataset.deleteLog}`, { method: 'DELETE' });
        toast('Log deleted');
        router();
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

function renderKoalaFile(log) {
  const url = `/${log.koala_file_path}`;
  const name = escapeHtml(log.koala_original_name || 'export file');
  if (log.koala_is_audio) {
    return `<audio controls src="${url}"></audio><div style="font-size:0.78rem;color:var(--muted);margin-top:2px;">${name}</div>`;
  }
  return `<div class="note-block"><a href="${url}" download>${name}</a> (download)</div>`;
}

// ── Progress chart (hand-rolled SVG, no dependencies) ────
function renderChart(logs) {
  const wrap = document.getElementById('chartWrap');
  const withAccuracy = logs
    .filter((l) => l.melodics_accuracy != null)
    .sort((a, b) => a.week_date.localeCompare(b.week_date));

  if (withAccuracy.length < 2) {
    wrap.innerHTML = '<p class="empty-state">Log at least two weeks of accuracy data to see a trend line.</p>';
    return;
  }

  const width = Math.max(480, withAccuracy.length * 90);
  const height = 220;
  const padL = 40, padR = 20, padT = 20, padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xStep = plotW / (withAccuracy.length - 1);
  const yFor = (v) => padT + plotH - (v / 100) * plotH;
  const xFor = (i) => padL + i * xStep;

  const points = withAccuracy.map((l, i) => `${xFor(i)},${yFor(l.melodics_accuracy)}`).join(' ');

  const gridLines = [0, 25, 50, 75, 100].map((v) => `
    <line x1="${padL}" y1="${yFor(v)}" x2="${width - padR}" y2="${yFor(v)}" stroke="#e3e6ea" stroke-width="1" />
    <text x="${padL - 8}" y="${yFor(v) + 4}" font-size="10" fill="#8a8f99" text-anchor="end">${v}</text>
  `).join('');

  const dots = withAccuracy.map((l, i) => `
    <circle cx="${xFor(i)}" cy="${yFor(l.melodics_accuracy)}" r="4" fill="#2f6fed" />
    <text x="${xFor(i)}" y="${height - 8}" font-size="10" fill="#616874" text-anchor="middle">${fmtDate(l.week_date).replace(/, \d{4}/, '')}</text>
  `).join('');

  wrap.innerHTML = `
    <svg width="${width}" height="${height}" role="img" aria-label="Accuracy over time">
      ${gridLines}
      <polyline points="${points}" fill="none" stroke="#2f6fed" stroke-width="2" />
      ${dots}
    </svg>
  `;
}
