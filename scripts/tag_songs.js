// 给 songs.json 里的歌曲批量打标签
// 用法：node tag_songs.js
// 已有 tags 的歌自动跳过，可以反复跑（增量模式）

const fs      = require('fs');
const path    = require('path');
const { spawnSync } = require('child_process');

const SONGS_FILE = path.join(__dirname, '..', 'songs.json');
const SONGS_DIR  = path.join(__dirname, '..', 'public', 'songs');
const BATCH_SIZE = 15;
const GAP_MS     = 500;

// ── 从元数据自动判断 type 和 collab ──────────────────────────────────
function autoType(song) {
  const name  = (song.name  || '').toLowerCase();
  const album = (song.album || '').toLowerCase();
  if (name.includes('live') || name.includes('现场') ||
      album.includes('演唱会') || /第\d+期/.test(album) ||
      album.includes('晚会') || album.includes('live')) return 'live';
  if (album.includes('电视剧') || album.includes('电影') ||
      album.includes('影视')   || album.includes('网络剧') ||
      album.includes('原声')   || album.includes('soundtrack')) return 'ost';
  return 'studio';
}

function autoCollab(song) {
  const artists = song.artists || [];
  return artists.length > 1 ? 'duet' : 'solo';
}

// ── 读歌词 ────────────────────────────────────────────────────────────
function readLyrics(id, maxLines = 30) {
  const p = path.join(SONGS_DIR, `${id}.lrc.json`);
  if (!fs.existsSync(p)) return '';
  try {
    const { lines } = JSON.parse(fs.readFileSync(p, 'utf8'));
    return (lines || []).slice(0, maxLines).map(l => l.text).join(' / ');
  } catch { return ''; }
}

// ── 系统 prompt ───────────────────────────────────────────────────────
const SYSTEM = `你是一个专业的中文音乐标注专家，熟悉周深的所有作品。
为给定歌曲生成标签。严格使用以下固定词汇表，不得使用其他值。

字段规则：
- mood（必填，单选）: tender | longing | melancholy | healing | hopeful | nostalgic | solemn | playful
- energy（必填，单选）: low | mid | high
- theme（必填，单选，或两个值用+连接）: love | self | farewell | homeland | nature | wuxia | life | journey
- scene（选填，无明显场景则省略）: night | rain | morning | commute
- motif（选填，意象不突出则省略）: sea | star | mountain | city

输出格式：JSON 数组，每个元素 {"id":"...","mood":"...","energy":"...","theme":"...","scene":"...","motif":"..."}
只输出 JSON，不加任何解释。省略的字段直接不包含。`;

// ── 单批打标签 ────────────────────────────────────────────────────────
function tagBatch(batch) {
  const input = batch.map(s => ({
    id:     String(s.id),
    name:   s.name,
    album:  s.album || '',
    lyrics: readLyrics(String(s.id))
  }));

  const prompt = SYSTEM + '\n\n' + JSON.stringify(input, null, 0);
  const result = spawnSync('claude', ['--print', '--output-format', 'json'], {
    input:    prompt,
    encoding: 'utf8',
    timeout:  120000,
    maxBuffer: 4 * 1024 * 1024,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('claude exited ' + result.status + '\n' + result.stderr);

  // --output-format json 把实际文本放在 outer.result
  let raw = result.stdout;
  try { raw = JSON.parse(result.stdout).result ?? raw; } catch {}

  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) throw new Error('模型输出无法解析：' + raw.slice(0, 200));
  return JSON.parse(match[0]);
}

// ── 主流程 ────────────────────────────────────────────────────────────
function main() {
  const songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));

  // 先补 type/collab（元数据推断，全量覆盖）
  let autoUpdated = 0;
  for (const s of songs) {
    const t = autoType(s);
    const c = autoCollab(s);
    if (s.type !== t || s.collab !== c) {
      s.type   = t;
      s.collab = c;
      autoUpdated++;
    }
  }
  console.log(`type/collab 自动更新：${autoUpdated} 首`);

  // 找出需要 AI 打标签的歌（没有 mood 字段的）
  const needTag = songs.filter(s => !s.mood);
  console.log(`需要 AI 打标签：${needTag.length} 首`);

  if (needTag.length === 0) {
    console.log('全部已标注，写回 songs.json');
    fs.writeFileSync(SONGS_FILE, JSON.stringify(songs, null, 2));
    return;
  }

  // 分批处理
  let done = 0, failed = 0;
  for (let i = 0; i < needTag.length; i += BATCH_SIZE) {
    const batch = needTag.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(needTag.length / BATCH_SIZE);
    process.stdout.write(`  批次 ${batchNum}/${totalBatches}（${batch.map(s=>s.name).join('、').slice(0,40)}…）`);

    try {
      const results = tagBatch(batch);
      // 按 id 写回
      const byId = Object.fromEntries(results.map(r => [r.id, r]));
      for (const s of batch) {
        const r = byId[String(s.id)];
        if (r) {
          s.mood   = r.mood   || undefined;
          s.energy = r.energy || undefined;
          s.theme  = r.theme  || undefined;
          if (r.scene)  s.scene  = r.scene;
          if (r.motif)  s.motif  = r.motif;
          done++;
        }
      }
      console.log(` ✓ ${results.length} 首`);
    } catch (e) {
      console.log(` ✗ ${e.message}`);
      failed += batch.length;
    }

    // 每批完成后写回，防止中断丢失进度
    fs.writeFileSync(SONGS_FILE, JSON.stringify(songs, null, 2));
    if (i + BATCH_SIZE < needTag.length) { const t = Date.now() + GAP_MS; while(Date.now() < t); }
  }

  console.log(`\n完成：${done} 首标注，${failed} 首失败`);
  console.log(`type/collab 自动更新：${autoUpdated} 首`);
}

main();
