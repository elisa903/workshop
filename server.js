import express from 'express';
import cors from 'cors';
import initSqlJs from 'sql.js';
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = join(__dirname, 'data.db');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const SQL = await initSqlJs();

let db;
if (existsSync(DB_PATH)) {
  const buf = readFileSync(DB_PATH);
  db = new SQL.Database(buf);
} else {
  db = new SQL.Database();
}

db.run('PRAGMA foreign_keys = ON');

db.run(`
  CREATE TABLE IF NOT EXISTS workshops (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    description TEXT DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 20
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS enrollments (
    id TEXT PRIMARY KEY,
    workshop_id TEXT NOT NULL,
    participant_name TEXT NOT NULL,
    participant_email TEXT NOT NULL,
    FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE
  )
`);

function saveDb() {
  writeFileSync(DB_PATH, Buffer.from(db.export()));
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  let row = null;
  if (stmt.step()) {
    row = stmt.getAsObject();
  }
  stmt.free();
  return row;
}

function write(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

app.get('/api/workshops', (req, res) => {
  const workshops = queryAll('SELECT * FROM workshops ORDER BY date ASC');
  const result = workshops.map(w => ({
    ...w,
    enrollmentCount: queryOne('SELECT COUNT(*) AS count FROM enrollments WHERE workshop_id = ?', [w.id]).count,
  }));
  res.json(result);
});

app.post('/api/workshops', (req, res) => {
  const { name, date, description, capacity } = req.body;
  if (!name || !date || !capacity) {
    return res.status(400).json({ error: 'name, date, and capacity are required' });
  }
  const id = randomUUID();
  write('INSERT INTO workshops (id, name, date, description, capacity) VALUES (?, ?, ?, ?, ?)',
    [id, name, date, description || '', Number(capacity)]);
  res.status(201).json({ id, name, date, description: description || '', capacity: Number(capacity) });
});

app.put('/api/workshops/:id', (req, res) => {
  const existing = queryOne('SELECT * FROM workshops WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Workshop not found' });

  const { name, date, description, capacity } = req.body;
  if (!name || !date || !capacity) {
    return res.status(400).json({ error: 'name, date, and capacity are required' });
  }

  write('UPDATE workshops SET name = ?, date = ?, description = ?, capacity = ? WHERE id = ?',
    [name, date, description || '', Number(capacity), req.params.id]);
  res.json({ id: req.params.id, name, date, description: description || '', capacity: Number(capacity) });
});

app.delete('/api/workshops/:id', (req, res) => {
  const existing = queryOne('SELECT * FROM workshops WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Workshop not found' });

  write('DELETE FROM workshops WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/workshops/:id/enrollments', (req, res) => {
  const existing = queryOne('SELECT * FROM workshops WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Workshop not found' });

  const list = queryAll('SELECT * FROM enrollments WHERE workshop_id = ? ORDER BY participant_name ASC', [req.params.id]);
  res.json(list);
});

app.post('/api/enrollments', (req, res) => {
  const { workshopId, participantName, participantEmail } = req.body;
  if (!workshopId || !participantName || !participantEmail) {
    return res.status(400).json({ error: 'workshopId, participantName, and participantEmail are required' });
  }

  const workshop = queryOne('SELECT * FROM workshops WHERE id = ?', [workshopId]);
  if (!workshop) return res.status(404).json({ error: 'Workshop not found' });

  const { count } = queryOne('SELECT COUNT(*) AS count FROM enrollments WHERE workshop_id = ?', [workshopId]);
  if (count >= workshop.capacity) {
    return res.status(409).json({ error: 'Workshop is full' });
  }

  const id = randomUUID();
  write('INSERT INTO enrollments (id, workshop_id, participant_name, participant_email) VALUES (?, ?, ?, ?)',
    [id, workshopId, participantName, participantEmail]);
  res.status(201).json({ id, workshopId, participantName, participantEmail });
});

app.delete('/api/enrollments/:id', (req, res) => {
  const existing = queryOne('SELECT * FROM enrollments WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Enrollment not found' });

  write('DELETE FROM enrollments WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Workshop Tracker running at http://localhost:${PORT}`);
});
