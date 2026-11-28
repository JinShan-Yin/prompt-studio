#!/usr/bin/env node
/**
 * NewRock AI Workbench v1.62 · 纯 Node.js + Express 独立服务
 * ============================================================
 * 运行方式：node server.js        默认监听 http://127.0.0.1:3100
 *          LAN_ACCESS=true 时监听 0.0.0.0，供局域网内其他设备访问（端口可由 .env 的 PORT 覆盖）
 *
 * 说明：
 * - 本文件**不 import / require 任何 plugins/ 目录下的文件**，原 Cordis 插件里的
 *   全部 API 逻辑（DB 初始化、语境引擎、快照组装/导出、知识库、
 *   发布门禁、API Key 设置）已平移/内联到本文件，作为独立应用运行。
 * - 不再需要 token 校验；静态资源直接托管 public/。
 * - v1.60：提示词扁平化（L0/L1/L3 → 单一 system_prompt）、多格式文档解析与导出、
 *   AI 生成用例升级、历史快照多格式批量导出、品牌全面切换为 NewRock AI Workbench。
 *
 * 依赖：express@5 / better-sqlite3 / dotenv / p-limit（纯 ESM）
 */

import 'dotenv/config'; // 自动读取项目根 .env 到 process.env
import express from 'express';
import session from 'express-session';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import os from 'os';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execSync } from 'child_process';
import pLimit from 'p-limit';

// ============================================================
// 一、常量与运行环境
// ============================================================

const APP_VERSION = '1.73.0';
const PORT = Number(process.env.PORT) || 3100;
/** v1.72：知识库单条正文上限（字节），超出要求拆分后再上传 */
const KB_IMPORT_MAX_BYTES = 64 * 1024;
/** V1.62：局域网开关。默认关闭，保持与 V1.61 完全一致的本机监听口径 */
const LAN_ACCESS = /^(1|true|yes|on)$/i.test(String(process.env.LAN_ACCESS || '').trim());
const HOST = String(process.env.BIND_HOST || '').trim() || (LAN_ACCESS ? '0.0.0.0' : '127.0.0.1');
const ROOT_DIR = process.cwd();
/** V1.62：测试隔离钩子——仅供自动化冒烟指向临时数据目录，默认行为不变 */
const DATA_DIR = process.env.NEWROCK_DATA_DIR ? path.resolve(process.env.NEWROCK_DATA_DIR) : path.join(ROOT_DIR, 'data');
/**
 * 解析业务数据库路径（v1.60 品牌化）：
 * - 新数据库文件名为 newrock.db；
 * - 若新库不存在但检测到旧版 prompt-studio.db（含 WAL/SHM），先整体改名平滑迁移，
 *   保证旧数据零丢失、代码中不再残留旧文件名。
 */
function resolveDbPath() {
  const newPath = path.join(DATA_DIR, 'newrock.db');
  const oldPath = path.join(DATA_DIR, 'prompt-studio.db');
  try {
    if (!fs.existsSync(newPath) && fs.existsSync(oldPath)) {
      fs.renameSync(oldPath, newPath);
      for (const suffix of ['-wal', '-shm']) {
        const oldSide = oldPath + suffix;
        if (fs.existsSync(oldSide)) fs.renameSync(oldSide, newPath + suffix);
      }
      console.log('[v1.60] 已将旧数据库文件平滑改名为 newrock.db');
    }
  } catch (e) {
    console.error('[v1.60] 数据库文件名迁移失败，回退使用旧路径:', e.message);
    return oldPath;
  }
  return newPath;
}
const DB_PATH = resolveDbPath();
const ENV_PATH = path.join(ROOT_DIR, '.env');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

const KEY_NAME = 'DEEPSEEK_API_KEY';

// ============================================================
// V5.0 多租户 / 认证 / 加密常量与基础工具
// ============================================================
const VAULT_KEY_PATH = path.join(DATA_DIR, '.vault-key');
const ADMIN_DEFAULT_PASSWORD = 'newrock123';
const TRIAL_LIMIT = 3;
const requestContext = new AsyncLocalStorage();

let vaultKeyCache = null;
function getVaultKey() {
  if (vaultKeyCache) return vaultKeyCache;
  try {
    if (fs.existsSync(VAULT_KEY_PATH)) {
      const hex = fs.readFileSync(VAULT_KEY_PATH, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) vaultKeyCache = Buffer.from(hex, 'hex');
    }
    if (!vaultKeyCache) throw new Error('missing');
  } catch {
    vaultKeyCache = crypto.randomBytes(32);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(VAULT_KEY_PATH, vaultKeyCache.toString('hex'), { mode: 0o600 });
  }
  return vaultKeyCache;
}
/** AES-256-GCM 加密；存储前缀 enc:v1:iv:tag:data */
function encryptSecret(plain) {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain ?? ''), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'enc:v1:' + iv.toString('base64') + ':' + tag.toString('base64') + ':' + enc.toString('base64');
}
/** 解密；兼容历史明文（无 enc:v1: 前缀直接返回原文） */
function decryptSecret(stored) {
  const s = String(stored ?? '');
  if (!s.startsWith('enc:v1:')) return s;
  try {
    const parts = s.split(':');
    const iv = Buffer.from(parts[2], 'base64');
    const tag = Buffer.from(parts[3], 'base64');
    const data = Buffer.from(parts[4], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getVaultKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch (e) {
    console.error('[vault] 解密失败（Key 可能已损坏或被替换）:', e.message);
    return '';
  }
}
/** 解密后仅保留前 3 + 后 4（绝不向前端返回完整 Key） */
function maskKeyForDisplay(storedKey) {
  const key = String(decryptSecret(storedKey) ?? '').trim();
  if (!key) return '****';
  return key.length > 8 ? `${key.slice(0, 3)}****${key.slice(-4)}` : '****';
}
function httpError(status, message, code) {
  const e = new Error(message);
  e.status = status;
  e.statusCode = status;
  if (code) e.code = code;
  return e;
}


// ============================================================
// V1.62：功能级权限 / 账号治理 / 备份运维 基础工具
// ============================================================

/** 会话密钥：优先 SESSION_SECRET，其次复用 data/.session-secret，最后生成并持久化 */
function resolveSessionSecret() {
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  const secretPath = path.join(DATA_DIR, '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch (e) {
    console.warn('[session] 读取 .session-secret 失败:', e.message);
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  } catch (e) {
    console.warn('[session] 写入 .session-secret 失败，使用临时密钥:', e.message);
  }
  return generated;
}

// ---------- 备份（v1.73：只保留手动「立即备份」，不自动删除历史文件） ----------
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_AUTO_DIR = path.join(BACKUP_DIR, 'auto');

function initBackupDirs() {
  for (const dir of [BACKUP_DIR, BACKUP_AUTO_DIR]) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    } catch (e) {
      console.warn('[backup] 创建备份目录失败:', dir, e.message);
    }
  }
}

/** 文件名时间戳：20261124_222036 */
function fileStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** V1.73：在线备份（better-sqlite3 db.backup，不阻塞读）；只落盘，不自动删除历史备份 */
async function createDatabaseBackup() {
  initBackupDirs();
  const dest = path.join(BACKUP_AUTO_DIR, `auto-${fileStamp()}.db`);
  await db.backup(dest);
  try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch (e) { /* ignore */ }
  return dest;
}

// 快照层顺序（与 V2.0 保持一致）
const LAYER_ORDER = ['L0', 'L1', 'L2', 'L3.5', 'L3'];

// 阶段一固定 LLM 配置（阶段二将改为按 model_configs 动态路由）
const DEFAULT_LLM_CONFIG = { base_url: 'https://api.deepseek.com/v1', model_name: 'deepseek-chat', temperature: 0.1 };


// ============================================================
// 安全：模型 Base URL 校验与 API Key 注入策略（防 SSRF / .env Key 外泄）
// 1) 非本机地址必须 https；禁止内网/链路本地地址（SSRF）；
// 2) .env 的真实 Key 只允许注入「官方 DeepSeek 端点」；
//    自定义/第三方端点必须显式填写该模型的 API Key，绝不自动回退 .env Key，
//    否则「任意 base_url + 自动回退 env Key」会把真实 Key 发给攻击者域名。
// ============================================================
const ENV_KEY_ALLOWED_HOSTS = new Set(['api.deepseek.com']);
function parseModelBaseUrl(raw) {
  try { return new URL(String(raw || '')); } catch { return null; }
}
function validateModelBaseUrl(raw) {
  const u = parseModelBaseUrl(raw);
  if (!u) return { ok: false, error: 'Base URL 不是合法 URL' };
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: 'Base URL 必须为 http(s)' };
  const host = u.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (u.protocol === 'http:' && !isLoopback) return { ok: false, error: '非本机 Base URL 必须使用 https' };
  const privateV4 = /^(0\.0\.0\.0|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;
  if (!isLoopback && privateV4.test(host)) return { ok: false, error: 'Base URL 不允许指向内网/链路本地地址' };
  return { ok: true, host, isLoopback, isEnvKeyAllowed: ENV_KEY_ALLOWED_HOSTS.has(host) };
}
function resolveModelApiKey(baseUrl, explicitKey) {
  const provided = typeof explicitKey === 'string' ? explicitKey.trim() : '';
  if (provided) return provided;
  const validation = validateModelBaseUrl(baseUrl);
  if (validation.ok && validation.isEnvKeyAllowed) return process.env[KEY_NAME] || '';
  return '';
}

// LLM 并发限流（与旧 gateway 一致：最多 5 并发）
const llmLimit = pLimit(5);

// ============================================================
// 二、数据库初始化（内联原 plugins/db.js，保持表结构与幂等迁移）
// ============================================================

function initDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const database = new Database(DB_PATH);
  database.pragma('journal_mode = WAL');
  // v1.73：启动前快照已下线；迁移前的落盘改由 v1.73 迁移块自己完成
  try { database.pragma('wal_checkpoint(TRUNCATE)'); } catch (e) { console.warn('[backup] 启动 checkpoint 失败:', e.message); }

  // 建表语句（v1.73：单层账号，无团队/语境/公共参考/模型厂商列）
  database.exec(`
    CREATE TABLE IF NOT EXISTS model_configs ( id TEXT PRIMARY KEY, base_url TEXT NOT NULL, api_key TEXT NOT NULL, model_name TEXT NOT NULL, temperature REAL DEFAULT 0.1, is_active INTEGER DEFAULT 1 );
    CREATE TABLE IF NOT EXISTS companies ( id TEXT PRIMARY KEY, name TEXT NOT NULL );
    CREATE TABLE IF NOT EXISTS projects ( id TEXT PRIMARY KEY, company_id TEXT, name TEXT NOT NULL );
    CREATE TABLE IF NOT EXISTS kb_items ( id TEXT PRIMARY KEY, project_id TEXT, title TEXT DEFAULT '', content TEXT DEFAULT '', user_id TEXT );
    CREATE TABLE IF NOT EXISTS snapshots ( id TEXT PRIMARY KEY, project_id TEXT, module_versions_json TEXT, final_prompt_content TEXT, created_at TEXT );
  `);

  // v1.60 重构：snapshots 缺 remark（版本备注）时安全补列。先 PRAGMA 确认无该列再 ALTER，整段 try/catch 防重复执行崩溃
  try {
    const snapshotColsForRemark = database.prepare('PRAGMA table_info(snapshots)').all();
    if (!snapshotColsForRemark.some((c) => c.name === 'remark')) {
      database.exec("ALTER TABLE snapshots ADD COLUMN remark TEXT DEFAULT '';");
    }
  } catch (e) {
    console.error('[db] 数据库升级检查失败（snapshots.remark）:', e.message);
  }

  // 兼容旧库：V3.0 model_configs 必须有的列（v1.73：provider/display_name/max_context_length 已删除）
  try {
    const modelColumns = database.prepare('PRAGMA table_info(model_configs)').all().map((c) => c.name);
    const requiredModelColumns = [
      ['id', 'TEXT'],
      ['base_url', 'TEXT'],
      ['api_key', 'TEXT'],
      ['model_name', 'TEXT'],
      ['temperature', 'REAL DEFAULT 0.1'],
      ['is_active', 'INTEGER DEFAULT 1'],
    ];
    for (const [column, definition] of requiredModelColumns) {
      if (!modelColumns.includes(column)) {
        database.exec(`ALTER TABLE model_configs ADD COLUMN ${column} ${definition};`);
        console.log(`[db] model_configs 补充列: ${column}`);
      }
    }
  } catch (e) {
    console.error('[db] 数据库升级检查失败（model_configs）:', e.message);
  }

  // ============================================================
  // V5.0 阶段一：多租户底层平滑升级（幂等；绝不删除/重建旧业务表）
  // ============================================================
  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS users ( id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT, trial_count INTEGER DEFAULT 0, created_at TEXT );
      CREATE TABLE IF NOT EXISTS project_pins ( id TEXT PRIMARY KEY, user_id TEXT NOT NULL, project_id TEXT NOT NULL, created_at TEXT, UNIQUE(user_id, project_id) );
    `);
    const userCount = database.prepare('SELECT COUNT(*) c FROM users').get().c;
    if (userCount === 0) {
      database.prepare('INSERT INTO users (id, username, password_hash, role, trial_count, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run('user-admin', 'admin', bcrypt.hashSync(ADMIN_DEFAULT_PASSWORD, 10), 'superadmin', 0, new Date().toISOString());
      console.log('[v5] 已创建默认超管 admin / newrock123');
    }

    const addColumnIfMissing = (table, column, definition) => {
      try {
        const columns = database.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
        if (columns.length === 0) return; // 表不存在则跳过
        if (!columns.includes(column)) {
          database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
          console.log(`[v5] ${table} 补充列: ${column}`);
        }
      } catch (e) {
        console.error(`[v5] 加列失败(已跳过，不影响启动): ${table}.${column}`, e.message);
      }
    };
    // 所有业务表加 user_id（旧数据统一归属 admin）
    const V5_BUSINESS_TABLES = ['companies', 'projects', 'kb_items', 'snapshots', 'model_configs'];
    for (const table of V5_BUSINESS_TABLES) addColumnIfMissing(table, 'user_id', 'TEXT');
    // V1.62：账号治理（v1.73：status 列已删除）
    addColumnIfMissing('users', 'session_version', 'INTEGER DEFAULT 1');
    addColumnIfMissing('users', 'last_login_at', "TEXT DEFAULT ''");

    const adminRow = database.prepare("SELECT id FROM users WHERE role = 'superadmin' ORDER BY rowid ASC LIMIT 1").get()
      || database.prepare('SELECT id FROM users ORDER BY rowid ASC LIMIT 1').get();
    const adminId = adminRow ? adminRow.id : '';
    if (adminId) {
      for (const table of V5_BUSINESS_TABLES) {
        try {
          database.prepare(`UPDATE ${table} SET user_id = ? WHERE user_id IS NULL OR user_id = ''`).run(adminId);
        } catch (e) { /* 表可能为空/不存在，跳过 */ }
      }
    }
    // 历史明文 API Key 平滑加密迁移（幂等）
    try {
      const modelRows = database.prepare('SELECT id, api_key FROM model_configs').all();
      const updateKey = database.prepare('UPDATE model_configs SET api_key = ? WHERE id = ?');
      let encrypted = 0;
      for (const row of modelRows) {
        if (typeof row.api_key === 'string' && row.api_key.trim() && !row.api_key.startsWith('enc:v1:')) {
          updateKey.run(encryptSecret(row.api_key), row.id);
          encrypted++;
        }
      }
      if (encrypted > 0) console.log(`[v5] 已加密迁移 ${encrypted} 条历史模型 Key`);
    } catch (e) {
      console.error('[v5] 模型 Key 加密迁移失败:', e.message);
    }
    console.log('[v5] 数据库升级完成（多租户/认证 + user_id 迁移）');
  } catch (e) {
    console.error('[v5] 数据库升级失败（旧数据保持不变，服务继续以兼容模式运行）:', e.message);
  }

  // ============================================================
  // V1.63：评测历史 / 软删除回收站 / 客户级授权 / 用量统计
  // 全部为幂等加列/加表，不重建、不删除任何既有数据
  // ============================================================
  try {
    const ensureColumn = (table, column, definition) => {
      const cols = database.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
      if (cols.length === 0) return;
      if (!cols.includes(column)) {
        database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
        console.log(`[v1.63] ${table} 补充列: ${column}`);
      }
    };
    // 1) 新表与索引（V1.69：回收站已删除，不再创建软删除列/索引）
    database.exec(`
      CREATE TABLE IF NOT EXISTS company_pins (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        created_at TEXT,
        UNIQUE(user_id, company_id)
      );
      CREATE INDEX IF NOT EXISTS idx_kb_items_project ON kb_items(project_id);
      CREATE INDEX IF NOT EXISTS idx_snapshots_project ON snapshots(project_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_company_pins_user ON company_pins(user_id);
    `);
    console.log('[v1.63] 数据库升级完成（索引与公司置顶表）');
  } catch (e) {
    console.error('[v1.63] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.68：轻量化批次 1 —— 彻底删除功能权限 / 只读授权 / 用量看板
  // 破坏性迁移：事务内删表/删列，升级前必须先备份 data/newrock.db（含 -wal/-shm）
  // ============================================================
  try {
    const hasTable = (name) => !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
    const hasColumn = (table, column) => {
      try { return database.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === column); } catch (e) { return false; }
    };
    const dropped = [];
    database.transaction(() => {
      for (const table of ['read_grants', 'project_grants', 'llm_usage']) {
        if (hasTable(table)) { database.exec('DROP TABLE IF EXISTS ' + table + ';'); dropped.push(table); }
      }
      if (hasColumn('users', 'feature_overrides')) {
        database.exec('ALTER TABLE users DROP COLUMN feature_overrides;');
        dropped.push('users.feature_overrides');
      }
      for (const column of ['price_input_per_m', 'price_output_per_m']) {
        if (hasColumn('model_configs', column)) {
          database.exec('ALTER TABLE model_configs DROP COLUMN ' + column + ';');
          dropped.push('model_configs.' + column);
        }
      }
      try { database.prepare("DELETE FROM app_settings WHERE key = 'feature_matrix' OR key LIKE 'usage_alert_%'").run(); } catch (e) { /* v1.73 起该表可能已删除 */ }
    })();
    if (dropped.length > 0) console.log('[v1.68] 已删除表/列:', dropped.join(', '));
    console.log('[v1.68] 数据库升级完成（移除功能权限/只读授权/用量看板）');
  } catch (e) {
    console.error('[v1.68] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.69：轻量化批次 2 —— 彻底删除回收站（软删除 → 物理删除 + 级联）
  // 破坏性迁移：先物理清理历史软删数据（子 → 父），再删 12 个软删列 + 4 索引 + 保留期配置
  // 升级前必须先备份 data/newrock.db（含 -wal/-shm）
  // ============================================================
  try {
    const hasColumn69 = (table, column) => {
      try { return database.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === column); } catch (e) { return false; }
    };
    const dropped69 = [];
    const softFilter = "COALESCE(deleted_at, '') <> ''";
    database.transaction(() => {
      // 1) 历史软删数据物理删除（按 提交记录 → 知识库 → 项目 → 公司 级联顺序，避免删列后数据「复活」）
      if (hasColumn69('snapshots', 'deleted_at')) {
        database.prepare('DELETE FROM snapshots WHERE ' + softFilter).run();
      }
      if (hasColumn69('kb_items', 'deleted_at')) {
        database.prepare('DELETE FROM kb_items WHERE ' + softFilter).run();
      }
      if (hasColumn69('projects', 'deleted_at')) {
        const projFilter = 'project_id IN (SELECT id FROM projects WHERE ' + softFilter + ')';
        database.prepare('DELETE FROM kb_items WHERE ' + projFilter).run();
        database.prepare('DELETE FROM snapshots WHERE ' + projFilter).run();
        database.prepare('DELETE FROM project_pins WHERE ' + projFilter).run();
        database.prepare('DELETE FROM projects WHERE ' + softFilter).run();
      }
      if (hasColumn69('companies', 'deleted_at')) {
        const compProjects = 'SELECT id FROM projects WHERE company_id IN (SELECT id FROM companies WHERE ' + softFilter + ')';
        database.prepare('DELETE FROM kb_items WHERE project_id IN (' + compProjects + ')').run();
        database.prepare('DELETE FROM snapshots WHERE project_id IN (' + compProjects + ')').run();
        database.prepare('DELETE FROM project_pins WHERE project_id IN (' + compProjects + ')').run();
        database.prepare('DELETE FROM projects WHERE company_id IN (SELECT id FROM companies WHERE ' + softFilter + ')').run();
        database.prepare('DELETE FROM company_pins WHERE company_id IN (SELECT id FROM companies WHERE ' + softFilter + ')').run();
        database.prepare('DELETE FROM companies WHERE ' + softFilter).run();
      }
      // 2) 先删 4 个软删索引（SQLite 不允许删除被索引引用的列）
      for (const idx of ['idx_companies_deleted', 'idx_projects_deleted', 'idx_kb_items_deleted', 'idx_snapshots_deleted']) {
        database.exec('DROP INDEX IF EXISTS ' + idx);
      }
      // 3) 删 12 个软删列
      for (const table of ['companies', 'projects', 'kb_items', 'snapshots']) {
        for (const column of ['deleted_at', 'deleted_by', 'deleted_batch']) {
          if (hasColumn69(table, column)) {
            database.exec('ALTER TABLE ' + table + ' DROP COLUMN ' + column + ';');
            dropped69.push(table + '.' + column);
          }
        }
      }
      // 4) 删除回收站保留期配置
      try { database.prepare("DELETE FROM app_settings WHERE key = 'recycle_retention_days'").run(); } catch (e) { /* v1.73 起该表可能已删除 */ }
    })();
    if (dropped69.length > 0) console.log('[v1.69] 已删除软删列:', dropped69.join(', '));
    console.log('[v1.69] 数据库升级完成（移除回收站：软删除改为物理删除）');
  } catch (e) {
    console.error('[v1.69] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.70：轻量化批次 3 —— 彻底删除审计日志（黑匣子）
  // 破坏性迁移：审计数据已导出 CSV 并留档备份；旧备份含 audit_logs 表由「未知表接受并跳过」兼容
  // 升级前必须先备份 data/newrock.db（含 -wal/-shm）
  // ============================================================
  try {
    let droppedAudit = false;
    database.transaction(() => {
      for (const idx of ['idx_audit_logs_created', 'idx_audit_logs_user', 'idx_audit_logs_action']) {
        database.exec('DROP INDEX IF EXISTS ' + idx);
      }
      const hasAuditTable = !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'audit_logs'").get();
      if (hasAuditTable) {
        database.exec('DROP TABLE IF EXISTS audit_logs;');
        droppedAudit = true;
      }
    })();
    if (droppedAudit) console.log('[v1.70] 已删除审计日志表 audit_logs');
    console.log('[v1.70] 数据库升级完成（移除审计日志）');
  } catch (e) {
    console.error('[v1.70] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.71：轻量化批次 4 —— 清理遗留列与死表（延续减法）
  // 删列：users.need_change_password、snapshots 的 eval_pass / eval_score / eval_run_id
  //       以及 kb_versions_json / p0_validation_log / exported_at（create 从不写，实测全空）
  // 删表：modules / module_versions / eval_runs / prompt_templates（全仓库零写入、零读取）
  // 破坏性迁移：受影响数据已导出 CSV 并留档 pre-v1.71-*.db；旧备份多余字段/表由导入白名单跳过
  // 保留：snapshots.module_versions_json（层级数据 layers，与 modules 表无关）
  // ============================================================
  try {
    const hasColumn = (table, column) => {
      try {
        return database.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
      } catch (e) {
        return false;
      }
    };
    const columnIndexes = (table, column) => {
      try {
        const idxNames = database.prepare(`SELECT name FROM pragma_index_list('${table}')`).all().map((r) => r.name);
        return idxNames.filter((name) => {
          try {
            return database.prepare(`SELECT name FROM pragma_index_info('${name}')`).all().some((r) => r.name === column);
          } catch (e) {
            return false;
          }
        });
      } catch (e) {
        return [];
      }
    };
    const droppedV171 = [];
    const skippedV171 = [];
    database.transaction(() => {
      // 1) 删遗留列（SQLite 不允许删除被索引引用的列，先确认无索引）
      for (const [table, column] of [
        ['users', 'need_change_password'],
        ['snapshots', 'eval_pass'],
        ['snapshots', 'eval_score'],
        ['snapshots', 'eval_run_id'],
        ['snapshots', 'kb_versions_json'],
        ['snapshots', 'p0_validation_log'],
        ['snapshots', 'exported_at'],
      ]) {
        if (!hasColumn(table, column)) continue;
        const idx = columnIndexes(table, column);
        if (idx.length > 0) {
          skippedV171.push(`${table}.${column}（被索引 ${idx.join(', ')} 引用）`);
          continue;
        }
        database.exec(`ALTER TABLE ${table} DROP COLUMN ${column};`);
        droppedV171.push(`${table}.${column}`);
      }
      // 2) 删死表（子表在前；均为 0 路由、0 消费）
      database.exec('DROP INDEX IF EXISTS idx_eval_runs_project');
      for (const table of ['module_versions', 'modules', 'eval_runs', 'prompt_templates']) {
        const exists = !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
        if (!exists) continue;
        database.exec(`DROP TABLE IF EXISTS ${table};`);
        droppedV171.push('表 ' + table);
      }
    })();
    if (skippedV171.length > 0) console.warn('[v1.71] 已跳过（列被索引引用，未删除）:', skippedV171.join(', '));
    if (droppedV171.length > 0) console.log('[v1.71] 已删除遗留列/表:', droppedV171.join(', '));
    console.log('[v1.71] 数据库升级完成（清理遗留列与死表）');
  } catch (e) {
    console.error('[v1.71] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.72：知识库全面简化（Q/A 对 → 纯文本，一文件一条）
  // 破坏性迁移：先导 CSV → 加 title/content → 回填 → 删 question/answer/structure_mode → 删 kb_item_versions
  // ============================================================
  try {
    const hasColumn72 = (table, column) => { try { return database.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === column); } catch (e) { return false; } };
    const hasTable72 = (name) => !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
    const legacyKb = hasColumn72('kb_items', 'question') || hasColumn72('kb_items', 'answer')
      || hasColumn72('kb_items', 'structure_mode') || hasTable72('kb_item_versions');
    if (legacyKb) {
      try {
        const exportDir = path.join(DATA_DIR, 'backups', 'manual', 'v1.72-export');
        fs.mkdirSync(exportDir, { recursive: true });
        const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
        const cell = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
        const writeCsv = (table) => {
          if (!hasTable72(table)) return;
          const rows = database.prepare('SELECT * FROM ' + table).all();
          const columns = database.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name);
          const csv = [columns.join(',')].concat(rows.map((row) => columns.map((column) => cell(row[column])).join(','))).join('\n');
          fs.writeFileSync(path.join(exportDir, table + '_' + stamp + '.csv'), csv, 'utf8');
          console.log('[v1.72] 已导出留档 CSV:', table + '_' + stamp + '.csv（' + rows.length + ' 行）');
        };
        ['kb_items', 'kb_item_versions'].forEach(writeCsv);
      } catch (e) {
        console.warn('[v1.72] 导出留档 CSV 失败（继续迁移）:', e.message);
      }
    }
    const addedV172 = [], droppedV172 = [];
    database.transaction(() => {
      for (const column of ['title', 'content']) {
        if (hasColumn72('kb_items', column)) continue;
        database.exec("ALTER TABLE kb_items ADD COLUMN " + column + " TEXT DEFAULT '';");
        addedV172.push('kb_items.' + column);
      }
      // 回填：title = question 前 80 字（无 question 取 answer）；content = '# ' + question + 换行 + answer
      if (hasColumn72('kb_items', 'question') || hasColumn72('kb_items', 'answer')) {
        const q = hasColumn72('kb_items', 'question') ? "COALESCE(question, '')" : "''";
        const a = hasColumn72('kb_items', 'answer') ? "COALESCE(answer, '')" : "''";
        database.exec('UPDATE kb_items SET'
          + " title = CASE WHEN trim(" + q + ") <> '' THEN substr(trim(" + q + '), 1, 80) ELSE substr(trim(' + a + '), 1, 80) END,'
          + " content = CASE WHEN trim(" + q + ") <> '' THEN '# ' || trim(" + q + ') || char(10) || ' + a + ' ELSE ' + a + ' END');
      }
      for (const column of ['question', 'answer', 'structure_mode']) {
        if (!hasColumn72('kb_items', column)) continue;
        database.exec('ALTER TABLE kb_items DROP COLUMN ' + column + ';');
        droppedV172.push('kb_items.' + column);
      }
      if (hasTable72('kb_item_versions')) { database.exec('DROP TABLE IF EXISTS kb_item_versions;'); droppedV172.push('表 kb_item_versions'); }
    })();
    if (addedV172.length > 0) console.log('[v1.72] 知识库补充列:', addedV172.join(', '));
    if (droppedV172.length > 0) console.log('[v1.72] 已删除旧列/表:', droppedV172.join(', '));
    console.log('[v1.72] 知识库已简化为纯文本');
  } catch (e) {
    console.error('[v1.72] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  // ============================================================
  // v1.73：单层账号（去团队/角色治理）+ 去语境/公共只读 + 列/表瘦身
  // 破坏性迁移：先复制 .db 与 CSV 留档，再删 2 表 + 11 列
  // ============================================================
  try {
    const hasColumn73 = (table, column) => {
      try { return database.prepare('PRAGMA table_info(' + table + ')').all().some((c) => c.name === column); } catch (e) { return false; }
    };
    const hasTable73 = (name) => !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
    const legacyColumns73 = [
      ['users', 'team_id'], ['users', 'status'],
      ['projects', 'target_agent_id'], ['projects', 'context_json'], ['projects', 'is_public'], ['projects', 'public_scope'],
      ['model_configs', 'provider'], ['model_configs', 'display_name'], ['model_configs', 'max_context_length'],
      ['companies', 'category'],
    ];
    const legacyRole73 = (() => {
      try { return !!database.prepare("SELECT 1 FROM users WHERE role NOT IN ('superadmin','user') LIMIT 1").get(); } catch (e) { return false; }
    })();
    const legacyV173 = hasTable73('teams') || hasTable73('app_settings')
      || legacyColumns73.some(([table, column]) => hasColumn73(table, column)) || legacyRole73;
    if (legacyV173) {
      const backupDir = path.join(DATA_DIR, 'backups', 'manual');
      const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      // 1) 迁移前数据库副本（v1.73 起启动前快照已下线，这里只做本次迁移的一次性留档）
      try {
        fs.mkdirSync(backupDir, { recursive: true });
        database.pragma('wal_checkpoint(TRUNCATE)');
        const dest = path.join(backupDir, 'pre-v1.73-' + stamp + '.db');
        fs.copyFileSync(DB_PATH, dest);
        const walSide = DB_PATH + '-wal';
        if (fs.existsSync(walSide)) {
          try { if (fs.statSync(walSide).size > 0) fs.copyFileSync(walSide, dest + '-wal'); } catch (e) { /* ignore */ }
        }
        console.log('[v1.73] 迁移前数据库副本:', dest);
      } catch (e) {
        console.warn('[v1.73] 迁移前副本失败（继续迁移）:', e.message);
      }
      // 2) CSV 留档（删列前原值）
      try {
        const exportDir = path.join(backupDir, 'v1.73-export');
        fs.mkdirSync(exportDir, { recursive: true });
        const cell = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
        const writeCsv = (table) => {
          if (!hasTable73(table)) return;
          const rows = database.prepare('SELECT * FROM ' + table).all();
          const columns = database.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name);
          const csv = [columns.join(',')].concat(rows.map((row) => columns.map((column) => cell(row[column])).join(','))).join('\n');
          fs.writeFileSync(path.join(exportDir, table + '_' + stamp + '.csv'), csv, 'utf8');
          console.log('[v1.73] 已导出留档 CSV:', table + '_' + stamp + '.csv（' + rows.length + ' 行）');
        };
        ['teams', 'users', 'projects', 'model_configs', 'companies'].forEach(writeCsv);
      } catch (e) {
        console.warn('[v1.73] 导出留档 CSV 失败（继续迁移）:', e.message);
      }
      // 3) 事务内删表/删列
      const droppedV173 = [];
      database.transaction(() => {
        database.prepare("UPDATE users SET role = 'user' WHERE role NOT IN ('superadmin','user')").run();
        for (const table of ['teams', 'app_settings']) {
          if (!hasTable73(table)) continue;
          database.exec('DROP TABLE IF EXISTS ' + table + ';');
          droppedV173.push('表 ' + table);
        }
        for (const [table, column] of legacyColumns73) {
          if (!hasColumn73(table, column)) continue;
          database.exec('ALTER TABLE ' + table + ' DROP COLUMN ' + column + ';');
          droppedV173.push(table + '.' + column);
        }
      })();
      if (droppedV173.length > 0) console.log('[v1.73] 已删除列/表:', droppedV173.join(', '));
      console.log('[v1.73] 数据库升级完成（单层账号 + 无团队/语境/公共只读）');
    }
  } catch (e) {
    console.error('[v1.73] 数据库升级失败（旧数据保持不变，服务继续运行）:', e.message);
  }

  return database;
}


let db;
try {
  db = initDb();
} catch (e) {
  console.error('[server] 数据库初始化失败，服务无法启动:', e.message);
  console.error('  提示：请检查 data/ 目录权限，或从备份恢复 data/newrock.db');
  process.exit(1);
}
// V5.0：默认超管 ID（旧数据归属 & 公共 Key 提供者；后续所有隔离逻辑依赖）
let ADMIN_USER_ID = '';
try {
  const adminRow = db.prepare("SELECT id FROM users WHERE role = 'superadmin' ORDER BY rowid ASC LIMIT 1").get();
  ADMIN_USER_ID = adminRow ? adminRow.id : '';
} catch (e) {
  console.error('[v5] 查询超管账号失败:', e.message);
}
/** V1.62：全量备份导入后账号可能会变，必须重新解析超管 ID（公共模型/旧数据归属都依赖它） */
function refreshAdminUserId() {
  try {
    const adminRow = db.prepare("SELECT id FROM users WHERE role = 'superadmin' ORDER BY rowid ASC LIMIT 1").get()
      || db.prepare('SELECT id FROM users ORDER BY rowid ASC LIMIT 1').get();
    ADMIN_USER_ID = adminRow ? adminRow.id : '';
  } catch (e) {
    console.error('[v1.62] 刷新超管 ID 失败:', e.message);
  }
}

// ============================================================
// 三、可复用纯函数 / 业务函数（从原插件内联平移）
// ============================================================

/** V1.63 修复：去除大模型返回的 Markdown 代码围栏（此前 /api/ai/polish 因缺少该函数直接 500） */
function stripCodeFence(text) {
  let output = String(text ?? '').trim();
  const fence = output.match(/^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```\s*$/);
  if (fence) output = fence[1].trim();
  return output;
}

// ---------- 3.3 快照组装（原 project-snapshot） ----------

/** 组装：v1.60 单层（系统提示词）直接输出正文；多层时按 LAYER_ORDER 排序 + 标题拼接 */
function assemblePrompt(layers) {
  const list = Array.isArray(layers) ? layers : [];
  const valid = list.filter((l) => l && typeof l === 'object');
  if (valid.length === 1) {
    return String(valid[0].content ?? '');
  }
  const sorted = [...valid].sort((a, b) => LAYER_ORDER.indexOf(a?.layer) - LAYER_ORDER.indexOf(b?.layer));
  return sorted.map((l) => `\n\n### ${l?.name ?? ''} (${l?.layer ?? ''})\n${l?.content ?? ''}`).join('');
}

/** 安全解析 snapshots.module_versions_json（layers）：坏 JSON / 非数组 -> [] */
function safeParseLayers(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/** body.context_data 必须是「对象且非空」才优先于数据库 */


// ---------- 3.5 LLM 调用（阶段二：多模型路由中枢 + .env 自动回退） ----------

// 单次 LLM HTTP 请求超时（阶段二要求 60s）
const LLM_REQUEST_TIMEOUT_MS = 60000;

/** 去除错误信息中的敏感内容（API Key / Bearer Token），确保日志与响应不泄露 Key */
function redactSecrets(text, extraSecrets = []) {
  let output = String(text ?? '');
  const secrets = [process.env[KEY_NAME], ...extraSecrets]
    .filter((secret) => typeof secret === 'string' && secret.trim().length >= 8);
  for (const secret of secrets) {
    output = output.split(secret).join('***');
  }
  return output.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ***');
}

/** 查询当前激活模型（单活：is_active=1 取 rowid 最新一条；异常不抛，回落 .env） */
function getActiveModelConfig() {
  try {
    return db.prepare('SELECT * FROM model_configs WHERE is_active = 1 ORDER BY rowid DESC LIMIT 1').get() || null;
  } catch (e) {
    console.warn('[LLM] 查询 model_configs 失败，回落 .env 配置:', e.message);
    return null;
  }
}

/** V5.0：按用户查询其私有激活模型 */
function getActiveModelConfigForUser(userId) {
  try {
    return db.prepare('SELECT * FROM model_configs WHERE user_id = ? AND is_active = 1 ORDER BY rowid DESC LIMIT 1').get(userId) || null;
  } catch (e) {
    console.warn('[LLM] 查询用户私有模型失败:', e.message);
    return null;
  }
}
/** V5.0：超管公共激活模型（无私有 Key 的用户走此模型 + 试用扣减） */
function getActiveAdminModel() {
  if (!ADMIN_USER_ID) return null;
  return getActiveModelConfigForUser(ADMIN_USER_ID);
}
/** V5.0：原子占用一次免费试用额度（并发安全：UPDATE ... WHERE trial_count < 3） */
function consumeTrialOrThrow(userId) {
  const info = db.prepare('UPDATE users SET trial_count = trial_count + 1 WHERE id = ? AND trial_count < ?').run(userId, TRIAL_LIMIT);
  if (!info || info.changes === 0) {
    throw httpError(403, `免费试用额度已用完（${TRIAL_LIMIT}/${TRIAL_LIMIT}），请配置自己的 API Key`, 'TRIAL_EXHAUSTED');
  }
}
/** V5.0：请求失败补偿——回滚已占用的试用次数 */
function rollbackTrial(userId) {
  try {
    db.prepare('UPDATE users SET trial_count = trial_count - 1 WHERE id = ? AND trial_count > 0').run(userId);
  } catch (e) {
    console.error('[v5] 试用次数回滚失败:', e.message);
  }
}

/** 阶段一 .env 回退配置（base_url/model 默认 deepseek；Key 来自 DEEPSEEK_API_KEY） */
function buildEnvLlmConfig(temperature) {
  return {
    base_url: DEFAULT_LLM_CONFIG.base_url,
    model_name: DEFAULT_LLM_CONFIG.model_name,
    api_key: process.env[KEY_NAME],
    temperature: Number.isFinite(Number(temperature)) ? Number(temperature) : DEFAULT_LLM_CONFIG.temperature,
  };
}

/** 发起一次 Chat Completions 请求（含超时；错误由上层统一脱敏） */
async function requestChatCompletion(config, messages, timeoutOrOptions = LLM_REQUEST_TIMEOUT_MS) {
  const options = timeoutOrOptions && typeof timeoutOrOptions === 'object' ? timeoutOrOptions : { timeoutMs: timeoutOrOptions };
  const timeoutMs = Number.isFinite(Number(options.timeoutMs)) ? Number(options.timeoutMs) : LLM_REQUEST_TIMEOUT_MS;
  const startedAt = Date.now();
  const baseUrl = String(config.base_url || DEFAULT_LLM_CONFIG.base_url).replace(/\/$/, '');
  const apiKey = config.api_key;
  if (!apiKey) throw new Error('未提供 API Key，且环境变量中未找到 DEEPSEEK_API_KEY');
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: config.model_name || DEFAULT_LLM_CONFIG.model_name,
        messages,
        temperature: Number.isFinite(Number(config.temperature)) ? Number(config.temperature) : DEFAULT_LLM_CONFIG.temperature,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LLM 调用失败 (${response.status}): ${String(errorText).slice(0, 500)}`);
    }
    const data = await response.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : null;
    if (typeof content !== 'string') throw new Error('LLM 返回内容为空或格式异常');
    return content;
  } catch (error) {
    throw error;
  }
}

/**
 * 统一 LLM 调用入口（阶段二核心）：
 * 1) 每次调用先查 model_configs 活跃模型（is_active=1，rowid 最新）；
 * 2) 有激活模型 -> 使用其 base_url / model_name / api_key（Key 空则回落 .env）/ temperature；
 * 3) 无激活模型 -> 回落 .env（DEEPSEEK_API_KEY + base_url 默认 deepseek / model deepseek-chat）；
 * 4) DB 模型请求失败 -> 记录 fallback 日志（已脱敏），自动用 .env 配置重试一次，防全盘崩溃。
 * 函数签名保持 chatCompletion(config, messages)，现有 kb/import、ai/polish、models/test、
 * chat/reply 调用点无需改动（config 中的 temperature 仅用于 .env 回退分支）。
 */
async function chatCompletion(config, messages, purpose = 'chat') {
  const callerConfig = { ...DEFAULT_LLM_CONFIG, ...(config || {}) };
  return llmLimit(async () => {
    const contextUserId = (requestContext.getStore() && requestContext.getStore().userId) || '';
    const contextUser = contextUserId ? db.prepare('SELECT * FROM users WHERE id = ?').get(contextUserId) : null;

    // 无登录上下文（仅内部/兼容调用；API 层已被 auth gate 拦截）→ 沿用 V4 全局路由
    if (!contextUser) {
      const activeModel = getActiveModelConfig();
      if (activeModel) {
        try {
          const security = validateModelBaseUrl(activeModel.base_url || DEFAULT_LLM_CONFIG.base_url);
          if (!security.ok) throw new Error('激活模型 Base URL 不安全：' + security.error);
          const key = decryptSecret(activeModel.api_key);
          if (key) {
            return await requestChatCompletion({
              base_url: activeModel.base_url || DEFAULT_LLM_CONFIG.base_url,
              model_name: activeModel.model_name || DEFAULT_LLM_CONFIG.model_name,
              api_key: key,
              temperature: Number.isFinite(Number(activeModel.temperature)) ? Number(activeModel.temperature) : callerConfig.temperature,
            }, messages, { purpose, provider: 'deepseek', routeKind: 'global' });
          }
        } catch (dbError) {
          console.warn('[LLM] DB 激活模型调用失败，自动回落 .env:', redactSecrets(dbError && dbError.message ? dbError.message : dbError));
        }
      }
      return requestChatCompletion(buildEnvLlmConfig(callerConfig.temperature), messages, { purpose, provider: 'env', routeKind: 'global-env' });
    }

    const isSuperadmin = contextUser.role === 'superadmin';
    let route = null; // { kind: 'private'|'public'|'public-env'|'admin-env', row, key }

    // 1) 私有 Key：本人激活模型
    const ownModel = getActiveModelConfigForUser(contextUser.id);
    if (ownModel) {
      const ownKey = decryptSecret(ownModel.api_key);
      if (ownKey) {
        route = { kind: 'private', row: ownModel, key: ownKey };
      } else if (isSuperadmin) {
        const envKey = resolveModelApiKey(ownModel.base_url || DEFAULT_LLM_CONFIG.base_url, '');
        if (envKey) route = { kind: 'admin-env', row: ownModel, key: envKey };
      }
    }

    // 2) 无私有 Key：普通用户使用超管公共 Key（或系统 .env），并消耗一次试用额度
    if (!route && !isSuperadmin) {
      const publicModel = getActiveAdminModel();
      if (publicModel) {
        const publicKey = decryptSecret(publicModel.api_key) || resolveModelApiKey(publicModel.base_url || DEFAULT_LLM_CONFIG.base_url, '');
        if (publicKey) route = { kind: 'public', row: publicModel, key: publicKey };
      }
      if (!route) {
        const envKey = resolveModelApiKey(DEFAULT_LLM_CONFIG.base_url, '');
        if (envKey) route = { kind: 'public-env', row: null, key: envKey };
      }
      if (!route) throw new Error('当前没有可用的公共 API Key，请联系管理员配置');
    }
    // 3) 超管无激活模型：直接使用 .env 系统 Key（不消耗试用）
    if (!route && isSuperadmin) {
      const envConfig = buildEnvLlmConfig(callerConfig.temperature);
      if (!envConfig.api_key) throw new Error('未配置系统 API Key（管理员可在右上角设置页配置 .env Key）');
      route = { kind: 'admin-env', row: null, key: envConfig.api_key };
    }
    if (!route) throw new Error('没有可用的模型路由');

    let dbConfig;
    if (route.row) {
      const baseUrl = route.row.base_url || DEFAULT_LLM_CONFIG.base_url;
      const security = validateModelBaseUrl(baseUrl);
      if (!security.ok) throw new Error('激活模型 Base URL 不安全：' + security.error);
      dbConfig = {
        base_url: baseUrl,
        model_name: route.row.model_name || DEFAULT_LLM_CONFIG.model_name,
        api_key: route.key,
        temperature: Number.isFinite(Number(route.row.temperature)) ? Number(route.row.temperature) : callerConfig.temperature,
      };
    } else {
      dbConfig = buildEnvLlmConfig(callerConfig.temperature);
      dbConfig.api_key = route.key || dbConfig.api_key;
    }

    const usingTrial = route.kind === 'public' || route.kind === 'public-env';
    // 防并发白嫖：原子占用额度（trial_count < 3 才成功，并发竞争失败者直接 403）
    if (usingTrial) consumeTrialOrThrow(contextUser.id);
    console.log(`[LLM] 路由: ${route.kind} (${route.row ? (route.row.model_name || route.row.id) : '.env'}) user=${contextUser.username}${usingTrial ? ' / trial+1' : ''}`);
    try {
      return await requestChatCompletion(dbConfig, messages, { purpose, provider: route.row ? 'deepseek' : 'env', routeKind: route.kind });
    } catch (error) {
      // 大模型报错/超时 → 回滚本次试用扣减
      if (usingTrial) rollbackTrial(contextUser.id);
      if (isSuperadmin && route.kind === 'private') {
        // 管理员私有模型失败 → 仍回落 .env（保持既有韧性；不涉及试用）
        try {
          console.warn('[LLM] 管理员私有模型失败，自动回落 .env:', redactSecrets(error && error.message ? error.message : error, [route.key]));
          return await requestChatCompletion(buildEnvLlmConfig(callerConfig.temperature), messages, { purpose, provider: 'env', routeKind: 'fallback-env' });
        } catch (envError) {
          throw new Error(redactSecrets(envError && envError.message ? envError.message : envError));
        }
      }
      throw new Error(redactSecrets(error && error.message ? error.message : error, [route.key]));
    }
  });
}


/** 用给定配置做一次最小连通性测试（/api/models/test 专用；20s 超时；错误信息已脱敏）
 *  安全：Base URL 必须通过 SSRF 校验；.env 真实 Key 只允许发送给官方 DeepSeek 端点。
 *  V5.0：allowEnvFallback 仅超管可为 true（普通用户不得借用系统 .env Key）。 */
async function testModelConnection({ base_url, model_name, api_key }, options = {}) {
  const startedAt = Date.now();
  const effectiveModelName = model_name || DEFAULT_LLM_CONFIG.model_name;
  const targetBaseUrl = base_url || DEFAULT_LLM_CONFIG.base_url;
  const security = validateModelBaseUrl(targetBaseUrl);
  if (!security.ok) return { success: false, message: security.error };
  const explicitKey = typeof api_key === 'string' ? api_key.trim() : '';
  const effectiveApiKey = explicitKey || (options.allowEnvFallback ? resolveModelApiKey(targetBaseUrl, '') : '');
  if (!effectiveApiKey) {
    return { success: false, message: '该 Base URL 必须显式填写 API Key（普通用户禁止回退系统 .env Key，防 Key 外泄）' };
  }
  try {
    await requestChatCompletion(
      {
        base_url: targetBaseUrl,
        model_name: effectiveModelName,
        api_key: effectiveApiKey,
        temperature: 0,
      },
      [
        { role: 'system', content: '你是一个连接测试助手，只回复"OK"。' },
        { role: 'user', content: 'ping' },
      ],
      20000,
    );
    return { success: true, message: `连接成功（${effectiveModelName}，耗时 ${Date.now() - startedAt}ms）` };
  } catch (error) {
    return { success: false, message: redactSecrets(error && error.message ? error.message : error) };
  }
}


/**
 * v1.60：通用多格式导出（带 UTF-8 BOM，保证 Windows 记事本/Excel 打开不乱码）
 * @param {string} text 导出正文
 * @param {string} format txt | md
 * @param {string} baseName 不含扩展名的文件名
 */
function buildExportResponse(res, text, format, baseName) {
  const safeFormat = format === 'md' ? 'md' : 'txt';
  const contentType = safeFormat === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8';
  const BOM = '﻿';
  const fileName = `${baseName}.${safeFormat}`;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.send(BOM + text);
}

// ============================================================
// 四、Express 应用
// ============================================================

const app = express();
app.disable('x-powered-by');

// 基础安全响应头（防点击劫持/ MIME 嗅探）
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// V1.62 来源白名单：
// - LAN_ACCESS=false（默认）：只允许回环地址，行为与 V1.61 完全一致；
// - LAN_ACCESS=true：额外放行 RFC1918 私有网段与 IPv6 ULA / 链路本地；
// - 任何情况下只认「字面 IP + localhost」，继续拒绝任意域名（保留防 DNS rebinding 能力）。
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
function normalizeHostname(raw) {
  return String(raw || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
}
function isLoopbackHostname(hostname) {
  const host = normalizeHostname(hostname);
  if (!host) return false;
  return LOOPBACK_HOSTS.has(host) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}
function isPrivateIpv4Hostname(host) {
  return /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(host);
}
function isPrivateIpv6Hostname(host) {
  if (!host.includes(':')) return false;
  if (host === '::1') return true;
  if (host.startsWith('fc') || host.startsWith('fd')) return true; // fc00::/7 ULA
  if (/^fe[89ab]/.test(host)) return true; // fe80::/10 链路本地
  const mapped = host.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  return !!(mapped && isPrivateIpv4Hostname(mapped[1]));
}
function isAllowedNetworkHost(hostname) {
  const host = normalizeHostname(hostname);
  if (!host) return false;
  if (isLoopbackHostname(host)) return true;
  if (!LAN_ACCESS) return false;
  return isPrivateIpv4Hostname(host) || isPrivateIpv6Hostname(host);
}
function isLocalOrigin(origin) {
  if (!origin) return true; // curl / 同源请求通常无 Origin
  try { return isAllowedNetworkHost(new URL(origin).hostname); } catch { return false; }
}
// Host 头校验（防 DNS rebinding：攻击者用同端口恶意域名解析到本机后无 Origin 访问 API）
function isLocalHostHeader(hostHeader) {
  const raw = String(hostHeader || '').trim();
  if (!raw) return false;
  try { return isAllowedNetworkHost(new URL('http://' + raw).hostname); } catch { return false; }
}
// 双重防线：非白名单 Origin 或伪造 Host 的 /api 请求一律 403（v1.73 起不再引入 cors 中间件）
app.use('/api', (req, res, next) => {
  if (!isLocalOrigin(req.headers.origin)) {
    return res.status(403).json({ success: false, error: '跨站请求被拒绝：仅允许本机或局域网私有网段访问' });
  }
  if (!isLocalHostHeader(req.headers.host)) {
    return res.status(403).json({ success: false, error: 'Host 不被允许：仅限本机或局域网私有网段访问（防 DNS rebinding）' });
  }
  return next();
});
// JSON body 解析（10MB，覆盖长提示词）
app.use(express.json({ limit: '10mb' }));
// 访问日志（method / path / 状态码 / 耗时）
app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    const elapsed = Date.now() - startedAt;
    console.log(`[API] ${new Date().toISOString()} ${req.method} ${req.originalUrl.split('?')[0]} -> ${res.statusCode} (${elapsed}ms)`);
  });
  next();
});

/** 统一 JSON 响应 */
function sendJson(res, statusCode, data) {
  res.status(statusCode).json(data);
}

// 已注册路由清单（启动时打印数量，便于核对）
const registeredRoutes = [];

// ============================================================
// v1.61：认证会话改用 express-session 默认内存存储（MemoryStore，不持久化、不依赖原生 sqlite3）
// 内网单机系统，重启后重新登录即可；不引入任何第三方会话存储包
// V1.62：会话密钥持久化（不再硬编码），cookie 名与 logout 清理保持一致
const SESSION_SECRET = resolveSessionSecret();
/** V1.66：勾选「记住我」的会话有效期（30 天）；未勾选保持 2 小时 */
const SESSION_COOKIE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
app.use(session({
  name: 'newrock.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: SESSION_COOKIE_MAX_AGE_MS, httpOnly: true, sameSite: 'lax' }
}));
// 为每个请求建立用户上下文（供 chatCompletion 试用扣减/模型路由使用）
app.use((req, res, next) => {
  requestContext.run({ userId: req.session && req.session.userId ? req.session.userId : null }, next);
});

// 白名单：登录页 / 登录注册接口 / 启动配置 / 健康检查；其余未登录访问一律拦截
const AUTH_WHITELIST_PATHS = new Set(['/login.html', '/api/auth/login', '/api/auth/register', '/api/auth/logout', '/api/auth/config', '/api/health']);
// v1.65：品牌 logo / favicon 未登录也要能取（会话过期后硬刷新依赖）
const AUTH_PUBLIC_STATIC_RE = /^\/(logo\.png|favicon\.ico)$/i;
function destroySessionQuietly(req) {
  try { if (req.session) req.session.destroy(() => {}); } catch (e) { /* ignore */ }
}
/** V1.62：解析并校验会话用户（账号状态 + 会话版本），失效立即销毁会话 */
function resolveSessionUser(req) {
  if (req._sessionUser !== undefined) return req._sessionUser;
  const userId = req.session && req.session.userId ? String(req.session.userId) : '';
  if (!userId) { req._sessionUser = null; return null; }
  let user = null;
  try { user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) || null; } catch (e) { user = null; }
  if (!user) {
    destroySessionQuietly(req);
    req._sessionUser = null;
    return null;
  }
  const expected = Number(user.session_version) || 1;
  const actual = Number(req.session && req.session.sv) || 0;
  if (expected !== actual) {
    destroySessionQuietly(req);
    req._sessionUser = null;
    return null;
  }
  req._sessionUser = user;
  return user;
}
function authGate(req, res, next) {
  const requestPath = req.path;
  if (AUTH_WHITELIST_PATHS.has(requestPath) || AUTH_PUBLIC_STATIC_RE.test(requestPath)) return next();
  if (resolveSessionUser(req)) return next();
  if (requestPath.startsWith('/api/')) {
    return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录或会话已过期，请重新登录' });
  }
  return res.redirect(302, '/login.html');
}
app.use(authGate);

function getSessionUser(req) {
  return resolveSessionUser(req);
}
function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    trial_count: Number(user.trial_count) || 0,
    trial_limit: TRIAL_LIMIT,
  };
}
function isValidUsername(username) {
  return /^(1[3-9]\d{9}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(String(username || '').trim());
}

// ============================================================
// V5.0 数据隔离辅助（本人 / 超管；v1.73 起无团队与公共只读）
// ============================================================
/** 当前请求用户（auth gate 保证 /api 已登录；无会话时返回 null，内部调用需自行处理） */
function currentSessionUser(req) {
  return (req && req.user) || getSessionUser(req);
}
/** 某条数据的所有者是否对当前用户可见（本人 / 超管全部） */
function canAccessOwner(ownerUserId, user) {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  return !!ownerUserId && ownerUserId === user.id;
}
/** 校验项目访问权（越权 403，不存在 404） */
function canReadProject(project, user) {
  return !!project && canAccessOwner(project.user_id, user);
}
/** 公司级可见性：只看自己（超管全部） */
function canReadCompany(company, user) {
  return !!company && canAccessOwner(company.user_id, user);
}
function requireProjectAccess(projectId, user) {
  const project = projectId ? db.prepare('SELECT * FROM projects WHERE id = ?').get(String(projectId)) : null;
  if (!project) throw httpError(404, '项目不存在或无权访问');
  if (!canReadProject(project, user)) throw httpError(403, '无权访问该项目');
  return project;
}
/** 写操作校验：先有访问权（v1.73 起无公共只读项目） */
function requireProjectWritable(projectId, user) {
  return requireProjectAccess(projectId, user);
}
/** 已有项目行时的写保护（v1.73：无公共只读，保留以统一调用点） */
function assertProjectWritableByRow(project) {
  return project;
}
/** 校验公司访问权 */
function requireCompanyAccess(companyId, user) {
  const company = companyId ? db.prepare('SELECT * FROM companies WHERE id = ?').get(String(companyId)) : null;
  if (!company) throw httpError(404, '客户/行业不存在或无权访问');
  if (!canAccessOwner(company.user_id, user)) throw httpError(403, '无权访问该客户/行业');
  return company;
}
/** 校验提交记录访问权（优先 user_id，缺失则回落到项目归属） */
function requireSnapshotAccess(snapshotId, user) {
  const snapshot = snapshotId ? db.prepare('SELECT * FROM snapshots WHERE id = ?').get(String(snapshotId)) : null;
  if (!snapshot) throw httpError(404, '提交记录不存在或无权访问');
  let ownerId = snapshot.user_id;
  let projectRow = null;
  if (snapshot.project_id) {
    projectRow = db.prepare('SELECT * FROM projects WHERE id = ?').get(snapshot.project_id) || null;
    if (!ownerId && projectRow) ownerId = projectRow.user_id;
  }
  if (!canAccessOwner(ownerId, user) && !(projectRow && canReadProject(projectRow, user))) throw httpError(403, '无权访问该提交记录');
  return snapshot;
}
/** 校验知识库条目访问权（回落到所属项目） */
function requireKbAccess(kbId, user) {
  const item = kbId ? db.prepare('SELECT * FROM kb_items WHERE id = ?').get(String(kbId)) : null;
  if (!item) throw httpError(404, '知识条目不存在或无权访问');
  const project = item.project_id ? db.prepare('SELECT * FROM projects WHERE id = ?').get(item.project_id) : null;
  if (!project) throw httpError(404, '所属项目不存在');
  if (!canReadProject(project, user)) throw httpError(403, '无权访问该知识条目');
  return { item, project };
}


/**
 * 注册 API 路由：统一方法校验（非允许方法 -> 405 JSON）+ 异常兜底。
 * @param {string[]} methods 允许的方法，如 ['GET'] / ['POST'] / ['GET','POST']
 */
function route(methods, requestPath, handler) {
  const allowed = new Set(methods.map((m) => m.toUpperCase()));
  registeredRoutes.push(`${[...allowed].join('|')} ${requestPath}`);
  app.all(requestPath, async (req, res, next) => {
    if (!allowed.has(req.method)) {
      return sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
    }
    try {
      await handler(req, res, next);
    } catch (e) {
      console.error(`[API 错误] ${req.method} ${requestPath}:`, e.message);
      if (res.headersSent) return res.destroy(e);
      const status = Number(e && (e.status || e.statusCode)) || 500;
      const payload = { success: false, error: e.message };
      if (e && e.code) payload.code = e.code;
      return sendJson(res, status, payload);
    }
  });
}

// ------------------------------------------------------------
// 4.0 V5.0 认证接口（登录 / 注册 / 登出 / 当前用户 / 修改密码）
// ------------------------------------------------------------
/** V1.62：登录失败限流（内存；同一 IP+账号 10 分钟窗口最多 10 次） */
const LOGIN_FAIL_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_FAIL_LIMIT = 10;
const loginFailures = new Map();
function loginAttemptKey(req, username) {
  const ip = String(req.ip || (req.socket && req.socket.remoteAddress) || '');
  return `${ip}|${String(username || '').toLowerCase()}`;
}
function getLoginFailureState(key) {
  const item = loginFailures.get(key);
  if (!item || item.resetAt <= Date.now()) {
    loginFailures.delete(key);
    return { count: 0, resetAt: 0 };
  }
  return item;
}
function recordLoginFailure(key) {
  const now = Date.now();
  // V1.63：失败记录上限保护，防止长期运行内存无限增长
  if (loginFailures.size > 10000) {
    for (const [k, v] of loginFailures) {
      if (!v || v.resetAt <= now) loginFailures.delete(k);
    }
    if (loginFailures.size > 10000) loginFailures.clear();
  }
  const item = getLoginFailureState(key);
  const next = item.count > 0 ? item : { count: 0, resetAt: now + LOGIN_FAIL_WINDOW_MS };
  next.count += 1;
  loginFailures.set(key, next);
  return next;
}

/** 启动配置（登录页页脚据此显示版本/模式；公开接口） */
route(['GET'], '/api/auth/config', async (req, res) => {
  return sendJson(res, 200, {
    success: true,
    data: { lan_mode: LAN_ACCESS, version: APP_VERSION },
  });
});

route(['POST'], '/api/auth/login', async (req, res) => {
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  /** V1.66：记住我——勾选后会话延长到 30 天；未勾选维持 2 小时 */
  const remember = body.remember === true || body.remember === 1 || body.remember === '1' || body.remember === 'true';
  if (!username || !password) return sendJson(res, 400, { success: false, error: '请输入账号和密码' });
  const failKey = loginAttemptKey(req, username);
  const failState = getLoginFailureState(failKey);
  if (failState.count >= LOGIN_FAIL_LIMIT) {
    const retrySeconds = Math.max(1, Math.ceil((failState.resetAt - Date.now()) / 1000));
    return sendJson(res, 429, { success: false, code: 'LOGIN_LOCKED', error: `登录失败次数过多，请 ${retrySeconds} 秒后重试` });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    recordLoginFailure(failKey);
    return sendJson(res, 401, { success: false, error: '账号或密码错误' });
  }
  loginFailures.delete(failKey);
  try {
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
  } catch (e) { /* 最后登录时间失败不影响登录 */ }
  req.session.regenerate((regenErr) => {
    if (regenErr) return sendJson(res, 500, { success: false, error: '会话保存失败，请重试' });
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.sv = Number(user.session_version) || 1;
    req.session.cookie.maxAge = remember ? REMEMBER_ME_MAX_AGE_MS : SESSION_COOKIE_MAX_AGE_MS;
    req.session.save((err) => {
      if (err) return sendJson(res, 500, { success: false, error: '会话保存失败，请重试' });
      return sendJson(res, 200, { success: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) });
    });
  });
});

route(['POST'], '/api/auth/logout', async (req, res) => {
  const user = getSessionUser(req);
  req.session.destroy(() => {
    res.clearCookie('newrock.sid');
    return sendJson(res, 200, { success: true, message: '已退出登录' });
  });
});

route(['GET'], '/api/auth/me', async (req, res) => {
  const user = getSessionUser(req);
  if (!user) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录或会话已过期' });
  return sendJson(res, 200, { success: true, user: publicUser(user) });
});

/** V1.62：健康检查（公开接口，供自启/监控探活；只做最小 DB 检查） */
route(['GET'], '/api/health', async (req, res) => {
  let dbOk = false;
  try { db.prepare('SELECT 1').get(); dbOk = true; } catch (e) { dbOk = false; }
  return sendJson(res, dbOk ? 200 : 503, {
    success: dbOk,
    status: dbOk ? 'ok' : 'degraded',
    version: APP_VERSION,
    uptime_s: Math.round(process.uptime()),
    db_ok: dbOk,
    mode: LAN_ACCESS ? 'lan' : 'local',
    port: PORT,
  });
});

route(['POST'], '/api/auth/change-password', async (req, res) => {
  const user = getSessionUser(req);
  if (!user) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录或会话已过期' });
  const body = req.body || {};
  const oldPassword = typeof body.old_password === 'string' ? body.old_password : '';
  const newPassword = typeof body.new_password === 'string' ? body.new_password : '';
  if (!bcrypt.compareSync(oldPassword, user.password_hash)) {
    return sendJson(res, 400, { success: false, error: '原密码不正确' });
  }
  if (newPassword.length < 6) return sendJson(res, 400, { success: false, error: '新密码至少 6 位' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), user.id);
  return sendJson(res, 200, { success: true, message: '密码已修改' });
});

// ------------------------------------------------------------
// ------------------------------------------------------------
// 4.0.1 账号管理（v1.73：只保留新建账号 / 重置密码）
// ------------------------------------------------------------
/** 管理端可见的用户行（v1.73：无团队/状态） */
function toAdminUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    created_at: row.created_at || '',
    last_login_at: row.last_login_at || '',
  };
}

route(['GET'], '/api/admin/users', async (req, res) => {
  const user = currentSessionUser(req);
  if (!user || user.role !== 'superadmin') return sendJson(res, 403, { success: false, error: '需要超级管理员权限' });
  const rows = db.prepare('SELECT id, username, role, created_at, last_login_at FROM users ORDER BY created_at ASC').all();
  sendJson(res, 200, { success: true, data: rows.map(toAdminUserRow) });
});

/** 管理员创建账号（唯一建号入口；角色固定普通用户） */
route(['POST'], '/api/admin/users/create', async (req, res) => {
  const admin = currentSessionUser(req);
  if (!admin || admin.role !== 'superadmin') return sendJson(res, 403, { success: false, error: '需要超级管理员权限' });
  const body = req.body || {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!isValidUsername(username)) return sendJson(res, 400, { success: false, error: '请输入正确的手机号或邮箱作为账号' });
  if (password.length < 6) return sendJson(res, 400, { success: false, error: '密码至少 6 位' });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return sendJson(res, 409, { success: false, error: '该账号已存在' });
  }
  const id = 'user-' + crypto.randomUUID().split('-')[0];
  try {
    db.prepare('INSERT INTO users (id, username, password_hash, role, trial_count, created_at, session_version, last_login_at) VALUES (?, ?, ?, ?, 0, ?, 1, \'\')')
      .run(id, username, bcrypt.hashSync(password, 10), 'user', new Date().toISOString());
  } catch (e) {
    return sendJson(res, 409, { success: false, error: '创建失败：账号已存在' });
  }
  return sendJson(res, 200, { success: true, id, message: '账号已创建' });
});

route(['POST'], '/api/admin/users/reset-password', async (req, res) => {
  const admin = currentSessionUser(req);
  if (!admin || admin.role !== 'superadmin') return sendJson(res, 403, { success: false, error: '需要超级管理员权限' });
  const targetId = typeof (req.body || {}).user_id === 'string' ? req.body.user_id.trim() : '';
  const target = targetId ? db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) : null;
  if (!target) return sendJson(res, 404, { success: false, error: '用户不存在' });
  if (target.role === 'superadmin' && target.id !== admin.id) {
    return sendJson(res, 403, { success: false, error: '不能重置其他超管密码' });
  }
  db.prepare('UPDATE users SET password_hash = ?, session_version = COALESCE(session_version, 1) + 1 WHERE id = ?')
    .run(bcrypt.hashSync('123456', 10), target.id);
  sendJson(res, 200, { success: true, message: '密码已重置为 123456，该账号在线会话已失效' });
});

route(['POST'], '/api/admin/backups/run', async (req, res) => {
  const admin = currentSessionUser(req);
  if (!admin || admin.role !== 'superadmin') return sendJson(res, 403, { success: false, error: '仅超级管理员可手动备份' });
  try {
    const file = await createDatabaseBackup();
    return sendJson(res, 200, { success: true, file: path.basename(file), message: '备份已完成' });
  } catch (e) {
    console.error('[backup] 手动备份失败:', e.message);
    return sendJson(res, 500, { success: false, error: '备份失败：' + e.message });
  }
});



// ------------------------------------------------------------
// 4.2 知识库接口
// ------------------------------------------------------------

/**
 * v1.72：导入知识库——一个文件 = 一条记录，原样保存文本（不解析、不调大模型、不切块）
 * 入参：{ project_id, file_name, text }；单条正文上限 64KB
 */
route(['POST'], '/api/kb/import', async (req, res) => {
  const body = req.body || {};
  const projectId = typeof body.project_id === 'string' ? body.project_id.trim() : '';
  if (!projectId) return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim()) return sendJson(res, 400, { success: false, error: '文件内容不能为空' });
  if (Buffer.byteLength(text, 'utf8') > KB_IMPORT_MAX_BYTES) {
    return sendJson(res, 400, { success: false, code: 'KB_ITEM_TOO_LARGE', error: '单条内容超过 64KB 上限，请拆分后再上传' });
  }
  const user = currentSessionUser(req);
  const project = requireProjectWritable(projectId, user);
  const rawName = typeof body.file_name === 'string' ? body.file_name.trim() : '';
  const title = (rawName.replace(/\.[^.]+$/, '') || '未命名文档').slice(0, 120);
  const itemId = 'kb-' + crypto.randomUUID().split('-')[0];
  db.prepare('INSERT INTO kb_items (id, project_id, title, content, user_id) VALUES (?, ?, ?, ?, ?)')
    .run(itemId, projectId, title, text, project.user_id || user.id);
  sendJson(res, 200, { success: true, id: itemId, title, message: '已导入 1 条知识' });
});

/**
 * v1.60：知识库导出（.txt / .md，带 BOM）；v1.72 起按 title + content 拼接
 * GET /api/kb/export?project_id=&format=txt|md
 */
route(['GET'], '/api/kb/export', async (req, res) => {
  const projectId = req.query.project_id || '';
  const format = String(req.query.format || 'txt');
  if (!projectId) return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  requireProjectAccess(projectId, currentSessionUser(req));
  const project = db.prepare('SELECT name FROM projects WHERE id = ?').get(projectId);
  const rows = db.prepare('SELECT id, title, content FROM kb_items WHERE project_id = ? ORDER BY rowid ASC').all(projectId);
  const head = `知识库导出 - ${project ? project.name : projectId}`;
  const stamp = new Date().toLocaleString('zh-CN');
  let text;
  if (format === 'md') {
    const lines = [`# ${head}`, `> 共 ${rows.length} 条，导出时间 ${stamp}`, ''];
    rows.forEach((r) => lines.push(`## ${r.title || '未命名文档'}`, '', String(r.content || ''), ''));
    text = lines.join('\n');
  } else {
    const lines = [head, `共 ${rows.length} 条 | 导出时间 ${stamp}`, ''];
    rows.forEach((r, i) => lines.push(`【${i + 1}】${r.title || '未命名文档'}`, String(r.content || ''), ''));
    text = lines.join('\n');
  }
  buildExportResponse(res, text, format, `知识库-${project ? project.name : projectId}`);
});

route(['GET'], '/api/kb/list', async (req, res) => {
  const projectId = req.query.project_id || '';
  if (!projectId) return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  requireProjectAccess(projectId, currentSessionUser(req));
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.page_size) || 50));
  const keyword = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const where = ['project_id = ?'];
  const params = [String(projectId)];
  if (keyword) {
    const escaped = keyword.replace(/[\\%_]/g, (ch) => '\\' + ch);
    where.push("(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')");
    params.push('%' + escaped + '%', '%' + escaped + '%');
  }
  const whereSql = where.join(' AND ');
  const totalRow = db.prepare(`SELECT COUNT(*) AS c FROM kb_items WHERE ${whereSql}`).get(...params);
  const total = totalRow ? Number(totalRow.c) || 0 : 0;
  const offset = (page - 1) * pageSize;
  const rows = db.prepare(`SELECT id, title, content FROM kb_items WHERE ${whereSql} ORDER BY rowid ASC LIMIT ? OFFSET ?`).all(...params, pageSize, offset);
  sendJson(res, 200, { success: true, data: rows, total, page, page_size: pageSize });
});

route(['POST'], '/api/kb/delete', async (req, res) => {
  const body = req.body || {};
  if (!body.id) return sendJson(res, 400, { error: '缺少 ID' });
  const user = currentSessionUser(req);
  const kbAccess = requireKbAccess(body.id, user);
  assertProjectWritableByRow(kbAccess.project, user);
  deleteKbItemCascade(body.id);
  sendJson(res, 200, { success: true, message: '已删除（不可恢复）' });
});

// 知识库在线编辑（v1.72：仅标题 + 正文，不再写版本记录）
route(['POST'], '/api/kb/update', async (req, res) => {
  const body = req.body || {};
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) return sendJson(res, 400, { success: false, error: '缺少 id' });
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content : '';
  if (!title) return sendJson(res, 400, { success: false, error: '标题不能为空' });
  if (!content.trim()) return sendJson(res, 400, { success: false, error: '正文不能为空' });
  if (Buffer.byteLength(content, 'utf8') > KB_IMPORT_MAX_BYTES) {
    return sendJson(res, 400, { success: false, code: 'KB_ITEM_TOO_LARGE', error: '单条内容超过 64KB 上限，请拆分后保存' });
  }

  const kbUser = currentSessionUser(req);
  const kbAccess = requireKbAccess(id, kbUser);
  assertProjectWritableByRow(kbAccess.project, kbUser);
  db.prepare('UPDATE kb_items SET title = ?, content = ? WHERE id = ?').run(title.slice(0, 120), content, id);

  sendJson(res, 200, { success: true, message: '更新成功' });
});

// ------------------------------------------------------------
// 4.3 快照接口
// ------------------------------------------------------------

route(['POST'], '/api/snapshots/create', async (req, res) => {
  const { project_id, layers, remark } = req.body || {};
  if (!project_id || typeof project_id !== 'string') return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  // 权限校验优先于 body 校验：越权请求必须优先 403（QA F2 修复）
  const snapshotUser = currentSessionUser(req);
  requireProjectWritable(project_id, snapshotUser);
  if (!Array.isArray(layers)) return sendJson(res, 400, { success: false, error: 'layers 必须是数组' });

  // v1.60：版本备注，统一转字符串并 trim，超长截断，防止异常输入
  const snapshotRemark = typeof remark === 'string' ? remark.trim().slice(0,200) : '';

  const prompt = assemblePrompt(layers);

  const snapshotId = 'snap-' + crypto.randomUUID().split('-')[0];
  const now = new Date().toISOString();
  // v1.71：已删除 eval_pass / eval_score / eval_run_id 三列，提交只写提示词正文
  db.prepare('INSERT INTO snapshots (id, project_id, module_versions_json, final_prompt_content, created_at, user_id, remark) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(snapshotId, project_id, JSON.stringify(layers), prompt, now, snapshotUser.id, snapshotRemark);

  sendJson(res, 200, {
    success: true,
    snapshot_id: snapshotId,
    final_prompt: prompt,
    message: '提交成功',
  });
});

route(['GET'], '/api/snapshots/list', async (req, res) => {
  if (!req.query.project_id) return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  requireProjectAccess(req.query.project_id, currentSessionUser(req));
  const rows = db.prepare("SELECT id, created_at, remark FROM snapshots WHERE project_id = ? ORDER BY created_at DESC").all(req.query.project_id);
  sendJson(res, 200, { success: true, data: rows });
});

route(['GET'], '/api/snapshots/detail', async (req, res) => {
  const body = req.body || {};
  const id = req.query.id || body.id;
  if (!id) return sendJson(res, 400, { success: false, error: '缺少 id' });
  requireSnapshotAccess(id, currentSessionUser(req));
  const row = db.prepare('SELECT id, project_id, final_prompt_content, created_at, module_versions_json, remark FROM snapshots WHERE id = ?').get(id);
  if (!row) return sendJson(res, 404, { success: false, error: '提交记录不存在' });
  sendJson(res, 200, {
    success: true,
    data: {
      id: row.id,
      project_id: row.project_id,
      final_prompt_content: row.final_prompt_content,
      created_at: row.created_at,
      remark: row.remark || '',
      layers: safeParseLayers(row.module_versions_json),
    },
  });
});

route(['POST'], '/api/snapshots/delete', async (req, res) => {
  const { id } = req.body || {};
  if (!id || typeof id !== 'string') return sendJson(res, 400, { success: false, error: '缺少 id' });
  const delUser = currentSessionUser(req);
  // 先确认快照存在且当前用户有访问权（requireSnapshotAccess 返回快照行）
  const snapshot = requireSnapshotAccess(id, delUser);
  // 再确认其所属项目可写（公共只读项目禁止删除）
  if (snapshot.project_id) requireProjectWritable(snapshot.project_id, delUser);
  deleteSnapshotCascade(id);
  sendJson(res, 200, { success: true, deleted: 1, id, message: '已删除（不可恢复）' });
});

/**
 * V1.65：手动编辑提交记录的「版本备注」（空串 = 清空）
 * 入参：{ id, remark }；权限：可读该记录 且 所属项目可写（共享只读/公共项目 403）
 */
route(['POST'], '/api/snapshots/update-remark', async (req, res) => {
  const body = req.body || {};
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) return sendJson(res, 400, { success: false, error: '缺少 id' });
  if (body.remark !== undefined && typeof body.remark !== 'string') {
    return sendJson(res, 400, { success: false, error: 'remark 必须是字符串' });
  }
  const remark = typeof body.remark === 'string' ? body.remark.trim().slice(0, 200) : '';
  const user = currentSessionUser(req);
  const snapshot = requireSnapshotAccess(id, user);
  if (snapshot.project_id) requireProjectWritable(snapshot.project_id, user);
  const info = db.prepare('UPDATE snapshots SET remark = ? WHERE id = ?').run(remark, id);
  if (!info || info.changes === 0) return sendJson(res, 404, { success: false, error: '提交记录不存在' });
  sendJson(res, 200, { success: true, id, remark, message: '版本备注已更新' });
});

route(['POST'], '/api/prompt/assemble', async (req, res) => {
  const { project_id, layers } = req.body || {};
  if (!Array.isArray(layers)) return sendJson(res, 400, { success: false, error: 'layers 必须是数组' });
  if (project_id) requireProjectAccess(project_id, currentSessionUser(req));

  sendJson(res, 200, {
    success: true,
    final_prompt: assemblePrompt(layers),
  });
});


// ------------------------------------------------------------
// 4.4 公司 / 项目接口
// ------------------------------------------------------------

// ============================================================
// V1.69：物理删除辅助（回收站已移除，删除即不可恢复，带级联）
// ============================================================
/** 删除提交记录（物理删除，立即不可恢复） */
function deleteSnapshotCascade(snapshotId) {
  db.prepare('DELETE FROM snapshots WHERE id = ?').run(snapshotId);
}
/** 删除知识条目（物理删除，立即不可恢复；v1.72 起无版本表，单行删除） */
function deleteKbItemCascade(itemId) {
  db.prepare('DELETE FROM kb_items WHERE id = ?').run(itemId);
}
/** 删除项目（物理级联：知识库 + 提交记录 + 置顶） */
function deleteProjectCascade(projectId) {
  let kbCount = 0;
  let snapshotCount = 0;
  db.transaction(() => {
    kbCount = db.prepare('DELETE FROM kb_items WHERE project_id = ?').run(projectId).changes;
    snapshotCount = db.prepare('DELETE FROM snapshots WHERE project_id = ?').run(projectId).changes;
    db.prepare('DELETE FROM project_pins WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
  })();
  return { kb: kbCount, snapshots: snapshotCount };
}
/** 删除公司（物理级联：旗下项目 → 知识库/提交记录 + 置顶） */
function deleteCompanyCascade(companyId) {
  let projectCount = 0;
  db.transaction(() => {
    const projectIds = db.prepare('SELECT id FROM projects WHERE company_id = ?').all(companyId).map((r) => r.id);
    projectCount = projectIds.length;
    for (const pid of projectIds) deleteProjectCascade(pid);
    db.prepare('DELETE FROM company_pins WHERE company_id = ?').run(companyId);
    db.prepare('DELETE FROM companies WHERE id = ?').run(companyId);
  })();
  return { projects: projectCount };
}

route(['GET'], '/api/companies', async (req, res) => {
  const user = currentSessionUser(req);
  const companies = db.prepare("SELECT * FROM companies ORDER BY rowid ASC").all();
  // 可见性统一走 canReadProject（含所有者 / 公共 / 客户级与项目级只读授权）
  const visibleProjects = db.prepare("SELECT * FROM projects").all().filter((project) => canReadProject(project, user));
  const visible = companies.filter((company) => canAccessOwner(company.user_id, user) || visibleProjects.some((project) => String(project.company_id || '') === company.id));
  // V1.63：公司置顶按用户隔离
  const pinnedSet = new Set();
  try {
    for (const row of db.prepare('SELECT company_id FROM company_pins WHERE user_id = ?').all(user.id)) pinnedSet.add(row.company_id);
  } catch (e) { /* ignore */ }
  sendJson(res, 200, { success: true, data: visible.map((company) => ({ ...company, pinned: pinnedSet.has(company.id) ? 1 : 0 })) });
});

route(['POST'], '/api/companies/create', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return sendJson(res, 400, { success: false, error: '名称不能为空' });
  const id = 'comp-' + crypto.randomUUID().split('-')[0];
  db.prepare('INSERT INTO companies (id, name, user_id) VALUES (?, ?, ?)').run(id, name, user.id);
  sendJson(res, 200, { success: true, id, message: '创建成功' });
});

route(['POST'], '/api/companies/update', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  requireCompanyAccess(body.id, user);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return sendJson(res, 400, { success: false, error: '名称不能为空' });
  db.prepare('UPDATE companies SET name = ? WHERE id = ?').run(name, body.id);
  sendJson(res, 200, { success: true, message: '修改成功' });
});


/** 给项目行补充 pinned（前端置顶分区依赖） */
function decorateProjectsForUser(rows, user) {
  const pinned = new Set();
  try {
    for (const row of db.prepare('SELECT project_id FROM project_pins WHERE user_id = ?').all(user.id)) pinned.add(row.project_id);
  } catch (e) { /* ignore */ }
  return rows.map((row) => ({ ...row, pinned: pinned.has(row.id) ? 1 : 0 }));
}

route(['GET'], '/api/projects', async (req, res) => {
  const user = currentSessionUser(req);
  const rows = db.prepare("SELECT * FROM projects ORDER BY rowid ASC").all().filter((project) => canReadProject(project, user));
  sendJson(res, 200, { success: true, data: decorateProjectsForUser(rows, user) });
});

route(['POST'], '/api/projects/create', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return sendJson(res, 400, { success: false, error: '项目名称不能为空' });
  const companyId = typeof body.company_id === 'string' ? body.company_id.trim() : '';
  if (companyId) requireCompanyAccess(companyId, user);
  const id = 'proj-' + crypto.randomUUID().split('-')[0];
  db.prepare('INSERT INTO projects (id, company_id, name, user_id) VALUES (?, ?, ?, ?)').run(id, companyId, name, user.id);
  sendJson(res, 200, { success: true, id, message: '创建成功' });
});

route(['POST'], '/api/projects/update', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  requireProjectWritable(body.id, user);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return sendJson(res, 400, { success: false, error: '名称不能为空' });
  db.prepare('UPDATE projects SET name = ? WHERE id = ?').run(name, body.id);
  sendJson(res, 200, { success: true, message: '修改成功' });
});

route(['POST'], '/api/projects/delete', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  requireProjectWritable(body.id, user);
  const result = deleteProjectCascade(body.id);
  sendJson(res, 200, { success: true, message: '已删除（不可恢复）', kb: result.kb, snapshots: result.snapshots });
});

// ---------- V1.62：项目置顶（每用户各自一套） ----------
route(['POST'], '/api/projects/pin', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  const projectId = typeof body.project_id === 'string' ? body.project_id.trim() : '';
  if (!projectId) return sendJson(res, 400, { success: false, error: '缺少 project_id' });
  requireProjectAccess(projectId, user);
  const pinned = body.pinned === true || body.pinned === 1 || body.pinned === '1';
  if (pinned) {
    db.prepare('INSERT OR IGNORE INTO project_pins (id, user_id, project_id, created_at) VALUES (?, ?, ?, ?)')
      .run('pin-' + crypto.randomUUID().split('-')[0], user.id, projectId, new Date().toISOString());
  } else {
    db.prepare('DELETE FROM project_pins WHERE user_id = ? AND project_id = ?').run(user.id, projectId);
  }
  sendJson(res, 200, { success: true, pinned: pinned ? 1 : 0, message: pinned ? '已置顶' : '已取消置顶' });
});

/** V1.63：父级公司置顶（以公司名义把公司及其全部项目置顶，按用户隔离） */
route(['POST'], '/api/companies/pin', async (req, res) => {
  const body = req.body || {};
  const user = currentSessionUser(req);
  const companyId = typeof body.company_id === 'string' ? body.company_id.trim() : '';
  if (!companyId) return sendJson(res, 400, { success: false, error: '缺少 company_id' });
  const company = db.prepare("SELECT * FROM companies WHERE id = ?").get(companyId);
  if (!company) return sendJson(res, 404, { success: false, error: '客户/行业不存在或无权访问' });
  if (!canReadCompany(company, user)) return sendJson(res, 403, { success: false, error: '无权访问该客户/行业' });
  const pinned = body.pinned === true || body.pinned === 1 || body.pinned === '1';
  if (pinned) {
    db.prepare('INSERT OR IGNORE INTO company_pins (id, user_id, company_id, created_at) VALUES (?, ?, ?, ?)')
      .run('cpin-' + crypto.randomUUID().split('-')[0], user.id, companyId, new Date().toISOString());
  } else {
    db.prepare('DELETE FROM company_pins WHERE user_id = ? AND company_id = ?').run(user.id, companyId);
  }
  sendJson(res, 200, { success: true, pinned: pinned ? 1 : 0, message: pinned ? '已按公司置顶全部内容' : '已取消公司置顶' });
});

// ---------- V1.63：项目所有权移交（v1.73 已下线） ----------


// ------------------------------------------------------------
// 4.5 发布门禁导出（CQO 生产级：PROJECT_NAME 实时读 DB + no-store + 去首部换行）
// ------------------------------------------------------------

route(['GET'], '/api/gate/export', async (req, res) => {
  const snapshotId = req.query.snapshot_id;
  const format = String(req.query.format || 'txt');
  requireSnapshotAccess(snapshotId, currentSessionUser(req));

  const snap = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(snapshotId);
  if (!snap) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Snapshot Not Found');
  }

  // 项目名称必须在导出时实时从 DB 读取（重命名后旧快照同步生效），并清洗换行注入
  const project = db.prepare('SELECT name FROM projects WHERE id = ?').get(snap.project_id);
  const projectName = String((project && project.name) || '(未命名项目)').replace(/[\r\n]+/g, ' ').trim() || '(未命名项目)';
  const promptBody = String(snap.final_prompt_content || '').replace(/^\n+/, '');
  const isMd = format === 'md';
  const safeFormat = isMd ? 'md' : 'txt';
  const BOM = '﻿';

  let content;
  if (isMd) {
    const metaHeader = `# 提交记录导出 ${snap.id}\n\n- **项目 ID**：${snap.project_id}\n- **项目名称**：${projectName}\n- **生成时间**：${snap.created_at}\n\n---\n\n`;
    content = metaHeader + promptBody;
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  } else {
    const metaHeader = `# SNAPSHOT: ${snap.id}\n# PROJECT_ID: ${snap.project_id}\n# PROJECT_NAME: ${projectName}\n# CREATED_AT: ${snap.created_at}\n\n`;
    content = metaHeader + promptBody;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  }
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${snap.id}.${safeFormat}`)}`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(BOM + content);
});


// ------------------------------------------------------------
// 4.8 多模型路由中枢（阶段二；v1.73 起 .env Key 只读、由文件维护）
// ------------------------------------------------------------

/** DB 行 -> 对外模型对象（解密后仅展示 mask，绝不返回完整 api_key） */
function toPublicModel(row) {
  const plainKey = decryptSecret(row.api_key);
  const hasKey = typeof plainKey === 'string' && plainKey.trim().length > 0;
  return {
    id: row.id,
    base_url: row.base_url,
    model_name: row.model_name,
    is_active: row.is_active, // 保持 DB 原始 1/0，前端用 Number(is_active) === 1 判断
    temperature: row.temperature,
    has_key: hasKey,
    masked_key: hasKey ? maskKeyForDisplay(row.api_key) : '',
  };
}

route(['GET'], '/api/models', async (req, res) => {
  const currentUser = getSessionUser(req);
  if (!currentUser) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录' });
  const rows = currentUser.role === 'superadmin'
    ? db.prepare('SELECT * FROM model_configs ORDER BY rowid ASC').all()
    : db.prepare('SELECT * FROM model_configs WHERE user_id = ? ORDER BY rowid ASC').all(currentUser.id);
  // 超管能看到全员模型：额外标注归属，便于区分
  let ownerNames = null;
  if (currentUser.role === 'superadmin') {
    ownerNames = new Map();
    try {
      for (const user of db.prepare('SELECT id, username FROM users').all()) ownerNames.set(user.id, user.username || '');
    } catch (e) { /* ignore */ }
  }
  const data = rows.map((row) => {
    const model = toPublicModel(row);
    if (ownerNames) model.owner_username = ownerNames.get(row.user_id) || row.user_id || '';
    return model;
  });
  sendJson(res, 200, { success: true, data });
});

route(['POST'], '/api/models/save', async (req, res) => {
  const currentUser = getSessionUser(req);
  if (!currentUser) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录' });
  const body = req.body || {};
  // v1.73：provider / display_name / max_context_length 已从库里删除，模型一律 DeepSeek
  // base_url 可省略（缺省官方端点）；显式传入仍走 SSRF 校验（QA/mock / 私有网关需要）
  const rawBaseUrl = typeof body.base_url === 'string' && body.base_url.trim() ? body.base_url.trim() : DEFAULT_LLM_CONFIG.base_url;
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const modelName = typeof body.model_name === 'string' && body.model_name.trim() ? body.model_name.trim() : DEFAULT_LLM_CONFIG.model_name;
  const urlSecurity = validateModelBaseUrl(baseUrl);
  if (!urlSecurity.ok) {
    return sendJson(res, 400, { success: false, error: 'base_url 不安全：' + urlSecurity.error });
  }

  const temperatureNumber = Number(body.temperature);
  const temperature = Number.isFinite(temperatureNumber) ? temperatureNumber : DEFAULT_LLM_CONFIG.temperature;
  const incomingId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : '';
  const apiKeyInput = typeof body.api_key === 'string' ? body.api_key.trim() : '';
  const isActiveSpecified = body.is_active !== undefined;
  const wantActive = body.is_active === true || body.is_active === 1 || body.is_active === '1' || body.is_active === 'true';

  const existing = incomingId ? db.prepare('SELECT * FROM model_configs WHERE id = ?').get(incomingId) : null;
  if (existing && existing.user_id && existing.user_id !== currentUser.id && currentUser.role !== 'superadmin') {
    return sendJson(res, 403, { success: false, error: '无权修改他人的模型配置' });
  }
  const id = incomingId || 'model-' + crypto.randomUUID().split('-')[0];
  // Key 防覆盖：前端回显的 masked Key（含 *）或留空都表示“未修改”，严禁写入星号/空值覆盖原加密 Key
  const keepExistingKey = !apiKeyInput || apiKeyInput.includes('*');
  const existingPlainKey = existing ? decryptSecret(existing.api_key) : '';
  const apiKeyPlain = keepExistingKey ? existingPlainKey : apiKeyInput;
  const apiKeyStored = keepExistingKey ? (existing ? existing.api_key : '') : encryptSecret(apiKeyInput);
  if (!apiKeyPlain && !urlSecurity.isEnvKeyAllowed) {
    return sendJson(res, 400, { success: false, error: '非官方 Base URL 必须填写 API Key（不允许使用 .env 回退，防 Key 外泄）' });
  }

  // V1.62：首次配置且当前没有激活模型时自动激活，避免「配了 Key 还在扣试用」
  const hasActiveModel = !!db.prepare('SELECT 1 FROM model_configs WHERE user_id = ? AND is_active = 1 LIMIT 1').get(currentUser.id);
  const autoActivate = !existing && !wantActive && !hasActiveModel;
  const effectiveActive = wantActive || autoActivate;

  // 单活模型：仅重置当前用户自己的模型（多租户互不影响）
  if (effectiveActive) db.prepare('UPDATE model_configs SET is_active = 0 WHERE user_id = ?').run(currentUser.id);

  if (existing) {
    const isActive = isActiveSpecified ? (wantActive ? 1 : 0) : existing.is_active;
    db.prepare('UPDATE model_configs SET base_url = ?, api_key = ?, model_name = ?, temperature = ?, is_active = ? WHERE id = ?')
      .run(baseUrl, apiKeyStored, modelName, temperature, isActive, id);
    return sendJson(res, 200, { success: true, message: '模型配置已更新', id, is_active: isActive });
  }

  db.prepare('INSERT INTO model_configs (id, base_url, api_key, model_name, temperature, is_active, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, baseUrl, apiKeyStored, modelName, temperature, effectiveActive ? 1 : 0, currentUser.id);
  sendJson(res, 200, {
    success: true,
    message: autoActivate ? '模型配置已保存并自动设为当前模型' : '模型配置已保存',
    id,
    is_active: effectiveActive ? 1 : 0,
    auto_activated: autoActivate,
  });
});

/** V1.62：删除模型配置（个人 Key 自助管理的必要能力；删除激活模型时自动启用剩余最后一个） */
route(['POST'], '/api/models/delete', async (req, res) => {
  const currentUser = getSessionUser(req);
  if (!currentUser) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录' });
  const id = typeof (req.body || {}).id === 'string' ? req.body.id.trim() : '';
  if (!id) return sendJson(res, 400, { success: false, error: '缺少模型 id' });
  const row = db.prepare('SELECT * FROM model_configs WHERE id = ?').get(id);
  if (!row) return sendJson(res, 404, { success: false, error: '模型配置不存在' });
  if (row.user_id && row.user_id !== currentUser.id && currentUser.role !== 'superadmin') {
    return sendJson(res, 403, { success: false, error: '无权删除他人的模型配置' });
  }
  db.prepare('DELETE FROM model_configs WHERE id = ?').run(id);
  const ownerId = row.user_id || currentUser.id;
  try {
    const stillActive = db.prepare('SELECT 1 FROM model_configs WHERE user_id = ? AND is_active = 1 LIMIT 1').get(ownerId);
    if (!stillActive) {
      const fallback = db.prepare('SELECT id FROM model_configs WHERE user_id = ? ORDER BY rowid DESC LIMIT 1').get(ownerId);
      if (fallback) db.prepare('UPDATE model_configs SET is_active = 1 WHERE id = ?').run(fallback.id);
    }
  } catch (e) { /* 自动切换失败不影响删除 */ }
  sendJson(res, 200, { success: true, message: '模型配置已删除' });
});

route(['POST'], '/api/models/test', async (req, res) => {
  const currentUser = getSessionUser(req);
  if (!currentUser) return sendJson(res, 401, { success: false, code: 'UNAUTHORIZED', error: '未登录' });
  const body = req.body || {};
  // v1.70：provider 参数忽略；base_url / model_name 可省略（缺省官方地址 / deepseek-chat）
  const rawBaseUrl = typeof body.base_url === 'string' && body.base_url.trim() ? body.base_url.trim() : DEFAULT_LLM_CONFIG.base_url;
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');
  const modelName = typeof body.model_name === 'string' && body.model_name.trim() ? body.model_name.trim() : DEFAULT_LLM_CONFIG.model_name;
  let providedKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';
  if (!providedKey) {
    // 未显式填 Key 时，尝试复用当前用户已保存的同 base_url 模型 Key（不回显）
    const ownRow = db.prepare('SELECT * FROM model_configs WHERE user_id = ? AND base_url = ? ORDER BY rowid DESC LIMIT 1')
      .get(currentUser.id, baseUrl);
    if (ownRow) providedKey = decryptSecret(ownRow.api_key);
  }
  const result = await testModelConnection(
    { base_url: baseUrl, model_name: modelName, api_key: providedKey },
    { allowEnvFallback: currentUser.role === 'superadmin' },
  );
  if (result.success) console.log('[models] 连接测试成功: provider=deepseek model=' + modelName + ' user=' + currentUser.username);
  else console.warn('[models] 连接测试失败: provider=deepseek model=' + modelName + ' reason=' + result.message);
  sendJson(res, 200, result);
});

// ============================================================
// 4.5 V4.0：AI 润色 / 备份恢复 / 项目克隆（v1.70 起提示词模板库已删除）
// ============================================================

// ---------- 阶段二：AI 润色 ----------

route(['POST'], '/api/ai/polish', async (req, res) => {
  const body = req.body || {};
  const layer = typeof body.layer === 'string' ? body.layer.trim().toUpperCase() : 'SYSTEM';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (layer !== 'SYSTEM') return sendJson(res, 400, { success: false, error: 'layer 必须是 SYSTEM（系统提示词）' });
  if (!content) return sendJson(res, 400, { success: false, error: 'content 不能为空' });
  if (content.length > 1000000) return sendJson(res, 400, { success: false, error: 'content 过长（≤1,000,000 字符）' });
  const polishPrompt = '你是资深 AI 提示词工程师。请润色给定的【系统提示词】：精简冗余、提升指令密度与可执行性，兼顾语音交互与 TTS 播报的自然口语节奏；保留所有 {{变量}} 占位符原样，不改变业务含义。只输出润色后的正文，不要解释、不要 Markdown 代码块。';
  const rawReply = await chatCompletion(DEFAULT_LLM_CONFIG, [
    { role: 'system', content: polishPrompt },
    { role: 'user', content },
  ], 'ai_polish');
  const polished = stripCodeFence(rawReply);
  if (!polished) return sendJson(res, 500, { success: false, error: '大模型返回内容为空，请重试' });
  sendJson(res, 200, { success: true, layer, content: polished, message: '系统提示词润色完成' });
});

// ---------- 阶段三：项目深拷贝克隆 ----------

route(['POST'], '/api/projects/clone', async (req, res) => {
  const cloneUser = currentSessionUser(req);
  const body = req.body || {};
  const sourceId = typeof body.id === 'string' ? body.id.trim() : '';
  if (!sourceId) return sendJson(res, 400, { success: false, error: '缺少项目 id' });
  // 源项目只需「可读」：公共参考项目、共享只读项目也允许克隆，复制品归执行人所有
  const source = requireProjectAccess(sourceId, cloneUser);
  const targetCompanyId = typeof body.target_company_id === 'string' && body.target_company_id.trim()
    ? body.target_company_id.trim()
    : (source.company_id || '');
  if (targetCompanyId && targetCompanyId !== (source.company_id || '')) {
    requireCompanyAccess(targetCompanyId, cloneUser);
  }
  let newName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!newName) newName = `${source.name || '未命名项目'}（副本）`;
  if (newName.length > 100) return sendJson(res, 400, { success: false, error: '项目名称不能超过 100 个字符' });
  const copyMode = ['latest', 'all', 'none'].includes(body.copy_mode) ? body.copy_mode : 'latest';
  const newProjectId = 'proj-' + crypto.randomUUID().split('-')[0];
  const cloneOwnerId = cloneUser.id;
  const kbRows = db.prepare("SELECT * FROM kb_items WHERE project_id = ? ORDER BY rowid ASC").all(sourceId);
  let snapshotRows = [];
  if (copyMode === 'all') {
    snapshotRows = db.prepare("SELECT * FROM snapshots WHERE project_id = ? ORDER BY created_at ASC").all(sourceId);
  } else if (copyMode === 'latest') {
    snapshotRows = db.prepare("SELECT * FROM snapshots WHERE project_id = ? ORDER BY created_at DESC LIMIT 1").all(sourceId);
  }
  const now = new Date().toISOString();
  const counts = db.transaction(() => {
    db.prepare('INSERT INTO projects (id, company_id, name, user_id) VALUES (?, ?, ?, ?)')
      .run(newProjectId, targetCompanyId, newName, cloneOwnerId);
    const insertKb = db.prepare('INSERT INTO kb_items (id, project_id, title, content, user_id) VALUES (?, ?, ?, ?, ?)');
    for (const row of kbRows) {
      insertKb.run(
        'kb-' + crypto.randomUUID().split('-')[0],
        newProjectId,
        row.title ?? '',
        row.content ?? '',
        cloneOwnerId,
      );
    }
    const insertSnapshot = db.prepare('INSERT INTO snapshots (id, project_id, module_versions_json, final_prompt_content, created_at, user_id, remark) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const row of snapshotRows) {
      const isLatestMode = copyMode === 'latest';
      insertSnapshot.run(
        'snap-' + crypto.randomUUID().split('-')[0],
        newProjectId,
        row.module_versions_json || '[]',
        row.final_prompt_content || '',
        isLatestMode ? now : (row.created_at || now),
        cloneOwnerId,
        isLatestMode
          ? `克隆自「${source.name || '未命名项目'}」${row.remark ? ' · ' + row.remark : ''}`.slice(0, 200)
          : (row.remark || ''),
      );
    }
    return { kb: kbRows.length, snapshots: snapshotRows.length };
  })();
  sendJson(res, 200, {
    success: true,
    message: `克隆成功：项目 + ${counts.kb} 条知识库 + ${counts.snapshots} 条提交记录（全新 id）`,
    project_id: newProjectId,
    name: newName,
    company_id: targetCompanyId,
    kb_count: counts.kb,
    snapshot_count: counts.snapshots,
  });
});

// ============================================================
// 五、静态资源、404 与错误处理
// ============================================================

// 静态资源（public/）
// /favicon.ico 映射到品牌 logo，消除浏览器默认请求产生的 404 红错（浏览器对 favicon 的 Content-Type 宽容）
app.get('/favicon.ico', (req, res) => {
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(path.join(PUBLIC_DIR, 'logo.png')).pipe(res);
});
app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

// /api/* 未命中 -> JSON 404
app.use('/api', (req, res) => {
  sendJson(res, 404, { success: false, error: '接口不存在', path: req.originalUrl.split('?')[0] });
});

// 非 /api 的 GET 回退到 SPA 首页（仅无扩展名路径；缺失静态资源返回 404，避免被 HTML 掩盖）
app.use((req, res, next) => {
  const hasExtension = /\.[a-zA-Z0-9]+$/.test(req.path);
  if (req.method === 'GET' && !req.path.startsWith('/api') && !hasExtension) {
    return res.sendFile(INDEX_HTML, (err) => {
      if (err) next(err);
    });
  }
  next();
});

// 兜底 404
app.use((req, res) => {
  sendJson(res, 404, { success: false, error: 'Not Found', path: req.originalUrl.split('?')[0] });
});

// 统一错误处理（含 express.json 解析错误）
app.use((err, req, res, next) => {
  if (res.headersSent) return res.destroy();
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return sendJson(res, 400, { success: false, error: '请求体不是合法 JSON' });
  }
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    return sendJson(res, 413, { success: false, code: 'PAYLOAD_TOO_LARGE', error: '请求体过大' });
  }
  console.error('[server] 未捕获异常:', err && err.message ? err.message : err);
  sendJson(res, err && Number.isInteger(err.status) ? err.status : 500, { success: false, error: (err && err.message) || 'Internal Server Error' });
});

// ============================================================
// 六、端口占用自动处理 + 启动 + 优雅退出
// ============================================================

/** 查找监听指定端口的进程 PID（Windows: netstat -ano；POSIX: lsof） */
function findListeningPids(port) {
  const pids = new Set();
  try {
    if (process.platform === 'win32') {
      const output = execSync('netstat -ano -p TCP', { encoding: 'utf-8', windowsHide: true, timeout: 8000 });
      for (const line of output.split(/\r?\n/)) {
        const columns = line.trim().split(/\s+/);
        if (columns.length < 5) continue;
        const [proto, localAddress, , state, pidText] = columns;
        if (proto !== 'TCP' || state !== 'LISTENING') continue;
        if (!localAddress || !localAddress.endsWith(`:${port}`)) continue;
        const pid = Number(pidText);
        if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) pids.add(pid);
      }
    } else {
      const output = execSync(`lsof -ti tcp:${port} -sTCP:LISTEN`, { encoding: 'utf-8', timeout: 8000 });
      for (const line of output.split(/\r?\n/)) {
        const pid = Number(line.trim());
        if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) pids.add(pid);
      }
    }
  } catch (e) {
    console.warn('[server] 查询端口占用进程失败:', e.message);
  }
  return [...pids];
}

/** 强制结束进程（Windows: taskkill /F /T；POSIX: kill -9） */
function forceKillPid(pid) {
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /F /T`, { stdio: 'ignore', windowsHide: true, timeout: 8000 });
    } else {
      execSync(`kill -9 ${pid}`, { stdio: 'ignore', timeout: 8000 });
    }
    return true;
  } catch (e) {
    console.warn(`[server] 终止进程 PID=${pid} 失败:`, e.message);
    return false;
  }
}

/** 打印手动释放端口命令并退出 */
function exitWithManualHint(reason) {
  console.error('');
  console.error('========================================');
  console.error(' [X] 端口启动失败 / Failed to bind port ' + PORT);
  console.error(' 原因:', reason);
  console.error(' 请手动释放端口后重试 / Please free the port and retry:');
  console.error(`   Windows:  netstat -ano | findstr :${PORT}   然后  taskkill /PID <占用PID> /F /T`);
  console.error(`   PowerShell:  Get-NetTCPConnection -LocalPort ${PORT} | Select-Object OwningProcess`);
  console.error('========================================');
  process.exit(1);
}

/** 启动服务：EADDRINUSE 时自动清理占用进程并重试一次 */
function startServer() {
  return new Promise((resolve) => {
    const tryListen = (isRetry) => {
      const server = app.listen(PORT, HOST);
      server.once('listening', () => resolve(server));
      server.once('error', (error) => {
        if (error.code === 'EADDRINUSE' && !isRetry) {
          console.warn('');
          console.warn(`[!] 端口 ${PORT} 已被占用 / Port ${PORT} is already in use. 正在尝试自动释放...`);
          const pids = findListeningPids(PORT);
          if (pids.length === 0) {
            return exitWithManualHint('EADDRINUSE 但未能定位占用进程');
          }
          for (const pid of pids) {
            console.warn(`   发现占用进程 PID=${pid}，尝试终止...`);
            forceKillPid(pid);
          }
          // 给系统一点时间回收端口，然后重试一次
          setTimeout(() => tryListen(true), 1200);
          return;
        }
        exitWithManualHint(`${error.code || ''} ${error.message || ''}`.trim());
      });
    };
    tryListen(false);
  });
}

// ---- 主启动流程 ----
let httpServer = null;

/** 局域网模式下探测本机可用 IPv4 地址，启动时直接打印可访问 URL */
function getLanUrls() {
  const urls = [];
  try {
    const interfaces = os.networkInterfaces();
    for (const list of Object.values(interfaces)) {
      for (const item of list || []) {
        if (item && item.family === 'IPv4' && !item.internal) urls.push(`http://${item.address}:${PORT}`);
      }
    }
  } catch (e) { /* 探测失败不影响启动 */ }
  return urls;
}

(async () => {
  console.log('========================================');
  console.log(` NewRock AI Workbench v${APP_VERSION}（纯 Node.js + Express）`);
  console.log('========================================');
  console.log(`[server] 数据目录: ${DATA_DIR}`);
  console.log(`[server] 数据库: ${DB_PATH}`);
  console.log(`[server] 静态目录: ${PUBLIC_DIR}`);
  console.log(`[server] 绑定模式: ${LAN_ACCESS ? '局域网（0.0.0.0，放行私有网段）' : '仅本机（127.0.0.1）'}`);
  console.log(`[server] 已注册 API 路由: ${registeredRoutes.length} 条`);
  registeredRoutes.forEach((item) => console.log(`         - ${item}`));
  console.log(`[server] LLM Key 是否已配置: ${process.env[KEY_NAME] ? '是 (已加载)' : '否 (请在设置中填写)'}`);
  try {
    const activeModel = getActiveModelConfig();
    console.log(`[server] 活跃模型: ${activeModel ? `${activeModel.model_name || activeModel.id} @ ${activeModel.base_url}` : '无（chatCompletion 将回落 .env 配置）'}`);
  } catch (e) {
    console.log('[server] 活跃模型查询失败:', e.message);
  }
  console.log('');

  httpServer = await startServer();
  console.log(`[server] [OK] 服务已启动: http://${HOST}:${PORT}`);
  console.log(`[server] [WEB] 浏览器访问: http://127.0.0.1:${PORT}`);
  if (LAN_ACCESS) {
    const lanUrls = getLanUrls();
    console.log(lanUrls.length ? `[server] [LAN] 局域网访问: ${lanUrls.join('  ')}` : '[server] [LAN] 未检测到可用局域网 IPv4 地址');
  }
  console.log(`[server] [HEALTH] 健康检查: http://127.0.0.1:${PORT}/api/health`);
  try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch (e) { /* ignore */ }
  console.log('[server] 按 Ctrl+C 停止服务');
})();

// ---- 优雅退出：关闭 HTTP server 与数据库 ----
function shutdown(signal) {
  console.log(`\n[server] 收到 ${signal}，正在关闭服务...`);
  const finish = () => {
    try { db.pragma('wal_checkpoint(TRUNCATE)'); } catch (e) { /* ignore */ }
    try { db.close(); console.log('[server] 数据库连接已关闭'); } catch { /* ignore */ }
    process.exit(0);
  };
  if (!httpServer) return finish();
  httpServer.close(() => finish());
  setTimeout(() => {
    console.warn('[server] 关闭超时，强制退出');
    finish();
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[server] 未处理的 Promise 异常:', reason && reason.message ? reason.message : reason);
});
process.on('uncaughtException', (error) => {
  console.error('[server] 未捕获异常:', error && error.message ? error.message : error);
});
//（注：内容由AI生成）
