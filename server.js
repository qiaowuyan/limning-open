const express  = require('express');
const fs       = require('fs');
const http     = require('http');
const path     = require('path');
const cron     = require('node-cron');
const { WebSocketServer } = require('ws');
const { buildContext, reloadSongs, SONGS_FILE } = require('./lib/context');
const { ask }          = require('./lib/claude');
const { speak }        = require('./lib/tts');
const db               = require('./lib/db');

if (fs.existsSync('.env')) {
  fs.readFileSync('.env', 'utf8').split('\n').forEach(line => {
    const [k, ...v] = line.split('=');
    if (k) process.env[k.trim()] = v.join('=').trim();
  });
} else {
  console.warn('⚠️  没找到 .env 文件。复制 .env.example 为 .env 并填写 cookie 后重启（加歌、CDN 播放需要）。');
}
const NCM_API    = process.env.NCM_API    || 'http://localhost:3000';
const NCM_COOKIE = process.env.NCM_COOKIE || '';
const LOCAL_SONGS = process.env.LOCAL_SONGS === '1';
const SONGS_DIR   = path.join(__dirname, 'public', 'songs');

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 向所有已连接的前端广播（Phase 5 早间推送用）
function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(msg); });
}

// 加歌命令：加《歌名》/ 加《歌名》歌手
const ADD_RE = /^(?:加|把)[《<](.+?)[》>]\s*(.*)$/;
// 删歌命令：删《歌名》/ 删掉《歌名》
const DEL_RE = /^(?:删|删掉|移除)[《<](.+?)[》>]$/;

async function addSongToLibrary(name, artist) {
  const q   = encodeURIComponent(artist ? `${name} ${artist}` : name);
  const r   = await fetch(`${NCM_API}/search?keywords=${q}&limit=5`);
  const data = await r.json();
  const results = data?.result?.songs ?? [];

  let hit = results.find(s => {
    const artists = s.artists?.map(a => a.name) ?? [];
    return s.name === name && (!artist || artists.includes(artist));
  }) ?? results.find(s => s.name.includes(name)) ?? results[0];

  if (!hit) return { ok: false, msg: `没找到《${name}》` };

  const songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));
  if (songs.find(s => s.id === hit.id)) {
    return { ok: false, msg: `《${hit.name}》已经在曲库里了` };
  }

  const pub = hit.publishTime || hit.album?.publishTime || 0;
  songs.push({
    id:       hit.id,
    name:     hit.name,
    artists:  hit.artists?.map(a => a.name) ?? [],
    album:    hit.album?.name ?? '',
    duration: Math.round((hit.duration ?? 0) / 1000),
    pop:      hit.popularity ?? 0,
    year:     pub ? new Date(pub).getFullYear() : null,
    alias:    hit.alias ?? [],
  });

  fs.writeFileSync(SONGS_FILE, JSON.stringify(songs, null, 2), 'utf8');
  reloadSongs();

  const artistStr = hit.artists?.map(a => a.name).join('/') ?? '';
  return { ok: true, msg: `好，《${hit.name}》已加入曲库（${artistStr}，现共 ${songs.length} 首）` };
}

function removeSongFromLibrary(name) {
  const songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));
  const idx = songs.findIndex(s =>
    s.name === name || s.name.includes(name) || s.alias?.some(a => a.includes(name))
  );
  if (idx === -1) return { ok: false, msg: `曲库里没有《${name}》` };
  const [removed] = songs.splice(idx, 1);
  fs.writeFileSync(SONGS_FILE, JSON.stringify(songs, null, 2), 'utf8');
  reloadSongs();
  return { ok: true, msg: `好，《${removed.name}》已从曲库移除（现共 ${songs.length} 首）` };
}

const COMMANDS = {
  next:   /^(下一首|下一个|换一首|后一个|跳过|跳)$/,
  prev:   /^(上一首|上一个|前一个)$/,
  pause:  /^(暂停|停)$/,
  resume: /^(继续|播放|开始)$/,
};

function matchCommand(text) {
  const t = text.trim();
  for (const [action, re] of Object.entries(COMMANDS)) {
    if (re.test(t)) return action;
  }
  return null;
}

app.post('/api/chat', async (req, res) => {
  const { message, mood } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: 'message 不能为空' });

  const action = matchCommand(message);
  if (action) return res.json({ action, say: null, play: [] });

  const addMatch = message.trim().match(ADD_RE);
  if (addMatch) {
    const result = await addSongToLibrary(addMatch[1].trim(), addMatch[2].trim());
    return res.json({ say: result.msg, play: [] });
  }

  const delMatch = message.trim().match(DEL_RE);
  if (delMatch) {
    const result = removeSongFromLibrary(delMatch[1].trim());
    return res.json({ say: result.msg, play: [] });
  }

  try {
    const history  = db.getRecentMessages(8);
    const prompt   = buildContext(message, history);
    const response = ask(prompt);

    db.addMessage('user', message);
    db.addMessage('assistant', response.say ?? '');

    for (const song of (response.play ?? [])) {
      db.addPlay(song.id, song.name, song.artist, mood ?? null);
    }

    res.json(response);
  } catch (err) {
    console.error('[limning error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/play/:id', async (req, res) => {
  try {
    if (LOCAL_SONGS) {
      const localMp3 = path.join(SONGS_DIR, `${req.params.id}.mp3`);
      if (fs.existsSync(localMp3)) {
        res.sendFile(localMp3);
        checkRepeat(req.params.id);
        return;
      }
    }

    const cookie = encodeURIComponent(NCM_COOKIE);
    const r      = await fetch(`${NCM_API}/song/url/v1?id=${req.params.id}&level=standard&cookie=${cookie}`);
    const data   = await r.json();
    const hit    = data?.data?.[0];
    const url    = hit?.url;
    if (!url || String(hit?.id) !== String(req.params.id)) return res.status(404).json({ error: '暂无播放链接' });

    res.redirect(url);

    // 重复播放检测：最近 10 次里同一首 ≥ 3 次，Lim 轻轻问一下
    checkRepeat(req.params.id);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/lyrics/:id', async (req, res) => {
  try {
    if (LOCAL_SONGS) {
      const localLrc = path.join(SONGS_DIR, `${req.params.id}.lrc.json`);
      if (fs.existsSync(localLrc)) return res.sendFile(localLrc);
    }

    const r    = await fetch(`${NCM_API}/lyric?id=${req.params.id}`);
    const data = await r.json();
    const raw  = data?.lrc?.lyric;
    if (!raw) return res.json({ lines: [] });

    const SKIP = /^(暂无歌词|作词|作曲|编曲|制作|出品|发行|混音|录音|母带)/;
    const lines = [];
    for (const row of raw.split('\n')) {
      const m = row.match(/^\[(\d+):(\d+[.,]\d+)\](.*)/);
      if (!m) continue;
      const time = parseInt(m[1]) * 60 + parseFloat(m[2].replace(',', '.'));
      const text = m[3].trim();
      if (text && !SKIP.test(text)) lines.push({ time, text });
    }
    res.json({ lines });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/scrobble/:id', async (req, res) => {
  const { time = 60 } = req.body;
  const cookie = encodeURIComponent(NCM_COOKIE);
  fetch(`${NCM_API}/scrobble?id=${req.params.id}&sourceid=0&time=${time}&cookie=${cookie}`)
    .catch(() => {});
  res.json({ ok: true });
});

app.post('/api/speak', (req, res) => {
  const { text } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'text 不能为空' });

  let file;
  try {
    file = speak(text);
    res.setHeader('Content-Type', 'audio/mpeg');
    const stream = fs.createReadStream(file);
    stream.pipe(res);
    stream.on('end',  () => fs.unlink(file, () => {}));
    stream.on('error', () => fs.unlink(file, () => {}));
  } catch (err) {
    if (file) fs.unlink(file, () => {});
    console.error('[tts error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/history', (_req, res) => {
  res.json({ history: db.getRecentMessages(10) });
});

app.get('/api/now', (_req, res) => {
  const [last] = db.getRecentPlays(1);
  res.json(last ?? null);
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    pid: process.pid,
    uptime_sec: Math.floor(process.uptime()),
    started_at: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    ws_clients: wss.clients.size,
  });
});

// 早间推送：每天 11:00 Lim 主动选歌
cron.schedule('0 11 * * *', () => {
  try {
    const prompt   = buildContext('（现在是上午，悄悄还没来。主动帮她备好今天想听的歌，说一句开场白等她。）', []);
    const response = ask(prompt);
    db.addMessage('assistant', response.say ?? '');
    for (const song of (response.play ?? [])) db.addPlay(song.id, song.name, song.artist, null);
    broadcast({ type: 'push', say: response.say, play: response.play ?? [] });
    console.log('[limning] 早间推送完成');
  } catch (err) {
    console.error('[limning] 早间推送失败', err.message);
  }
}, { timezone: 'Europe/Zurich' });

// 重复播放检测：最近 10 次里同一首 ≥ 3 次，Lim 轻轻问一下
const askedRecently = new Set(); // 避免同一首连续多次触发

function checkRepeat(songId) {
  if (askedRecently.has(songId)) return;

  const recent = db.getRecentPlays(10);
  const count  = recent.filter(p => String(p.song_id) === String(songId)).length;
  if (count < 3) return;

  const songName = recent.find(p => String(p.song_id) === String(songId))?.song_name ?? '';
  askedRecently.add(songId);
  setTimeout(() => askedRecently.delete(songId), 30 * 60 * 1000); // 30 分钟内不重复问

  try {
    const history  = db.getRecentMessages(6);
    const prompt   = buildContext(`（悄悄把《${songName}》循环听了好几次，轻轻问一句"怎么了"，不推荐新歌。）`, history);
    const response = ask(prompt);
    db.addMessage('assistant', response.say ?? '');
    broadcast({ type: 'push', say: response.say, play: [] });
  } catch (err) {
    console.error('[limning] 重复检测失败', err.message);
  }
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🐱 Lim 在 http://localhost:${PORT}`);
  if (LOCAL_SONGS) {
    try {
      const n = fs.readdirSync(SONGS_DIR).filter(f => f.endsWith('.mp3')).length;
      console.log(`📀 本地音源已启用，命中 ${n} 首`);
    } catch {
      console.log(`📀 本地音源已启用，但 ${SONGS_DIR} 还不存在`);
    }
  }
});

module.exports = { broadcast };
