# Limning

这里是一个音乐电台，主播是一只小猫，陪你听歌，你可以告诉她她叫什么名字，你可以更改她的角色，性格。（ps:我的小猫叫做lim，是周深电台的主播）

她会读你的口味、记得你听过什么、根据你现在在做什么和大致的心情帮你选歌，你也可以设置晨间推送之类的，让歌声加入你的routine。


---

## 致 xjx

生日快乐 🎂

无法见面两年了，思念。聊天的时候，往往被周深的音乐链接，所以规划了这份礼物。

刚刚开始vibe coding的时候就觉得我很需要一个周深的专属电台，因为我听歌相对比较单一，也懒得整理好曲库，索性外包出去让AI根据我的口味、心情、状态帮我选择，这样可能会随机出一些好久没听了但也许曾经很喜欢的歌。用了一阵子也很满意，比如“学习一小时”“做饭”这些不同的场景她会选择不同的歌来陪伴我。因为太想要猫了所以决定先云养，她的形象就定成了一只小猫。因为周深的声音清澈明亮所以小猫叫做limpid。

我把"搭一只属于你自己的 Lim"的能力送给你。框架在这里，但她需要你来告诉她你是谁、你听什么、你想被怎么陪着。参考这个思路，你可以定义自己的歌单，自己的偏好。

开发主要是 Claude 帮我做的，所以技术上遇到什么不顺手的地方它都能帮你调。也欢迎任何问题直接来找我嘿嘿。

希望你玩的开心。

—— 悄悄

---

## 这是什么

一个跑在本地的网页（`localhost:3001`）。打开就能跟 Lim 聊天、让她选歌放歌。背后是：

- **Node.js + Express**：服务器
- **Claude**：Lim 的大脑，通过本地 `claude` CLI 调用（复用你的 Claude Code 订阅，不需要 API key。如果你想换成 DeepSeek / Codex 之类的，改 `lib/claude.js` 一个文件就行）
- **NetEase Cloud Music / QQ 音乐**：曲库 + 播放源（用你自己的会员账号，可以一次性下载下来以后本地听）
- **状态文件 `state.json`**：Lim 的记忆（播放历史、你跟她说过的话、心境）



---

## 你需要先有什么

| | 怎么搞 |
|---|---|
| Node.js v20+ | macOS: `brew install node`；其他系统去 nodejs.org |
| Claude Code | 已经登录过就行 |
| NetEase Cloud Music 账号 | 强烈建议是黑胶会员，普通账号会有歌没版权 |
| QQ 音乐账号（可选） | 绿钻最好。NCM 没版权的歌可以走 QQ |

---

## 第一次启动

### 1. 装依赖

```bash
git clone <仓库地址> ~/limning
cd ~/limning
npm install
```

### 2. 配 cookie

```bash
cp .env.example .env
```

打开 `.env`，按里面的注释填 cookie。最少需要 `NCM_COOKIE`，QQ 是可选。

> **怎么拿 NCM cookie**：浏览器登录 `music.163.com` → F12 打开 DevTools → `Application` 标签 → `Cookies` → `https://music.163.com` → 找到 `MUSIC_U` 那一行 → 复制 `Value` 一整串粘进 `.env`。
>
> Cookie 过几个月会过期，到时候重新拿一次就行。

### 3. 开 NeteaseCloudMusicApi（保持开着）

这个服务负责跟网易云通信，需要常驻：

```bash
# 新开一个终端窗口，跑着不要关
npx NeteaseCloudMusicApi@latest
```

默认监听 `http://localhost:3000`。

### 4. 启动 Lim

回到原终端：

```bash
npm start
```

打开浏览器：`http://localhost:3001`

### 5. 试一下

对她说：

```
今天有点累，给我放点轻的
```

她应该会从曲库里挑几首发回来，自动开始播放。

如果想加新歌：

```
加《大鱼》
```

她会去搜、加进曲库。删歌：`删《大鱼》`。

---

## 把 Lim 变成你的伙伴

Lim 自己的性格在 `prompts/lim-persona.md`——一只高冷三花，说"喵"。这部分可以改可以不改，看你顺手。

**你要做的是告诉她你是谁。** 打开：

- `user/taste.md` — 你的音乐口味
- `user/routines.md` — 你的生活节律

每个文件里都有引导式的留白，写一行 Lim 就懂一行。不需要写满，慢慢加。

她每次开口前都会读这两个文件。

---

## 图片素材

仓库不带任何图片（原作者用的图有版权，没法分发）。`public/index.html` 里保留了三个图片位置，你想用就放对应文件名进去：

| 文件名 | 位置 | 用途 |
|---|---|---|
| `public/assets/shenself-bg.jpg` | 全屏背景 | 默认主题的背景图 |
| `public/assets/bg-warm.jpg` | 全屏背景 | 暖色主题切换后的背景图 |
| `public/assets/lim-cat.jpg` | 头像 | Lim 自己的形象（默认主题） |
| `public/assets/lim-warm.jpg` | 头像 | Lim 自己的形象（暖色主题） |

不放也行，会显示 alt 文本，功能不受影响。

如果你想改文件名或重新设计前端，简单一点也可以直接丢你自己喜欢的背景图给claude code, `public/index.html` 直接改就是。

---

## 曲库说明

仓库里附了一份示例曲库 `songs.json`，275 首（原作者的口味，主要是周深 + 一些声线相近的）。

- 其中 **235 首**是 NetEase 数字 id，会员账号能直接调 CDN 播放
- 其中 **40 首**是 QQ 音乐 mid（字符串 id），需要先用 `npm run download:qq` 下载到 `public/songs/` 才能放（需要 `QQ_COOKIE`）

如果你不喜欢这个曲库，对 Lim 说 `删《歌名》` 一首一首删，再用 `加《歌名》` 加自己的。或者直接清空 `songs.json` 改成 `[]` 重新开始。

---

## 早间推送（可选）

`server.js` 里有一段定时任务，每天 11:00（默认 `Europe/Zurich` 苏黎世时间）Lim 会主动选好几首歌等你。

想改时间或时区：

```js
// server.js 里找 cron.schedule 那一行
cron.schedule('0 11 * * *', () => { ... }, { timezone: 'Europe/Zurich' });
```

第一个参数是 cron 表达式（`分 时 日 月 周`），第二个 `timezone` 改成你的时区，例如 `Asia/Shanghai`、`America/New_York`。

---

## launchd 自启（仅 macOS，可选）

想让 server.js 开机自启 + 异常自动重启，看 `launchd/README.md`。不在 macOS 上跳过这节。

---

## 常见问题

**Q: 加歌报错"没找到《xxx》"？**
A: 先确认 NeteaseCloudMusicApi 那个服务还在跑。其次某些歌可能 NCM 真没有，加歌名 + 歌手试试，或者用 QQ 下载脚本。

**Q: 点播放没声音，控制台报 404？**
A: 这首歌的 url 当前账号拿不到（无版权 / 非会员）。前端会自动跳下一首。如果某首很想听，可以手动下载本地文件放到 `public/songs/{id}.mp3`。

**Q: Lim 回复了奇怪的 JSON / 一直转圈？**
A: 看终端的 `[limning error]` 日志。一般是 `claude` CLI 没登录或者 prompt 超长。`claude` 在终端输入 `claude` 看看交互模式能不能跑就知道。

**Q: cookie 过期了怎么办？**
A: 重新走第 2 步，从浏览器把 `MUSIC_U` 复制粘贴一遍。

**Q: 我能改 Lim 的人设吗？比如改成狗 / 改成 NPC 风格？**
A: 改 `prompts/lim-persona.md`。这是最纯的 prompt，怎么改都行。

---

## 文件结构

```
limning/
├── server.js                Express 服务入口
├── lib/
│   ├── claude.js            调 claude CLI 子进程
│   ├── context.js           拼装给 Lim 的 prompt
│   ├── db.js                state.json 读写
│   └── tts.js               TTS（前端默认关，保留端点）
├── prompts/
│   └── lim-persona.md       Lim 的性格——可以改
├── user/
│   ├── taste.md             你的音乐口味——你写
│   └── routines.md          你的生活节律——你写
├── public/
│   ├── index.html           前端
│   ├── assets/              图片放这里（自己挑）
│   └── songs/               本地音频缓存（不进 git）
├── scripts/
│   ├── download_songs.js    NCM 批量下载
│   ├── download_songs_qq.js QQ 批量下载
│   └── tag_songs.js         用 Claude 给曲库打情绪/能量/主题标签
├── launchd/                 macOS 自启配置
├── songs.json               曲库元数据（275 首示例）
├── state.json               Lim 的记忆（自动生成，不进 git）
└── .env                     你的凭证（从 .env.example 复制后手动填，不进 git）
```

---

## 关于这个项目

仅供个人学习和自用陪伴。不分发任何音频文件。你用自己的会员账号，对版权负责。

代码 MIT，随便改随便用。
