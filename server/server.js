const express = require('express');
const cors = require('cors');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const PORT = process.env.PORT || 3001;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'notes.json');

app.use(cors());
app.use(express.json({ limit: '1mb' }));
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]', 'utf8');

function readNotes() {
  try {
    const value = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function writeNotes(notes) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(notes, null, 2), 'utf8');
  io.emit('notes:changed', notes);
}
function validateNote(body, partial = false) {
  if (!partial && (!body.title || !String(body.title).trim())) return 'A title is required.';
  if (body.title !== undefined && String(body.title).length > 120) return 'Title must be 120 characters or fewer.';
  if (body.content !== undefined && String(body.content).length > 20000) return 'Content is too long.';
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some(tag => typeof tag !== 'string' || tag.length > 30))) return 'Tags must be a list of up to 30-character words.';
  return null;
}
app.get('/health', (_req, res) => res.json({ status: 'ok', app: 'Scribble' }));
app.get('/notes', (_req, res) => res.json(readNotes()));
app.post('/notes', (req, res) => {
  const error = validateNote(req.body);
  if (error) return res.status(400).json({ error });
  const notes = readNotes();
  const note = { id: randomUUID(), title: String(req.body.title).trim(), content: String(req.body.content || ''), tags: req.body.tags || [], colour: req.body.colour || 'cream', pinned: Boolean(req.body.pinned), createdAt: req.body.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
  notes.unshift(note); writeNotes(notes); res.status(201).json(note);
});
app.put('/notes/:id', (req, res) => {
  const error = validateNote(req.body, true);
  if (error) return res.status(400).json({ error });
  const notes = readNotes(); const index = notes.findIndex(note => note.id === req.params.id);
  if (index < 0) return res.status(404).json({ error: 'Note not found.' });
  notes[index] = { ...notes[index], ...req.body, id: notes[index].id, updatedAt: new Date().toISOString() };
  writeNotes(notes); res.json(notes[index]);
});
app.delete('/notes/:id', (req, res) => {
  const notes = readNotes(); const updated = notes.filter(note => note.id !== req.params.id);
  if (updated.length === notes.length) return res.status(404).json({ error: 'Note not found.' });
  writeNotes(updated); res.json({ success: true });
});
server.listen(PORT, () => console.log(`Scribble server running on http://localhost:${PORT}`));
