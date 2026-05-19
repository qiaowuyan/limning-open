# Limning / Lim launchd 服务维护手册

让 `server.js` 后台常驻、开机自启、关 terminal 不影响。仅 macOS。

服务名：`com.limning.server`
plist 源文件：`limning/launchd/com.limning.server.plist`
安装位置：`~/Library/LaunchAgents/com.limning.server.plist`

---

## ⚠️ 用之前必须改两处

两个 plist 文件里有占位符，**load 之前先全局替换**：

| 占位符 | 替换成 |
|---|---|
| `__INSTALL_PATH__` | 你的 limning 父目录绝对路径，例如 `/Users/你的用户名/code`（不含 limning 本身） |
| `__YOUR_TIMEZONE__` | 你的时区，例如 `Asia/Shanghai`、`America/New_York`、`Europe/London` |

一行命令搞定（在 `limning/` 根目录下跑）：

```bash
# 把 INSTALL=... 改成你 limning 的父目录绝对路径
INSTALL=$HOME/code  TZ=Asia/Shanghai
sed -i.bak "s|__INSTALL_PATH__|$INSTALL|g; s|__YOUR_TIMEZONE__|$TZ|g" launchd/*.plist
```

替换完检查一下：

```bash
grep -E "__INSTALL|__YOUR" launchd/*.plist   # 应该没输出
```

下面的命令示例里 `__INSTALL_PATH__/limning` 也是占位——你看到那个就替换成你实际的绝对路径。

---

## 启动时机

| 场景 | 行为 |
|---|---|
| 执行 `launchctl load` | 立即启动一次 |
| Mac 重启后用户登录 | 自动启动（user agent 在登录后由 launchd 加载） |
| `node server.js` 进程异常退出 | 立即拉起（ThrottleInterval=10，最快 10 秒一次重启） |
| Mac 睡眠/唤醒 | 不重启（进程在睡眠期间继续保持） |
| 11:00 早间推送 | 跟 launchd 无关，是 `server.js` 内的 `node-cron` 触发 |

---

## 首次切换上线

**前提**：当前如果有手动跑的 `node server.js`（terminal 里 `npm start` 起的），先 kill 释放 3001 端口。

```bash
# 1. 找到并停掉手动进程
ps -ef | grep "node server.js" | grep -v grep
kill <pid>

# 2. 安装 plist
cp __INSTALL_PATH__/limning/launchd/com.limning.server.plist ~/Library/LaunchAgents/

# 3. 加载（立即启动 + 开机自启）
launchctl load ~/Library/LaunchAgents/com.limning.server.plist

# 4. 验证
launchctl list | grep limning          # 看到 <pid> <last_exit_code> com.limning.server
lsof -i :3001 -P -n | grep LISTEN          # node 监听 3001
tail -20 __INSTALL_PATH__/limning/logs/launchd_stdout.log
```

`launchctl list` 第二列是上次退出码，0 = 正常，非 0 = 上次崩过（可能正在被 KeepAlive 重新拉起）。

---

## 日常启停

```bash
# 临时停（不再自动拉起，但 plist 还装着——下次 Mac 重启仍会启动）
launchctl unload ~/Library/LaunchAgents/com.limning.server.plist

# 重新启动
launchctl load ~/Library/LaunchAgents/com.limning.server.plist

# 永久卸载（彻底取消开机自启）
launchctl unload ~/Library/LaunchAgents/com.limning.server.plist
rm ~/Library/LaunchAgents/com.limning.server.plist
```

---

## 修改 plist 后重新生效

`launchd` 启动时读一次 plist，之后修改源文件**不会**自动生效，必须 unload→cp→load 三步。

```bash
launchctl unload ~/Library/LaunchAgents/com.limning.server.plist
cp __INSTALL_PATH__/limning/launchd/com.limning.server.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.limning.server.plist
```

---

## 看日志和状态

```bash
# launchd 注册状态
launchctl list | grep limning

# server.js 自己的输出
tail -f __INSTALL_PATH__/limning/logs/launchd_stdout.log

# server.js 报错（崩溃/异常都在这里）
tail -f __INSTALL_PATH__/limning/logs/launchd_stderr.log

# 当前实际进程
ps -ef | grep "node server.js" | grep -v grep

# 端口占用情况
lsof -i :3001 -P -n
```

---

## 排错

### 启动后立即又退出（list 里 pid 不断变化）

`stderr.log` 看错误。常见：

- 端口 3001 已被占用 → 先 `lsof -i :3001` 找到占用进程 kill
- node 路径错 → plist 里写死了 `/opt/homebrew/bin/node`，homebrew 升级到新路径会失效，这时 `which node` 看实际路径并改 plist
- `.env` 文件丢了或权限错 → server.js 启动时手写读 `.env`，文件不存在不会崩但 NCM_COOKIE 这些会空（local 模式无所谓）

### 网页 /api/chat 没反应，stderr 反复报 `spawnSync claude ENOENT`

`claude.js` 用 `spawnSync('claude', ...)` 调起 Claude Code CLI，没写绝对路径，依赖 `PATH` 找到 `claude` 二进制。

launchd 启动进程时的 `PATH` 跟 terminal 不一样——terminal 里有 `~/.zshrc` 加上的 `~/.local/bin` 等，launchd 没有。所以 terminal 里 `which claude` 能找到，launchd 跑就 ENOENT。

修法：

```bash
# 1. 找 claude 二进制实际路径
which claude
# 比如 ~/.local/bin/claude

# 2. 把它的目录加到 plist 的 PATH 最前面
# 编辑 limning/launchd/com.limning.server.plist 中 EnvironmentVariables.PATH

# 3. unload → cp → load 才生效
launchctl unload ~/Library/LaunchAgents/com.limning.server.plist
cp __INSTALL_PATH__/limning/launchd/com.limning.server.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.limning.server.plist

# 4. 验证
curl -s -X POST http://localhost:3001/api/chat -H "Content-Type: application/json" -d '{"message":"在吗"}'
```

**同类隐患**：任何在 server.js 里通过命令名（不带绝对路径）调起的子进程都可能踩同一个坑。如果以后引入新工具（如 `ffmpeg`、`yt-dlp`），要么把它的目录加进 plist PATH，要么在代码里用 `/opt/homebrew/bin/ffmpeg` 这种绝对路径调起。

**给朋友的开源版**：要在 README 提示"如果 claude 不在标准路径，要改 plist 的 PATH"。

### 定时推送时间不对

确认 plist 里 `TZ=Europe/Zurich`。改完后必须 unload → cp → load 才生效。

### 修改了 server.js 代码

`launchd` 不会自动重启进程读取新代码。手动重启：

```bash
launchctl kickstart -k gui/$(id -u)/com.limning.server
```

`-k` 表示先 kill 再 start。`gui/$(id -u)/` 是当前登录用户的 launchd domain。

---

## 文件位置速查

| 用途 | 路径 |
|---|---|
| plist 源（跟仓库走） | `limning/launchd/com.limning.server.plist` |
| plist 安装位置 | `~/Library/LaunchAgents/com.limning.server.plist` |
| stdout 日志 | `limning/logs/launchd_stdout.log` |
| stderr 日志 | `limning/logs/launchd_stderr.log` |
| 工作目录 | `__INSTALL_PATH__/limning` |

---

# 健康监控（com.limning.health-check）

每 5 分钟跑一次 `scripts/health_check.js`，监控两类故障：

- **A. Crash loop**：30 分钟内 server.js 的 pid 变化 ≥ 2 次（KeepAlive 反复拉起）
- **B. Service hang**：launchd 显示进程在跑，但 curl `/health` 超时（10s）或非 200

任一条触发就通过 `osascript` 推 Mac 系统通知。同类故障 1 小时内不重复推（避免轰炸）。

## 切换上线

依赖 `com.limning.server` 已经先装好。

```bash
# 1. 安装健康检查 plist
cp __INSTALL_PATH__/limning/launchd/com.limning.health-check.plist ~/Library/LaunchAgents/

# 2. 加载
launchctl load ~/Library/LaunchAgents/com.limning.health-check.plist

# 3. 立即触发一次（验证脚本本身能跑通）
launchctl kickstart -k gui/$(id -u)/com.limning.health-check
sleep 2
tail -10 __INSTALL_PATH__/limning/logs/health_check.log
```

正常情况看到一行：
```
[2026-04-30T...] ok pid=<n> {"ok":true,"pid":<n>,"uptime_sec":...}
```

## 测试通知能弹出来（手动制造一次故障）

```bash
# 方法一：直接 kill server.js，触发 crash loop（KeepAlive 会立刻拉起，连续两次 kill 间隔短一点能制造重启）
ps -ef | grep "node server.js" | grep -v grep
kill <pid>; sleep 12; kill <new_pid>
# 等下次 health check 跑（≤ 5 分钟），应该看到通知

# 方法二：直接跑一次 health_check.js 看是否报错
node __INSTALL_PATH__/limning/scripts/health_check.js
tail -5 __INSTALL_PATH__/limning/logs/health_check.log
```

## 关掉通知不打扰

```bash
launchctl unload ~/Library/LaunchAgents/com.limning.health-check.plist
```

## 调参

打开 `scripts/health_check.js` 改顶部的常量：

| 常量 | 默认 | 含义 |
|---|---|---|
| `HEALTH_TIMEOUT_MS` | 10000 | curl /health 超时 |
| `DEDUP_WINDOW_SEC` | 3600 | 同类告警去重窗口（秒） |
| `CRASH_LOOP_WINDOW_SEC` | 1800 | crash loop 观测窗口（秒） |
| `CRASH_LOOP_THRESHOLD` | 2 | 窗口内 pid 变化次数阈值 |

改 plist 里的 `StartInterval` 调整检查频率（默认 300 秒 = 5 分钟）。改完都要 unload → cp → load 才生效。

## 状态文件

`limning/.health_state.json` 记录历次 pid 观测和告警时间戳。可以删（脚本会自动重建）。

```json
{
  "pid_history": [{"pid": 12345, "ts": 1716789012}],
  "last_alerts": { "crash_loop": 0, "service_hang": 0 }
}
```

## 文件位置速查（监控）

| 用途 | 路径 |
|---|---|
| 健康检查脚本 | `limning/scripts/health_check.js` |
| plist 源 | `limning/launchd/com.limning.health-check.plist` |
| plist 安装位置 | `~/Library/LaunchAgents/com.limning.health-check.plist` |
| 检查脚本日志 | `limning/logs/health_check.log` |
| launchd stdout | `limning/logs/launchd_health_stdout.log` |
| launchd stderr | `limning/logs/launchd_health_stderr.log` |
| 状态文件 | `limning/.health_state.json` |
