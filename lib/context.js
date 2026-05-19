const fs   = require('fs');
const path = require('path');
const db   = require('./db');

const ROOT       = path.join(__dirname, '..');
const persona   = fs.readFileSync(path.join(ROOT, 'prompts/lim-persona.md'), 'utf8');
const SONGS_FILE = path.join(ROOT, 'songs.json');
let songs        = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));

function reloadSongs() {
  songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));
}

function loadUser() {
  const dir = path.join(ROOT, 'user');
  if (!fs.existsSync(dir)) return '';
  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.md'))
    .map(f => fs.readFileSync(path.join(dir, f), 'utf8'))
    .join('\n\n---\n\n');
}

// 天气缓存，每 30 分钟后台刷新一次
let weatherCache = { text: '', at: 0 };

async function refreshWeather() {
  try {
    const r = await fetch('https://wttr.in/Zurich?format=3');
    weatherCache = { text: (await r.text()).trim(), at: Date.now() };
  } catch {}
}

function getWeather() {
  if (Date.now() - weatherCache.at > 30 * 60 * 1000) refreshWeather();
  return weatherCache.text;
}

function songLine(s) {
  const alias = s.alias?.length ? `（${s.alias[0]}）` : '';
  const year  = s.year ? ` [${s.year}]` : '';
  const tags  = [s.mood, s.energy, s.theme, s.scene, s.motif].filter(Boolean).join(' ');
  const tagStr = tags ? ` | ${tags}` : '';
  return `[${s.id}] ${s.name}${alias} — ${s.artists.join('/')} | ${s.album}${year}${tagStr}`;
}

function buildContext(message, history = []) {
  const now    = new Date();
  const tz     = 'Europe/Zurich';
  const time   = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  const date   = now.toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric', timeZone: tz });

  const recentPlays = db.getRecentPlays(10);
  const playsBlock  = recentPlays.length
    ? '## 最近播放\n' + recentPlays.map(p =>
        `- 《${p.song_name}》${p.mood_note ? '，当时悄悄说：' + p.mood_note : ''}`
      ).join('\n')
    : '';

  const historyBlock = history.length
    ? '## 对话记录\n' + history.map(m =>
        `${m.role === 'user' ? '悄悄' : '喵'}：${m.content}`
      ).join('\n')
    : '';

  const userBlock = loadUser();

  return `${persona}

---

## 悄悄是谁
${userBlock}

---

## 现在
${date} ${time}${getWeather() ? `\n天气：${getWeather()}` : ''}

## 曲库（${songs.length} 首）
${songs.map(songLine).join('\n')}

${playsBlock}

${historyBlock}

## 悄悄说
${message}

只输出 JSON，不要加其他文字。`;
}

module.exports = { buildContext, reloadSongs, SONGS_FILE };
