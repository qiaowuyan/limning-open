// 从 QQ 音乐下载歌曲到 public/songs/，并更新 songs.json
// 用法：node download_songs_qq.js
// 已存在的 mp3 / 歌词会自动跳过

const fs   = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

fs.readFileSync('.env', 'utf8').split('\n').forEach(line => {
  const [k, ...v] = line.split('='); if (k) process.env[k.trim()] = v.join('=').trim();
});

const QQ_COOKIE  = process.env.QQ_COOKIE || '';
const QQ_UIN     = process.env.QQ_UIN    || '0';
const CONCURRENCY = 3;
const GAP_MS      = 300;
const SONGS_FILE  = path.join(__dirname, '..', 'songs.json');
const OUT_DIR     = path.join(__dirname, '..', 'public', 'songs');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 40 首：33 QQ 独家 + 6 网易云失败（在 QQ 有）+ 1 单独搜到
const QQ_SONGS = [
  // QQ 独家
  { mid: '0004SGwr3j7Yrv', name: '月弯弯',           artists: ['王晰', '周深'], album: '声入人心 第11期' },
  { mid: '004bCKjj00HjKg', name: '不见就散',         artists: ['李克勤', '周深'], album: '不见就散' },
  { mid: '003qtRbL1hs1kd', name: '那片海',           artists: ['李克勤', '周深'], album: '中国梦之声·我们的歌 第9期' },
  { mid: '000moMkm4HLtME', name: '永恒孤独',         artists: ['周深'], album: '三体 电视剧影视原声带' },
  { mid: '003qYm8S1UPy5H', name: '桂花谣',           artists: ['周深'], album: '长安的荔枝 影视原声带' },
  { mid: '003gG3oH2gKIAF', name: '奉时光予你',       artists: ['周深'], album: '奉时光予你' },
  { mid: '0026YhRj1p6GFt', name: '冰凌花',           artists: ['周深'], album: '异人之下之决战！碧游村 网络剧影视原声专辑' },
  { mid: '001xgLYf1gcdX3', name: '等光来',           artists: ['周深'], album: '等光来' },
  { mid: '001fqYZt4WHHIg', name: '背着山的人',       artists: ['周深'], album: '我的山与海 影视原声带' },
  { mid: '004Ws2fO4HXbKd', name: '扑通扑通',         artists: ['周深'], album: '音乐缘计划2 第6期' },
  { mid: '001yPlwE0XaEGK', name: '心同此愿',         artists: ['周深'], album: '心同此愿' },
  { mid: '003ms8cq2bGiKG', name: 'Crush',            artists: ['周深'], album: '陷入我们的热恋 影视原声带' },
  { mid: '001C8UAi1Tc257', name: '我的对',           artists: ['周深'], album: '刺杀小说家2 电影原声带' },
  { mid: '002WAUDV2CwHe2', name: '生活总该迎着光亮', artists: ['周深'], album: '乔家的儿女 电视剧原声带' },
  { mid: '004czGF42WSgko', name: '花开忘忧',         artists: ['周深'], album: '花开忘忧' },
  { mid: '003PESX73p6nUI', name: '聊聊',             artists: ['周深'], album: '聊聊' },
  { mid: '003QZBL52OKq3G', name: '好风起',           artists: ['周深'], album: '好风起' },
  { mid: '002Od4YI4Y4cC7', name: '热烈盛开',         artists: ['周深'], album: '热烈盛开' },
  { mid: '004VCyBy391azx', name: '吉量',             artists: ['周深'], album: '吉量' },
  { mid: '003aHwoB1aRrsw', name: '想见到气血满满的你', artists: ['周深'], album: '想见到气血满满的你' },
  { mid: '001gC4rn0eaTIA', name: '家乡人',           artists: ['毛不易', '周深'], album: '2023中央广播电视总台元宵晚会' },
  { mid: '002RU1we0BuhyA', name: 'My Only',          artists: ['周深'], album: '开端 电视剧原声带' },
  { mid: '001DOs0n2E7ttc', name: '铃芽之旅',         artists: ['周深'], album: '铃芽之旅' },
  { mid: '000GWH0d0fWCzb', name: '红星闪闪亮',       artists: ['周深'], album: '红星闪闪亮' },
  { mid: '003zysEj2zeF4I', name: '亲爱的旅人啊',     artists: ['周深'], album: '亲爱的旅人啊 (Cover 木村弓)' },
  { mid: '0022lxsJ1BQZGe', name: '沉默的羔羊',       artists: ['周深'], album: '音乐缘计划 第1期' },
  { mid: '001EnuSb0TyScS', name: '颠倒之间',         artists: ['周深'], album: '音乐缘计划 第2期' },
  { mid: '001Ms67n2CZw1q', name: '警报',             artists: ['周深'], album: '反深代词' },
  { mid: '002Xjn9r215ehH', name: '重启',             artists: ['周深'], album: '反深代词' },
  { mid: '0042wBEj27D3zK', name: '缝合',             artists: ['周深'], album: '反深代词' },
  { mid: '0021bfg21IL79p', name: '消夏图',           artists: ['周深'], album: '消夏图' },
  { mid: '003KAMkE38B4i6', name: '空壳',             artists: ['周深'], album: '反深代词' },
  { mid: '001EGnjy1qhO94', name: '没关系',           artists: ['周深'], album: '反深代词' },
  // 网易云失败，QQ 有
  { mid: '000zmMlz1J0bsy', name: '璀璨冒险人',       artists: ['周深'], album: '璀璨冒险人' },
  { mid: '0015sIpZ4CYA8X', name: 'Wala li longla',  artists: ['周深'], album: '反深代词' },
  { mid: '000Im8GK2IurkU', name: '少管我',           artists: ['周深'], album: '反深代词' },
  { mid: '001IbstZ4bqMpD', name: '虚构',             artists: ['周深'], album: '反深代词' },
  { mid: '0047wVWr3JcjfC', name: '记忆商店',         artists: ['周深'], album: '反深代词' },
  { mid: '002qdxkv42Tpzb', name: '请我不改',         artists: ['周深'], album: '反深代词' },
  // 单独搜到
  { mid: '000wXRGx2u2NJ8', name: '云裳羽衣曲',       artists: ['周深'], album: '云裳羽衣曲' },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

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

async function fetchUrl(mid) {
  const body = JSON.stringify({
    req_1: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        filename: ['M800' + mid + mid + '.mp3'],
        guid: '10000', songmid: [mid], songtype: [0],
        uin: QQ_UIN, loginflag: 1, platform: '20'
      }
    },
    loginUin: QQ_UIN,
    comm: { uin: QQ_UIN, format: 'json', ct: 24, cv: 0 }
  });
  const r = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Referer': 'https://y.qq.com/', 'Cookie': QQ_COOKIE },
    body
  });
  const data = await r.json();
  const info = data.req_1.data;
  const purl = info.midurlinfo[0].purl;
  return purl ? info.sip[0] + purl : null;
}

async function fetchLyrics(mid) {
  const r = await fetch(
    `https://i.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${mid}&g_tk=5381&format=json&inCharset=utf8&outCharset=utf-8&nobase64=1`,
    { headers: { Referer: 'https://y.qq.com/' } }
  );
  const data = await r.json();
  const raw = (data.lyric || '') + '\n' + (data.trans || '');
  return parseLrc(raw);
}

async function downloadOne(song) {
  const mp3Path = path.join(OUT_DIR, `${song.mid}.mp3`);
  const lrcPath = path.join(OUT_DIR, `${song.mid}.lrc.json`);
  const haveMp3 = fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1024;
  const haveLrc = fs.existsSync(lrcPath);
  if (haveMp3 && haveLrc) return { status: 'skip' };

  if (!haveMp3) {
    const url = await fetchUrl(song.mid);
    if (!url) return { status: 'no_url' };
    const res = await fetch(url);
    if (!res.ok) return { status: 'fetch_err', code: res.status };
    await pipeline(res.body, fs.createWriteStream(mp3Path));
  }

  if (!haveLrc) {
    const lines = await fetchLyrics(song.mid);
    fs.writeFileSync(lrcPath, JSON.stringify({ lines }, null, 2));
  }

  return { status: 'ok' };
}

async function main() {
  const songs = JSON.parse(fs.readFileSync(SONGS_FILE, 'utf8'));
  const existingIds = new Set(songs.map(s => String(s.id)));
  const newEntries = [];

  const queue = [...QQ_SONGS];
  let ok = 0, skip = 0, fail = 0;

  async function worker() {
    while (queue.length) {
      const song = queue.shift();
      try {
        const result = await downloadOne(song);
        if (result.status === 'skip') {
          console.log(`  ⏭  ${song.name}`);
          skip++;
        } else if (result.status === 'ok') {
          console.log(`  ✓  ${song.name}`);
          ok++;
          if (!existingIds.has(song.mid)) {
            newEntries.push({
              id: song.mid,
              name: song.name,
              artists: song.artists,
              album: song.album,
              duration: 0,
              pop: 80,
              year: null,
              alias: []
            });
            existingIds.add(song.mid);
          }
        } else {
          console.log(`  ✗  ${song.name} (${result.status})`);
          fail++;
        }
      } catch (e) {
        console.log(`  ✗  ${song.name} (${e.message})`);
        fail++;
      }
      await sleep(GAP_MS);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  if (newEntries.length) {
    songs.push(...newEntries);
    fs.writeFileSync(SONGS_FILE, JSON.stringify(songs, null, 2));
    console.log(`\nsongs.json 新增 ${newEntries.length} 首`);
  }
  console.log(`完成：${ok} 下载，${skip} 跳过，${fail} 失败`);
}

main().catch(console.error);
