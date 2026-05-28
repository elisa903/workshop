import express from 'express';
import serverless from 'serverless-http';
import { sql } from '@vercel/postgres';
import { randomUUID } from 'crypto';

const app = express();
app.use(express.json());

app.use((req, _res, next) => {
  if (req.url.startsWith('/api')) {
    req.url = req.url.slice(4);
  }
  next();
});

let initialized = false;

async function ensureTables() {
  if (initialized) return;
  await sql`
    CREATE TABLE IF NOT EXISTS workshops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      date TEXT NOT NULL,
      description TEXT DEFAULT ''::text,
      capacity INTEGER NOT NULL DEFAULT 20
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
      participant_name TEXT NOT NULL,
      participant_email TEXT NOT NULL
    )
  `;
  initialized = true;
}

app.use(async (_req, _res, next) => {
  await ensureTables();
  next();
});

app.get('/workshops', async (_req, res) => {
  const { rows: workshops } = await sql`SELECT * FROM workshops ORDER BY date ASC`;
  const result = await Promise.all(workshops.map(async w => {
    const { rows } = await sql`SELECT COUNT(*)::int AS count FROM enrollments WHERE workshop_id = ${w.id}`;
    return { ...w, enrollmentCount: rows[0].count };
  }));
  res.json(result);
});

app.post('/workshops', async (req, res) => {
  const { name, date, description, capacity } = req.body;
  if (!name || !date || !capacity) {
    return res.status(400).json({ error: 'name, date, and capacity are required' });
  }
  const id = randomUUID();
  await sql`
    INSERT INTO workshops (id, name, date, description, capacity)
    VALUES (${id}, ${name}, ${date}, ${description || ''}, ${Number(capacity)})
  `;
  res.status(201).json({ id, name, date, description: description || '', capacity: Number(capacity) });
});

app.put('/workshops/:id', async (req, res) => {
  const { rows } = await sql`SELECT * FROM workshops WHERE id = ${req.params.id}`;
  if (rows.length === 0) return res.status(404).json({ error: 'Workshop not found' });

  const { name, date, description, capacity } = req.body;
  if (!name || !date || !capacity) {
    return res.status(400).json({ error: 'name, date, and capacity are required' });
  }

  await sql`
    UPDATE workshops SET name = ${name}, date = ${date}, description = ${description || ''}, capacity = ${Number(capacity)}
    WHERE id = ${req.params.id}
  `;
  res.json({ id: req.params.id, name, date, description: description || '', capacity: Number(capacity) });
});

app.delete('/workshops/:id', async (req, res) => {
  const { rows } = await sql`SELECT * FROM workshops WHERE id = ${req.params.id}`;
  if (rows.length === 0) return res.status(404).json({ error: 'Workshop not found' });

  await sql`DELETE FROM workshops WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

app.get('/workshops/:id/enrollments', async (req, res) => {
  const { rows } = await sql`SELECT * FROM workshops WHERE id = ${req.params.id}`;
  if (rows.length === 0) return res.status(404).json({ error: 'Workshop not found' });

  const { rows: enrollments } = await sql`
    SELECT * FROM enrollments WHERE workshop_id = ${req.params.id} ORDER BY participant_name ASC
  `;
  res.json(enrollments);
});

app.post('/enrollments', async (req, res) => {
  const { workshopId, participantName, participantEmail } = req.body;
  if (!workshopId || !participantName || !participantEmail) {
    return res.status(400).json({ error: 'workshopId, participantName, and participantEmail are required' });
  }

  const { rows: workshop } = await sql`SELECT * FROM workshops WHERE id = ${workshopId}`;
  if (workshop.length === 0) return res.status(404).json({ error: 'Workshop not found' });

  const { rows: countResult } = await sql`SELECT COUNT(*)::int AS count FROM enrollments WHERE workshop_id = ${workshopId}`;
  if (countResult[0].count >= workshop[0].capacity) {
    return res.status(409).json({ error: 'Workshop is full' });
  }

  const id = randomUUID();
  await sql`
    INSERT INTO enrollments (id, workshop_id, participant_name, participant_email)
    VALUES (${id}, ${workshopId}, ${participantName}, ${participantEmail})
  `;
  res.status(201).json({ id, workshopId, participantName, participantEmail });
});

app.delete('/enrollments/:id', async (req, res) => {
  const { rows } = await sql`SELECT * FROM enrollments WHERE id = ${req.params.id}`;
  if (rows.length === 0) return res.status(404).json({ error: 'Enrollment not found' });

  await sql`DELETE FROM enrollments WHERE id = ${req.params.id}`;
  res.json({ ok: true });
});

export default serverless(app);
