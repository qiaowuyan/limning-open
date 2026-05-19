const fs   = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'state.json');

function load() {
  if (!fs.existsSync(FILE)) return { messages: [], plays: [] };
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch { return { messages: [], plays: [] }; }
}

function save(state) {
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
}

function getRecentMessages(n = 8) {
  const { messages } = load();
  return messages.slice(-n);
}

function addMessage(role, content) {
  const state = load();
  state.messages.push({ role, content, created_at: new Date().toISOString() });
  save(state);
}

function getRecentPlays(n = 10) {
  const { plays } = load();
  return plays.slice(-n).reverse();
}

function addPlay(songId, songName, artist, moodNote = null) {
  const state = load();
  state.plays.push({ song_id: songId, song_name: songName, artist, mood_note: moodNote, played_at: new Date().toISOString() });
  save(state);
}

module.exports = { getRecentMessages, addMessage, getRecentPlays, addPlay };
