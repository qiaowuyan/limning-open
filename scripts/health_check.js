#!/usr/bin/env node
// Lim 健康检查：launchd 每 5 分钟跑一次
// 监控 A=crash loop（30 分钟内 pid 变化 ≥ 2 次）
// 监控 B=service hang（curl /health 超时或非 200）
// Mac 系统通知（osascript），同类故障 1 小时内不重复推

const { execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const SERVICE_LABEL = 'com.limning.server';
const HEALTH_URL = 'http://localhost:3001/health';
const HEALTH_TIMEOUT_MS = 10000;

const ROOT = path.resolve(__dirname, '..');
const STATE_FILE = path.join(ROOT, '.health_state.json');
const LOG_FILE = path.join(ROOT, 'logs', 'health_check.log');

const DEDUP_WINDOW_SEC = 3600;
const CRASH_LOOP_WINDOW_SEC = 1800;
const CRASH_LOOP_THRESHOLD = 2;
const PID_HISTORY_KEEP_SEC = 3600;

function log(line) {
  const stamp = new Date().toISOString();
  fs.appendFileSync(LOG_FILE, `[${stamp}] ${line}\n`);
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return { pid_history: [], last_alerts: {} };
  }
}

function saveState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function notify(title, message) {
  const t = String(title).replace(/"/g, '\\"');
  const m = String(message).replace(/"/g, '\\"');
  try {
    execSync(`osascript -e 'display notification "${m}" with title "${t}"'`);
    log(`notified: ${title} | ${message}`);
  } catch (e) {
    log(`notify failed: ${e.message}`);
  }
}

function shouldAlert(state, key) {
  const last = state.last_alerts?.[key] || 0;
  const now = Math.floor(Date.now() / 1000);
  return now - last > DEDUP_WINDOW_SEC;
}

function recordAlert(state, key) {
  state.last_alerts = state.last_alerts || {};
  state.last_alerts[key] = Math.floor(Date.now() / 1000);
}

function getServicePid() {
  try {
    const out = execSync(`launchctl list | grep ${SERVICE_LABEL}`, { encoding: 'utf8' });
    const line = out.split('\n').filter(Boolean)[0];
    if (!line) return null;
    const fields = line.split(/\s+/);
    const pidStr = fields[0];
    if (!pidStr || pidStr === '-') return null;
    const pid = parseInt(pidStr, 10);
    return Number.isFinite(pid) ? pid : null;
  } catch {
    return null;
  }
}

function fetchHealth() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: HEALTH_TIMEOUT_MS }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', (e) => resolve({ error: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
  });
}

async function main() {
  const state = loadState();
  const now = Math.floor(Date.now() / 1000);

  const pid = getServicePid();
  if (pid === null) {
    log('service not registered or has no pid');
    if (shouldAlert(state, 'not_registered')) {
      notify('Lim 异常', `${SERVICE_LABEL} 未注册或没有运行 pid，看 launchctl list`);
      recordAlert(state, 'not_registered');
    }
    saveState(state);
    return;
  }

  state.pid_history = (state.pid_history || []).filter((e) => now - e.ts < PID_HISTORY_KEEP_SEC);
  const last = state.pid_history.at(-1);
  if (!last || last.pid !== pid) {
    state.pid_history.push({ pid, ts: now });
  }

  const recent = state.pid_history.filter((e) => now - e.ts < CRASH_LOOP_WINDOW_SEC);
  const distinctPids = new Set(recent.map((e) => e.pid)).size;
  const restarts = Math.max(0, distinctPids - 1);
  if (restarts >= CRASH_LOOP_THRESHOLD) {
    log(`crash loop: ${distinctPids} distinct pids in last ${CRASH_LOOP_WINDOW_SEC}s`);
    if (shouldAlert(state, 'crash_loop')) {
      notify('Lim 异常', `Lim 在反复崩溃（30 分钟内重启 ${restarts} 次），看 launchd_stderr.log`);
      recordAlert(state, 'crash_loop');
    }
  }

  const health = await fetchHealth();
  if (health.error || health.status !== 200) {
    const reason = health.error || `HTTP ${health.status}`;
    log(`health failed pid=${pid} reason=${reason}`);
    if (shouldAlert(state, 'service_hang')) {
      notify('Lim 异常', `Lim 进程活着但 /health 不响应（${reason}）`);
      recordAlert(state, 'service_hang');
    }
  } else {
    log(`ok pid=${pid} ${(health.body || '').replace(/\s+/g, ' ').slice(0, 200)}`);
  }

  saveState(state);
}

main().catch((e) => {
  log(`fatal: ${e.stack || e.message}`);
});
