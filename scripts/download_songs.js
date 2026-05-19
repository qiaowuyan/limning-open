// 一次性 / 增量下载：把 songs.json 里的歌从网易云拉到 public/songs/
// 用法：node download_songs.js
// 已存在的 mp3 / 歌词缓存会自动跳过，所以加新歌后再跑一次即可。

const fs   = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

require('fs').readFileSync('.env','utf8').split('\n').forEach(line => {
  const [k,...v] = line.split('='); if (k) process.env[k.trim()] = v.join('=').trim();
});
const NCM_API    = process.env.NCM_API    || 'http://localhost:3000';
const NCM_COOKIE = process.env.NCM_COOKIE || '';
const LEVEL      = 'exhigh';
const CONCURRENCY = 3;
const GAP_MS      = 200;

const SONGS_FILE = path.join(__dirname, '..', 'songs.json');
const OUT_DIR    = path.join(__dirname, '..', 'public', 'songs');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SKIP_LRC = /^(暂无歌词|作词|作曲|编曲|制作|出品|发行|混音|录音|母带)/;
function parseLrc(raw) {
  const lines = [];
  for (const row of (raw || '').split('\n')) {
    const m = row.match(/^\[(\d+):(\d+[.,]\d+)\](.*)/);
    if (!m) continue;
    const time = parseInt(m[1]) * 60 + parseFloat(m[2].replace(',', '.'));
    const text = m[3].trim();
    if (text && !SKIP_LRC.test(text)) lines.push({ time, text });
  }
  return lines;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchUrl(id) {
  const cookie = encodeURIComponent(NCM_COOKIE);
  const r = await fetch(`${NCM_API}/song/url/v1?id=${id}&level=${LEVEL}&cookie=${cookie}`);
  const data = await r.json();
  const hit = data?.data?.[0];
  if (!hit?.url || String(hit.id) !== String(id)) return null;
  return hit.url;
}

async function fetchLyrics(id) {
  const r = await fetch(`${NCM_API}/lyric?id=${id}`);
  const data = await r.json();
  return parseLrc(data?.lrc?.lyric);
}

async function downloadOne(song) {
  const mp3Path = path.join(OUT_DIR, `${song.id}.mp3`);
  const lrcPath = path.join(OUT_DIR, `${song.id}.lrc.json`);
  const haveMp3 = fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1024;
  const haveLrc = fs.existsSync(lrcPath);
  if (haveMp3 && haveLrc) return { status: 'skip' };

  if (!haveMp3) {
    const url = await fetchUrl(song.id);
    if (!url) return { status: 'fail', reason: '无播放链接（可能下架/版权）' };
    const r = await fetch(url);
    if (!r.ok) return { status: 'fail', reason: `下载失败 HTTP ${r.status}` };
    const tmp = mp3Path + '.tmp';
    await pipeline(r.body, fs.createWriteStream(tmp));
    fs.renameSync(tmp, mp3Path);
  }

  if (!haveLrc) {
    const lines = await fetchLyrics(song.id);
    fs.writeFileSync(lrcPath, JSON.stringify({ lines }), 'utf8');
  }

  return { status: 'ok' };
}

async function worker(queue, results) {
  while (queue.length) {
    const song = queue.shift();
    try {
      const r = await downloadOne(song);
      results.push({ song, ...r });
      const tag = r.status === 'ok' ? '✓' : r.status === 'skip' ? '·' : '✗';
      const note = r.reason ? `  (${r.reason})` : '';
      console.log(`${tag} ${song.id}  ${song.name}${note}`);
    } catch (err) {
      results.push({ song, status: 'fail', reason: err.message });
      console.log(`✗ ${song.id}  ${song.name}  (${err.message})`);
    }
    await sleep(GAP_MS);
  }
}

(async () => {
  const songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));
  console.log(`共 ${songs.length} 首，输出目录 ${OUT_DIR}`);
  console.log(`音质 ${LEVEL}，并发 ${CONCURRENCY}\n`);

  const queue   = [...songs];
  const results = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue, results)));

  const ok   = results.filter(r => r.status === 'ok').length;
  const skip = results.filter(r => r.status === 'skip').length;
  const fail = results.filter(r => r.status === 'fail');

  console.log(`\n────────`);
  console.log(`成功 ${ok} / 跳过 ${skip} / 失败 ${fail.length}`);
  if (fail.length) {
    console.log(`\n失败明细：`);
    for (const f of fail) console.log(`  ${f.song.id}  ${f.song.name}  — ${f.reason}`);
  }
})();
