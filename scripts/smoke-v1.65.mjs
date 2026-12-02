#!/usr/bin/env node
/**
 * V1.65 冒烟测试（零依赖）
 *   node scripts/smoke-v1.65.mjs
 * 使用临时数据目录（NEWROCK_DATA_DIR），全程不触碰生产 data/ 下的数据库。
 * 覆盖：V1.64 全部基线 + V1.65 vendor 公共静态、版本备注编辑、文案口径。
 * V1.68：后端删除「功能权限 / 项目只读授权 / 用量看板」——移除相关断言，新增已删接口 404 与旧格式备份兼容断言。
 * V1.69：后端删除回收站（软删 → 物理删除 + 级联）——移除回收站断言，新增 6 接口 404、物理删除/级联/无孤儿与旧备份软删字段兼容断言。
 * V1.70：删除审计日志 / 评测 / 对话 / 模板 / 语境等 16 条遗留接口，模型中心仅 DeepSeek——移除审计/评测/对话断言，新增已删接口 404、DeepSeek 约束与旧备份 audit_logs 跳过断言。
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const TMP_ROOT = path.join(ROOT, 'data', 'tmp');
// v1.65.1：版本断言改为读 package.json，避免每次升版都改测试
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const HOST = '127.0.0.1';
let pass = 0;
let fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass += 1; console.log('PASS ' + name); return true; }
  fail += 1;
  failures.push(name + (extra ? ' :: ' + String(extra).slice(0, 300) : ''));
  console.log('FAIL ' + name + (extra ? ' :: ' + String(extra).slice(0, 300) : ''));
  return false;
}
function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function freePort() {
  return new Promise(function (resolve, reject) {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, HOST, function () {
      const port = srv.address().port;
      srv.close(function () { resolve(port); });
    });
  });
}

function startServer(opts) {
  const dataDir = path.join(TMP_ROOT, 'smoke165-' + STAMP + '-' + opts.tag);
  fs.mkdirSync(dataDir, { recursive: true });
  const env = Object.assign({}, process.env, {
    PORT: String(opts.port),
    NEWROCK_DATA_DIR: dataDir,
    LAN_ACCESS: opts.lan ? 'true' : 'false',
    ALLOW_SELF_REGISTER: '',
  });
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: env, stdio: 'ignore', windowsHide: true });
  return { child: child, dataDir: dataDir, base: 'http://' + HOST + ':' + opts.port };
}

async function waitHealth(base, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 20000);
  while (Date.now() < deadline) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return true;
    } catch (e) { /* not ready */ }
    await sleep(250);
  }
  return false;
}

function stopServer(server) {
  return new Promise(function (resolve) {
    if (!server || !server.child || server.child.killed) { resolve(); return; }
    const timer = setTimeout(resolve, 4000);
    server.child.once('exit', function () { clearTimeout(timer); resolve(); });
    try { server.child.kill(); } catch (e) { clearTimeout(timer); resolve(); }
  });
}

function rawGet(port, urlPath, hostHeader, extraHeaders) {
  return new Promise(function (resolve, reject) {
    const headers = Object.assign({ Host: hostHeader }, extraHeaders || {});
    const req = http.request({ host: HOST, port: port, path: urlPath, method: 'GET', headers: headers }, function (res) {
      let data = '';
      res.on('data', function (c) { data += c; });
      res.on('end', function () { resolve({ status: res.statusCode, body: data }); });
    });
    req.on('error', reject);
    req.end();
  });
}

function makeClient(port) {
  const base = 'http://' + HOST + ':' + port;
  async function request(urlPath, options) {
    const opts = options || {};
    const headers = Object.assign({}, opts.headers || {});
    if (opts.cookie) headers.Cookie = opts.cookie;
    let body;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const res = await fetch(base + urlPath, { method: opts.method || 'GET', headers: headers, body: body });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = text; }
    const rawCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
    const cookie = rawCookies.map(function (c) { return c.split(';')[0]; }).join('; ');
    return { status: res.status, body: json, cookie: cookie, setCookie: rawCookies };
  }
  return { request: request, base: base, port: port };
}

/** V1.72：知识库播种——一个文件一条（POST /api/kb/import） */
function kbImport(client, cookie, projectId, fileName, text) {
  return client.request('/api/kb/import', { method: 'POST', cookie: cookie, body: { project_id: projectId, file_name: fileName, text: text } });
}

async function login(client, username, password, remember) {
  const res = await client.request('/api/auth/login', { method: 'POST', body: { username: username, password: password, remember: remember === true } });
  return { status: res.status, body: res.body, cookie: res.cookie, setCookie: res.setCookie };
}

const servers = [];
async function main() {
  try { fs.mkdirSync(TMP_ROOT, { recursive: true }); } catch (e) { /* ignore */ }

  // ---------- 1) 本机模式基线 ----------
  const localPort = await freePort();
  const local = startServer({ tag: 'local', port: localPort, lan: false });
  servers.push(local);
  ok('本地模式启动', await waitHealth(local.base));
  const c0 = makeClient(localPort);
  const health0 = await c0.request('/api/health');
  ok('健康检查 200 / 版本 ' + PKG_VERSION, health0.status === 200 && health0.body.version === PKG_VERSION, JSON.stringify(health0.body));
  ok('本机模式：私有 Host 被拒', (await rawGet(localPort, '/api/health', '192.168.1.9:' + localPort)).status === 403);
  ok('本机模式：恶意 Host 被拒', (await rawGet(localPort, '/api/health', 'evil.example.com')).status === 403);
  const cfg0 = await c0.request('/api/auth/config');
  ok('auth/config 返回版本且不再下发文件上限', cfg0.status === 200 && cfg0.body.data.version === PKG_VERSION && cfg0.body.data.kb_max_file_mb === undefined, JSON.stringify(cfg0.body));

  // ---------- 2) 局域网模式基线 ----------
  const lanPort = await freePort();
  const lan = startServer({ tag: 'lan', port: lanPort, lan: true });
  servers.push(lan);
  ok('局域网模式启动', await waitHealth(lan.base));
  const c = makeClient(lanPort);
  ok('局域网：私有 Host 放行', (await rawGet(lanPort, '/api/health', '192.168.1.9:' + lanPort)).status === 200);
  ok('局域网：恶意 Host 仍 403', (await rawGet(lanPort, '/api/health', 'evil.example.com')).status === 403);
  ok('V1.73 auth/config 不再下发注册开关', (await c.request('/api/auth/config')).body.data.register_enabled === undefined);

  // ---------- 3) 登录与基础数据 ----------
  const plainLogin = await login(c, 'admin', 'newrock123');
  ok('管理员登录', plainLogin.status === 200, JSON.stringify(plainLogin.body));
  ok('V1.66 登录响应不再返回 need_change_password', plainLogin.body.user && plainLogin.body.user.need_change_password === undefined, JSON.stringify(plainLogin.body.user));
  const cookieExpiry = function (list) {
    for (const item of list || []) {
      const m = /Expires=([^;]+)/i.exec(item);
      if (m) return Date.parse(m[1]);
    }
    return NaN;
  };
  const plainExpiry = cookieExpiry(plainLogin.setCookie);
  ok('V1.66 未勾选记住我：会话 Cookie 约 2 小时', Math.abs(plainExpiry - (Date.now() + 2 * 3600 * 1000)) < 10 * 60 * 1000, String(plainLogin.setCookie));
  const rememberLogin = await login(c, 'admin', 'newrock123', true);
  const rememberExpiry = cookieExpiry(rememberLogin.setCookie);
  ok('V1.66 勾选记住我：会话 Cookie 约 30 天', rememberLogin.status === 200 && Math.abs(rememberExpiry - (Date.now() + 30 * 24 * 3600 * 1000)) < 24 * 3600 * 1000, JSON.stringify(rememberLogin.setCookie));
  const rememberMe = await c.request('/api/auth/me', { cookie: rememberLogin.cookie });
  ok('V1.66 记住我会话可用且无改密标记', rememberMe.status === 200 && rememberMe.body.user.need_change_password === undefined, JSON.stringify(rememberMe.body));
  const adminLogin = await login(c, 'admin', 'newrock123');
  const adminCookie = adminLogin.cookie;
  const me = await c.request('/api/auth/me', { cookie: adminCookie });
  ok('me 返回超管权限', me.status === 200 && me.body.user.role === 'superadmin');
  ok('V1.74 me 不再返回 trial_count/trial_limit', me.body.user.trial_count === undefined && me.body.user.trial_limit === undefined, JSON.stringify(me.body.user));

  // ---------- 3.5) V1.68：已删除接口必须 404（登录后按注册方法逐个请求） ----------
  const removedFeatureApis = [
    { method: 'GET', path: '/api/admin/features' },
    { method: 'POST', path: '/api/admin/features/matrix', body: {} },
    { method: 'POST', path: '/api/admin/users/features', body: {} },
    { method: 'GET', path: '/api/projects/grants' },
    { method: 'POST', path: '/api/projects/grants/save', body: {} },
    { method: 'GET', path: '/api/admin/usage/summary' },
    { method: 'GET', path: '/api/admin/usage/export?days=7' },
  ];
  for (const removedApi of removedFeatureApis) {
    const res = await c.request(removedApi.path, { method: removedApi.method, cookie: adminCookie, body: removedApi.body });
    ok('V1.68 已删除接口 ' + removedApi.method + ' ' + removedApi.path + ' 返回 404', res.status === 404 && !!res.body && typeof res.body === 'object' && !!res.body.error, JSON.stringify({ status: res.status, body: res.body }));
  }
  const removedUsageSettingsGet = await c.request('/api/admin/usage/settings', { cookie: adminCookie });
  const removedUsageSettingsPost = await c.request('/api/admin/usage/settings', { method: 'POST', cookie: adminCookie, body: {} });
  ok('V1.68 已删除接口 GET|POST /api/admin/usage/settings 返回 404', removedUsageSettingsGet.status === 404 && removedUsageSettingsPost.status === 404
    && !!removedUsageSettingsGet.body && !!removedUsageSettingsGet.body.error && !!removedUsageSettingsPost.body && !!removedUsageSettingsPost.body.error,
    JSON.stringify({ get: removedUsageSettingsGet, post: removedUsageSettingsPost }).slice(0, 300));
  const meNoFeatures = await c.request('/api/auth/me', { cookie: adminCookie });
  ok('V1.68 登录/me 不再返回 features/overrides', meNoFeatures.status === 200 && meNoFeatures.body.user.features === undefined && meNoFeatures.body.user.overrides === undefined, JSON.stringify(meNoFeatures.body.user));

  // ---------- 3.6) V1.69：已删除回收站接口必须 404 ----------
  const removedRecycleApis = [
    { method: 'GET', path: '/api/recycle/list' },
    { method: 'POST', path: '/api/recycle/restore', body: {} },
    { method: 'POST', path: '/api/recycle/purge', body: {} },
    { method: 'POST', path: '/api/recycle/purge-batch', body: {} },
    { method: 'GET', path: '/api/admin/recycle/settings' },
    { method: 'POST', path: '/api/admin/recycle/settings', body: {} },
    { method: 'POST', path: '/api/admin/recycle/prune', body: {} },
  ];
  for (const removedApi of removedRecycleApis) {
    const res = await c.request(removedApi.path, { method: removedApi.method, cookie: adminCookie, body: removedApi.body });
    ok('V1.69 已删除接口 ' + removedApi.method + ' ' + removedApi.path + ' 返回 404', res.status === 404 && !!res.body && typeof res.body === 'object' && !!res.body.error, JSON.stringify({ status: res.status, body: res.body }));
  }

  // ---------- 3.7) V1.70：审计/评测/对话/模板/语境等 15 条遗留接口必须 404 ----------
  const removedV170Apis = [
    { method: 'GET', path: '/api/admin/audit-logs?page=1' },
    { method: 'POST', path: '/api/admin/users/assign-team', body: { user_id: 'user-x', team_id: 'team-x' } },
    { method: 'GET', path: '/api/context/get?project_id=p1' },
    { method: 'POST', path: '/api/context/save', body: { project_id: 'p1' } },
    { method: 'POST', path: '/api/context/extract', body: { project_id: 'p1' } },
    { method: 'GET', path: '/api/projects/export_zip?project_id=p1' },
    { method: 'POST', path: '/api/eval/run', body: {} },
    { method: 'POST', path: '/api/eval/generate_questions', body: {} },
    { method: 'GET', path: '/api/eval/export?project_id=p1' },
    { method: 'POST', path: '/api/chat/reply', body: {} },
    { method: 'GET', path: '/api/templates' },
    { method: 'POST', path: '/api/templates/save', body: {} },
    { method: 'POST', path: '/api/templates/delete', body: {} },
    { method: 'POST', path: '/api/templates/extract', body: {} },
  ];
  for (const removedApi of removedV170Apis) {
    const res = await c.request(removedApi.path, { method: removedApi.method, cookie: adminCookie, body: removedApi.body });
    ok('V1.70 已删除接口 ' + removedApi.method + ' ' + removedApi.path + ' 返回 404', res.status === 404 && !!res.body && typeof res.body === 'object' && !!res.body.error, JSON.stringify({ status: res.status, body: res.body }));
  }
  const evalRunsPost = await c.request('/api/eval/runs', { method: 'POST', cookie: adminCookie, body: {} });
  const evalRunsGet = await c.request('/api/eval/runs?project_id=p1', { cookie: adminCookie });
  ok('V1.70 已删除接口 POST|GET /api/eval/runs 返回 404', evalRunsPost.status === 404 && evalRunsGet.status === 404
    && !!evalRunsPost.body && !!evalRunsPost.body.error && !!evalRunsGet.body && !!evalRunsGet.body.error,
    JSON.stringify({ post: evalRunsPost.status, get: evalRunsGet.status }));
  // ---------- 3.8) V1.73：备份只保留「立即备份」 ----------
  const backupRun = await c.request('/api/admin/backups/run', { method: 'POST', cookie: adminCookie, body: {} });
  ok('V1.73 立即备份返回文件名且落盘', backupRun.status === 200 && backupRun.body.success === true
    && /\.db$/.test(String(backupRun.body.file || ''))
    && fs.existsSync(path.join(lan.dataDir, 'backups', 'auto', backupRun.body.file)), JSON.stringify(backupRun.body));
  ok('V1.73 备份文件仅手动生成（1 份）', fs.readdirSync(path.join(lan.dataDir, 'backups', 'auto')).filter(function (n) { return n.endsWith('.db'); }).length === 1);


  async function createUser(username) {
    return c.request('/api/admin/users/create', { method: 'POST', cookie: adminCookie, body: { username: username, password: 'abc123' } });
  }
  const u1 = await createUser('13800000011');
  const u2 = await createUser('13800000012');
  const u5 = await createUser('13800000015');
  ok('V1.73 创建 3 个测试账号（角色固定普通用户）', [u1, u2, u5].every(function (x) { return x.status === 200 && x.body.id; }), JSON.stringify([u1.body, u2.body, u5.body]));
  ok('V1.66 建号提示不再要求首次登录改密', u1.body.message === '账号已创建' && String(u1.body.message).indexOf('首次登录') < 0, JSON.stringify(u1.body.message));
  const u1Id = u1.body.id;
  const u2Id = u2.body.id;
  const u5Id = u5.body.id;
  ok('V1.73 账号列表不含 team_id / status', (await c.request('/api/admin/users', { cookie: adminCookie })).body.data.every(function (u) {
    return u.team_id === undefined && u.status === undefined;
  }));


  const comp = await c.request('/api/companies/create', { method: 'POST', cookie: adminCookie, body: { name: '客户X' } });
  const compId = comp.body.id;
  const p1 = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: '客户X-P1', company_id: compId } });
  const p2 = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: '客户X-P2', company_id: compId } });
  ok('创建客户与两个项目', comp.status === 200 && p1.status === 200 && p2.status === 200, JSON.stringify([comp.body, p1.body, p2.body]));
  const p1Id = p1.body.id;
  const p2Id = p2.body.id;

  // ---------- 4) 提交记录（V1.70：评测接口已删除，仅保留提交） ----------
  const layersV1 = [{ layer: 'SYSTEM', name: '系统提示词', content: 'prompt v1' }];

  const snap1 = await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: p1Id, layers: layersV1, remark: 'v1' } });
  ok('提交成功且响应不含 eval_pass / eval_score / eval_run_id', snap1.status === 200 && snap1.body.success === true && snap1.body.eval_pass === undefined && snap1.body.eval_score === undefined && snap1.body.eval_run_id === undefined, JSON.stringify(snap1.body));
  const layersV2 = [{ layer: 'SYSTEM', name: '系统提示词', content: 'prompt v2 changed' }];
  const snap2 = await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: p1Id, layers: layersV2, remark: 'v2' } });
  const snapList = await c.request('/api/snapshots/list?project_id=' + p1Id, { cookie: adminCookie });
  ok('提交记录列表不再返回评测字段', snapList.status === 200 && snapList.body.data.length === 2 && snapList.body.data.every(function (s) { return s.eval_pass === undefined && s.eval_score === undefined && s.eval_run_id === undefined; }), JSON.stringify(snapList.body));
  const gateExport = await c.request('/api/gate/export?snapshot_id=' + snap1.body.snapshot_id + '&format=txt', { cookie: adminCookie });
  ok('导出仍放行（未加门禁拦截）', gateExport.status === 200);

  // ---------- 5) 用户角色与公司置顶（V1.68 起只读授权已移除） ----------
  const u1Login = await login(c, '13800000011', 'abc123');
  const u1Cookie = u1Login.cookie;


  // 公司整体置顶
  const compPin = await c.request('/api/companies/pin', { method: 'POST', cookie: adminCookie, body: { company_id: compId, pinned: true } });
  ok('公司整体置顶成功', compPin.status === 200 && compPin.body.pinned === 1 && !String(compPin.body.message || '').includes('全部内容'), JSON.stringify(compPin.body));
  const adminCompList = await c.request('/api/companies', { cookie: adminCookie });
  ok('公司置顶回显', (adminCompList.body.data || []).some(function (x) { return x.id === compId && x.pinned === 1; }));
  // V1.68：只读授权移除后普通用户看不到他人公司；置顶隔离改用「用户自有公司」验证
  const u1Comp = await c.request('/api/companies/create', { method: 'POST', cookie: u1Cookie, body: { name: 'U1自有公司' } });
  const u1OwnPin = await c.request('/api/companies/pin', { method: 'POST', cookie: u1Cookie, body: { company_id: u1Comp.body.id, pinned: true } });
  const u1CompList = await c.request('/api/companies', { cookie: u1Cookie });
  const adminCompList2 = await c.request('/api/companies', { cookie: adminCookie });
  ok('公司置顶按用户隔离', u1Comp.status === 200 && u1OwnPin.status === 200 && u1OwnPin.body.pinned === 1
    && (u1CompList.body.data || []).some(function (x) { return x.id === u1Comp.body.id && x.pinned === 1; })
    && (adminCompList2.body.data || []).some(function (x) { return x.id === u1Comp.body.id && x.pinned === 0; }),
    JSON.stringify({ u1: u1CompList.body.data, admin: (adminCompList2.body.data || []).filter(function (x) { return x.id === u1Comp.body.id; }) }));
  ok('V1.68 无只读授权用户看不到他人公司', !(u1CompList.body.data || []).some(function (x) { return x.id === compId; }), JSON.stringify((u1CompList.body.data || []).map(function (x) { return x.id; })));
  const compB = await c.request('/api/companies/create', { method: 'POST', cookie: adminCookie, body: { name: '无授权公司' } });
  await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: '无授权项目', company_id: compB.body.id } });
  const u5PinLogin = await login(c, '13800000015', 'abc123');
  const noAccessPin = await c.request('/api/companies/pin', { method: 'POST', cookie: u5PinLogin.cookie, body: { company_id: compB.body.id, pinned: true } });
  ok('无权访问公司不能置顶', noAccessPin.status === 403 || noAccessPin.status === 404, String(noAccessPin.status));
  const compUnpin = await c.request('/api/companies/pin', { method: 'POST', cookie: adminCookie, body: { company_id: compId, pinned: false } });
  ok('取消公司置顶成功', compUnpin.status === 200 && compUnpin.body.pinned === 0 && !String(compUnpin.body.message || '').includes('全部内容'));

  // ---------- 6) V1.69：物理删除（回收站已移除，删除即不可恢复） ----------
  // 6.1 项目物理删除 + 级联知识库/提交记录
  const phCo = await c.request('/api/companies/create', { method: 'POST', cookie: adminCookie, body: { name: 'V169物理删除公司' } });
  const phPj = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: 'V169物理删除项目', company_id: phCo.body.id } });
  await kbImport(c, adminCookie, phPj.body.id, '物理删除1.md', '物理删除正文1');
  await kbImport(c, adminCookie, phPj.body.id, '物理删除2.md', '物理删除正文2');
  await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: phPj.body.id, layers: layersV1, remark: 'phy-del' } });
  const phDelPj = await c.request('/api/projects/delete', { method: 'POST', cookie: adminCookie, body: { id: phPj.body.id } });
  ok('V1.69 删除项目成功且提示不可恢复', phDelPj.status === 200 && phDelPj.body.success === true && String(phDelPj.body.message || '').indexOf('不可恢复') >= 0 && phDelPj.body.batch === undefined, JSON.stringify(phDelPj.body));
  ok('V1.69 删除项目返回级联数（kb=2/snapshots=1）', phDelPj.body.kb === 2 && phDelPj.body.snapshots === 1, JSON.stringify(phDelPj.body));
  ok('V1.69 物理删除后项目不在项目树', !(await c.request('/api/projects', { cookie: adminCookie })).body.data.some(function (x) { return x.id === phPj.body.id; }));
  ok('V1.69 物理删除后项目知识库接口 404', (await c.request('/api/kb/list?project_id=' + phPj.body.id, { cookie: adminCookie })).status === 404);
  ok('V1.69 物理删除后项目提交记录接口 404', (await c.request('/api/snapshots/list?project_id=' + phPj.body.id, { cookie: adminCookie })).status === 404);
  ok('V1.69 重复删除项目返回 404', (await c.request('/api/projects/delete', { method: 'POST', cookie: adminCookie, body: { id: phPj.body.id } })).status === 404);

  // 6.2 知识条目物理删除
  await kbImport(c, adminCookie, p1Id, '物理删除测试.md', 'A');
  const kbPhAll = await c.request('/api/kb/list?project_id=' + p1Id + '&page=1&page_size=200', { cookie: adminCookie });
  const kbPhItem = kbPhAll.body.data.find(function (x) { return x.title === '物理删除测试'; });
  const kbPhDel = await c.request('/api/kb/delete', { method: 'POST', cookie: adminCookie, body: { id: kbPhItem ? kbPhItem.id : '' } });
  ok('V1.69 知识条目物理删除成功且提示不可恢复', !!kbPhItem && kbPhDel.status === 200 && String(kbPhDel.body.message || '').indexOf('不可恢复') >= 0, JSON.stringify(kbPhDel.body));
  ok('V1.69 物理删除后知识条目不可见', !(await c.request('/api/kb/list?project_id=' + p1Id + '&page=1&page_size=200', { cookie: adminCookie })).body.data.some(function (x) { return x.id === (kbPhItem && kbPhItem.id); }));
  ok('V1.69 重复删除知识条目返回 404', (await c.request('/api/kb/delete', { method: 'POST', cookie: adminCookie, body: { id: kbPhItem ? kbPhItem.id : '' } })).status === 404);

  // 6.3 提交记录物理删除
  const snapPh = await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: p1Id, layers: layersV1, remark: 'phy-snap' } });
  const snapPhDel = await c.request('/api/snapshots/delete', { method: 'POST', cookie: adminCookie, body: { id: snapPh.body.snapshot_id } });
  ok('V1.69 提交记录物理删除成功且提示不可恢复', snapPhDel.status === 200 && snapPhDel.body.deleted === 1 && String(snapPhDel.body.message || '').indexOf('不可恢复') >= 0, JSON.stringify(snapPhDel.body));
  ok('V1.69 物理删除后提交记录列表不可见', !(await c.request('/api/snapshots/list?project_id=' + p1Id, { cookie: adminCookie })).body.data.some(function (x) { return x.id === snapPh.body.snapshot_id; }));
  ok('V1.69 物理删除后提交记录详情 404', (await c.request('/api/snapshots/detail?id=' + snapPh.body.snapshot_id, { cookie: adminCookie })).status === 404);

  // 6.4 v1.76：客户/行业物理删除 + 级联（其下项目/知识库/提交记录）
  const cascadeCo = await c.request('/api/companies/create', { method: 'POST', cookie: adminCookie, body: { name: 'V176级联公司' } });
  const cascadePj1 = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: 'V176级联项目1', company_id: cascadeCo.body.id } });
  const cascadePj2 = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: 'V176级联项目2', company_id: cascadeCo.body.id } });
  await kbImport(c, adminCookie, cascadePj1.body.id, '级联1.md', '级联正文1');
  await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: cascadePj2.body.id, layers: layersV1, remark: 'cascade' } });
  const cascadeForbidden = await c.request('/api/companies/delete', { method: 'POST', cookie: u1Cookie, body: { id: cascadeCo.body.id } });
  ok('V1.76 普通用户删除他人客户/行业返回 403', cascadeForbidden.status === 403, String(cascadeForbidden.status));
  const cascadeDel = await c.request('/api/companies/delete', { method: 'POST', cookie: adminCookie, body: { id: cascadeCo.body.id } });
  ok('V1.76 删除客户/行业成功且提示不可恢复', cascadeDel.status === 200 && cascadeDel.body.success === true && String(cascadeDel.body.message || '').indexOf('不可恢复') >= 0, JSON.stringify(cascadeDel.body));
  ok('V1.76 删除客户/行业返回级联数（projects=2/kb=1/snapshots=1）', cascadeDel.body.projects === 2 && cascadeDel.body.kb === 1 && cascadeDel.body.snapshots === 1 && Array.isArray(cascadeDel.body.project_ids) && cascadeDel.body.project_ids.length === 2, JSON.stringify(cascadeDel.body));
  ok('V1.76 级联删除后公司/项目均不可见', !(await c.request('/api/companies', { cookie: adminCookie })).body.data.some(function (x) { return x.id === cascadeCo.body.id; })
    && !(await c.request('/api/projects', { cookie: adminCookie })).body.data.some(function (x) { return x.id === cascadePj1.body.id || x.id === cascadePj2.body.id; }));
  ok('V1.76 重复删除客户/行业返回 404', (await c.request('/api/companies/delete', { method: 'POST', cookie: adminCookie, body: { id: cascadeCo.body.id } })).status === 404);

  // ---------- 7) 知识库分页 / 搜索 / 文件上限 ----------
  for (let i = 1; i <= 60; i++) await kbImport(c, adminCookie, p2Id, '批量Q' + i + '.md', '批量正文' + i);
  const page1 = await c.request('/api/kb/list?project_id=' + p2Id + '&page=1&page_size=25', { cookie: adminCookie });
  const page3 = await c.request('/api/kb/list?project_id=' + p2Id + '&page=3&page_size=25', { cookie: adminCookie });
  ok('知识库分页返回 total', page1.status === 200 && page1.body.total === 60 && page1.body.data.length === 25, JSON.stringify({ total: page1.body.total, len: page1.body.data.length }));
  ok('知识库第 3 页数量正确', page3.status === 200 && page3.body.data.length === 10, JSON.stringify({ len: page3.body.data.length }));
  const searchRes = await c.request('/api/kb/list?project_id=' + p2Id + '&q=' + encodeURIComponent('批量Q5') + '&page=1&page_size=50', { cookie: adminCookie });
  ok('知识库服务端搜索（title/content）', searchRes.status === 200 && searchRes.body.total >= 1 && searchRes.body.data.every(function (x) { return String(x.title).indexOf('批量Q5') >= 0; }), JSON.stringify({ total: searchRes.body.total }));
  const firstKb = (await c.request('/api/kb/list?project_id=' + p2Id + '&page=1&page_size=1', { cookie: adminCookie })).body.data[0];
  ok('V1.72 一个文件 = 一条记录（标题取文件名、正文原样保存）', !!firstKb && firstKb.title === '批量Q1' && firstKb.content === '批量正文1'
    && firstKb.question === undefined && firstKb.answer === undefined && firstKb.structure_mode === undefined, JSON.stringify(firstKb));
  const kbUpd = await c.request('/api/kb/update', { method: 'POST', cookie: adminCookie, body: { id: firstKb.id, title: '改后标题', content: '# 改后正文' } });
  const kbAfterUpd = (await c.request('/api/kb/list?project_id=' + p2Id + '&page=1&page_size=1', { cookie: adminCookie })).body.data[0];
  ok('V1.72 编辑只改 title / content', kbUpd.status === 200 && kbAfterUpd.title === '改后标题' && kbAfterUpd.content === '# 改后正文', JSON.stringify(kbAfterUpd));
  const tooBig = await kbImport(c, adminCookie, p2Id, 'huge.txt', 'A'.repeat(64 * 1024 + 1));
  ok('V1.72 单条超过 64KB 返回 400「请拆分后再上传」', tooBig.status === 400 && String(tooBig.body.error || '').indexOf('请拆分后再上传') >= 0, JSON.stringify(tooBig.body));
  const removedKbRoutes = [];
  for (const kbRoute of ['/api/kb/parse', '/api/kb/parse-markdown', '/api/kb/extract-text', '/api/kb/save']) {
    const kbRes = await c.request(kbRoute, { method: 'POST', cookie: adminCookie, body: {} });
    removedKbRoutes.push(kbRoute + ' -> ' + kbRes.status);
  }
  ok('V1.72 已删 4 条解析/入库接口全部 404', removedKbRoutes.every(function (line) { return line.indexOf('-> 404') > 0; }), removedKbRoutes.join(' | '));

  // ---------- 8) V1.75/V1.76：AI 与模型配置中心接口全部下线 ----------
  const removedV175 = [
    ['/api/ai/polish', { layer: 'SYSTEM', content: '请介绍业务' }],
    ['/api/auth/change-password', { old_password: 'x', new_password: '123456' }],
    ['/api/prompt/assemble', { layers: [] }],
  ];
  const removedV175Results = [];
  for (const [removedPath, removedBody] of removedV175) {
    const removedRes = await c.request(removedPath, { method: 'POST', cookie: adminCookie, body: removedBody });
    removedV175Results.push(removedPath + ' -> ' + removedRes.status);
  }
  ok('V1.75 三个零消费接口已删除（404）', removedV175Results.every(function (line) { return line.indexOf('-> 404') > 0; }), removedV175Results.join(' | '));
  const removedV176 = [
    ['GET', '/api/models'],
    ['POST', '/api/models/save', { base_url: 'http://127.0.0.1:1/v1', model_name: 'x' }],
    ['POST', '/api/models/delete', { id: 'model-x' }],
    ['POST', '/api/models/test', { base_url: 'http://127.0.0.1:1/v1' }],
  ];
  const removedV176Results = [];
  for (const [removedMethod, removedPath, removedBody] of removedV176) {
    const removedRes = await c.request(removedPath, { method: removedMethod, cookie: adminCookie, body: removedBody });
    removedV176Results.push(removedMethod + ' ' + removedPath + ' -> ' + removedRes.status);
  }
  ok('V1.76 模型配置中心 4 条接口已删除（404）', removedV176Results.every(function (line) { return line.indexOf('-> 404') > 0; }), removedV176Results.join(' | '));


  // ---------- 9) V1.73：账号治理 / 备份 / 语境 / 公共只读全部下架 ----------
  const projectsShape = await c.request('/api/projects', { cookie: adminCookie });
  ok('V1.73 项目行不再返回 can_write/is_public/public_scope/target_agent_id/context_json', projectsShape.status === 200
    && projectsShape.body.data.every(function (p) {
      return p.can_write === undefined && p.is_public === undefined && p.public_scope === undefined
        && p.target_agent_id === undefined && p.context_json === undefined;
    }), JSON.stringify(projectsShape.body.data && projectsShape.body.data[0]));

  const companiesShape = await c.request('/api/companies', { cookie: adminCookie });
  ok('V1.73 公司行不再返回 category', companiesShape.status === 200
    && companiesShape.body.data.every(function (x) { return x.category === undefined; }), JSON.stringify(companiesShape.body.data && companiesShape.body.data[0]));

  const removedV173Apis = [
    { method: 'GET', path: '/api/teams' },
    { method: 'POST', path: '/api/teams/create', body: { name: 'x' } },
    { method: 'POST', path: '/api/admin/users/status', body: { user_id: u1Id, status: 'disabled' } },
    { method: 'POST', path: '/api/admin/users/kick', body: { user_id: u1Id } },
    { method: 'POST', path: '/api/admin/users/delete', body: { user_id: u1Id } },
    { method: 'POST', path: '/api/admin/users/role', body: { user_id: u1Id, role: 'user' } },
    { method: 'GET', path: '/api/projects/transfer/candidates?project_id=' + p1Id },
    { method: 'POST', path: '/api/projects/transfer', body: { project_id: p1Id, target_user_id: u2Id } },
    { method: 'GET', path: '/api/admin/backups' },
    { method: 'POST', path: '/api/admin/backups/prune', body: {} },
    { method: 'GET', path: '/api/backup/export?scope=full' },
    { method: 'POST', path: '/api/backup/import', body: {} },
    { method: 'GET', path: '/api/settings/api-key' },
    { method: 'POST', path: '/api/settings/api-key', body: { api_key: 'sk-x-12345678901234567890' } },
  ];
  for (const removedApi of removedV173Apis) {
    const res = await c.request(removedApi.path, { method: removedApi.method, cookie: adminCookie, body: removedApi.body });
    ok('V1.73 已删除接口 ' + removedApi.method + ' ' + removedApi.path + ' 返回 404', res.status === 404 && !!res.body && typeof res.body === 'object' && !!res.body.error, JSON.stringify({ status: res.status, body: res.body }));
  }
  const registerGone = await c.request('/api/auth/register', { method: 'POST', cookie: adminCookie, body: { username: 'reg@example.com', password: 'abc123' } });
  ok('V1.73 自助注册接口已删除（404）', registerGone.status === 404, registerGone.status);

  ok('V1.73 普通用户不能建号', (await c.request('/api/admin/users/create', { method: 'POST', cookie: u1Cookie, body: { username: '13800000099', password: 'abc123' } })).status === 403);
  ok('V1.73 普通用户不能重置他人密码', (await c.request('/api/admin/users/reset-password', { method: 'POST', cookie: u1Cookie, body: { user_id: u1Id } })).status === 403);
  ok('V1.73 普通用户不能手动备份', (await c.request('/api/admin/backups/run', { method: 'POST', cookie: u1Cookie, body: {} })).status === 403);


  // ---------- 13) V1.65：vendor 公共静态（首登慢修复） ----------
  const vendorNoAuth = await fetch(c.base + '/vendor/marked.min.js', { redirect: 'manual' });
  ok('V1.73 vendor 库已删除（未登录 302 到登录页）', vendorNoAuth.status === 302, String(vendorNoAuth.status));

  // ---------- 14) V1.65：提交记录版本备注编辑 ----------
  const remarkProject = await c.request('/api/projects/create', { method: 'POST', cookie: adminCookie, body: { name: '备注编辑项目', company_id: compId } });
  const remarkSnap = await c.request('/api/snapshots/create', { method: 'POST', cookie: adminCookie, body: { project_id: remarkProject.body.id, layers: layersV1, remark: '初始备注' } });
  ok('V1.65 创建带备注的提交记录', remarkProject.status === 200 && remarkSnap.status === 200 && remarkSnap.body.message === '提交成功', JSON.stringify(remarkSnap.body.message));
  const remarkUpdate = await c.request('/api/snapshots/update-remark', { method: 'POST', cookie: adminCookie, body: { id: remarkSnap.body.snapshot_id, remark: '新备注' } });
  ok('V1.65 更新版本备注成功', remarkUpdate.status === 200 && remarkUpdate.body.remark === '新备注', JSON.stringify(remarkUpdate.body));
  const remarkList = await c.request('/api/snapshots/list?project_id=' + remarkProject.body.id, { cookie: adminCookie });
  ok('V1.65 备注在列表回显', remarkList.status === 200 && remarkList.body.data.some(function (r) { return r.id === remarkSnap.body.snapshot_id && r.remark === '新备注'; }));
  const remarkClear = await c.request('/api/snapshots/update-remark', { method: 'POST', cookie: adminCookie, body: { id: remarkSnap.body.snapshot_id, remark: '   ' } });
  ok('V1.65 备注可清空', remarkClear.status === 200 && remarkClear.body.remark === '');
  const remarkLong = await c.request('/api/snapshots/update-remark', { method: 'POST', cookie: adminCookie, body: { id: remarkSnap.body.snapshot_id, remark: 'x'.repeat(300) } });
  ok('V1.65 备注超长截断到 200', remarkLong.status === 200 && remarkLong.body.remark.length === 200);
  ok('V1.65 备注非字符串返回 400', (await c.request('/api/snapshots/update-remark', { method: 'POST', cookie: adminCookie, body: { id: remarkSnap.body.snapshot_id, remark: 123 } })).status === 400);
  ok('V1.65 备注不存在返回 404', (await c.request('/api/snapshots/update-remark', { method: 'POST', cookie: adminCookie, body: { id: 'snap-not-exist', remark: 'x' } })).status === 404);

  // ---------- 15) V1.65：文案口径（提交记录，不再出现「快照」） ----------
  const missingDetail = await c.request('/api/snapshots/detail?id=snap-missing', { cookie: adminCookie });
  ok('V1.65 提交记录 404 文案口径', missingDetail.status === 404
    && String(missingDetail.body.error || '').indexOf('提交记录') >= 0
    && String(missingDetail.body.error || '').indexOf('快照') < 0, JSON.stringify(missingDetail.body));

  // ---------- 16) V1.66：默认密码登录不再提醒改密 ----------
  const resetUser = await createUser('13800000017');
  const resetUserRes = await c.request('/api/admin/users/reset-password', { method: 'POST', cookie: adminCookie, body: { user_id: resetUser.body.id } });
  ok('V1.66 重置密码提示不再要求改密', resetUserRes.status === 200
    && String(resetUserRes.body.message || '').indexOf('123456') >= 0
    && String(resetUserRes.body.message || '').indexOf('修改密码') < 0, JSON.stringify(resetUserRes.body.message));
  const resetUserLogin = await login(c, '13800000017', '123456');
  ok('V1.66 默认密码登录直接可用', resetUserLogin.status === 200 && resetUserLogin.body.success === true, JSON.stringify(resetUserLogin.body));
  const resetUserMe = await c.request('/api/auth/me', { cookie: resetUserLogin.cookie });
  ok('V1.66 重置后无需改密即可访问', resetUserMe.status === 200 && resetUserMe.body.user.need_change_password === undefined, JSON.stringify(resetUserMe.body));

  console.log('');
  console.log('RESULT pass=' + pass + ' fail=' + fail);
  if (failures.length) {
    console.log('FAILURES:');
    failures.forEach(function (f) { console.log(' - ' + f); });
  }
  return fail === 0;
}

let exitCode = 1;
try {
  const success = await main();
  exitCode = success ? 0 : 1;
} catch (e) {
  console.error('SMOKE ERROR:', e && e.stack ? e.stack : e);
  exitCode = 1;
} finally {
  for (const server of servers) await stopServer(server);
  if (exitCode === 0) {
    for (const server of servers) {
      try { fs.rmSync(server.dataDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    }
  } else {
    console.log('临时数据目录已保留用于排查：data/tmp/smoke165-' + STAMP + '-*');
  }
}
process.exit(exitCode);
