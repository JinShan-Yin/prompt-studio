# 升级说明 v1.69.0 → v1.70.0

> 生成：2026-11-28｜适用：`D:\prompt-studio`｜轻量化批次 3：删除审计日志（黑匣子）+ 模型中心只留 DeepSeek + 清理 15 条遗留接口 / 死代码 / 依赖 / 资源｜**含破坏性数据迁移（DROP `audit_logs` 表 + 3 索引），升级前必须先备份**

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.69.0` → **`1.70.0`**（`server.js` `APP_VERSION`、`package.json`、`/api/health`） |
| 定位 | 轻量化批次 3：审计日志（黑匣子）彻底清除；模型配置中心只保留 DeepSeek；删 15 条遗留接口 + 死代码 + 4 个依赖 + 静态资源压缩 |
| 路由 | `70` → **`54` 条**（删 16：审计 1 + 遗留 15） |
| 数据库 | **破坏性迁移**：`DROP INDEX idx_audit_logs_{created,user,action}` → `DROP TABLE audit_logs`；启动事务内幂等执行 |
| 依赖 | 删 `cheerio` / `typescript` / `@types/node`（交接范围）+ `archiver`（删 `export_zip` 后零引用）；`npm install` 移除 62 个包 |
| 前端 | `public/index.html` 5491 → **4865 行**（−626）；事件处理函数 84 → **78** |
| 后端 | `server.js` 4192 → **3238 行**（−954） |
| 资源 | `public/logo.png` 133,843 → **14,017 字节**（1200×342 PNG8，原 6402×1827）；删除 `public/vbs.ico`（108,148 字节） |

## 二、模型配置中心只保留 DeepSeek

### 2.1 前端（`public/index.html`）

- 删除「厂商」下拉 → 固定文案 `DeepSeek`（`#model-provider-fixed`）；删除 `Base URL` 输入、`显示名称` 输入、⚡「添加我的 API Key」快速添加区块（`#model-quick-add` / `#quick-provider` / `#quick-api-key` / `#quick-model-name` / `#quick-key-save-btn`）。
- 保留：模型名（默认 `deepseek-chat`）、温度、API Key、设为激活、🔌 测试连通性、💾 保存、模型列表（设为当前 / 删除）、试用状态条、超管 `.env Key` 入口（`#model-quick-key-btn`）。
- JS：`MODEL_PROVIDER_PRESETS` 只留 `deepseek`；删除 `onModelProviderChange` 与 change 监听、`quickSaveMyKey`；`resetModelForm` / `selectModelForEdit` / `collectModelFormData` / `validateModelForm` / `testModelConnection` / `setModelActive` 精简为 `{model_name, temperature, api_key?, is_active?, id?}`；列表 meta 只显示 `模型名 · Key`（超管仍显示归属）。
- 未改动：`refreshModelTrialBar` / `maybeHandleTrialExhausted` / `openApiKeyModal`（.env Key）。

### 2.2 后端（`server.js`）

- `POST /api/models/save`：`provider` 只接受 `deepseek`（显式传其他厂商 → 400「仅支持 DeepSeek 模型」）；`base_url` 可省略（缺省 `https://api.deepseek.com/v1`），显式传入仍走 `validateModelBaseUrl`（SSRF 校验与 QA/mock 私有网关保留）；`display_name` 缺省 `DeepSeek`；Key 防覆盖 / 单活 / 自动激活 / 归属校验不变。
- `POST /api/models/test`：`base_url` / `model_name` 均可省略（缺省官方地址 / `deepseek-chat`），`provider` 参数忽略。
- `GET /api/models` / `/api/models/delete` / `/api/settings/api-key` / `toPublicModel` 响应形状不变（前端不再展示 provider / base_url）。
- 删除死代码 `KNOWN_LLM_HOSTS`；保留 `validateModelBaseUrl` / `resolveModelApiKey` / `ENV_KEY_ALLOWED_HOSTS`。
- 数据：生产两条模型均为 `deepseek` + 官方地址，**无数据迁移**。

## 三、审计日志（黑匣子）彻底清除

### 3.1 后端

- 删除 `inferAuditLevel`、`logAction` 与全部 **38 处** `logAction(...)` 调用（注册/登录/登出/改密/团队/用户治理/备份/语境/KB/提交记录/公司/项目/移交/模型/模板/备份导入/克隆/评测）。
- 删除路由 `GET /api/admin/audit-logs`（含 `INVALID_RANGE` 分支、分页/筛选/summary）。
- 删除建表 `audit_logs`（v5 基础表）、v5 的 `level`/`ip` 补列与回填、v1.65 的 3 个审计索引；v5 完成日志改为「多租户/认证 + user_id 迁移」。
- 请求上下文中间件不再采集 `ip`（只留 `userId`，试用扣减需要）；`req.ip` 登录限流保留。
- `FULL_BACKUP_TABLES` 移除 `audit_logs`；注释同步去掉「审计」。
- **v1.70 幂等迁移**（接在 v1.69 之后）：`DROP INDEX IF EXISTS idx_audit_logs_{created,user,action}` → `DROP TABLE IF EXISTS audit_logs`，日志 `[v1.70] 已删除审计日志表 audit_logs` + `[v1.70] 数据库升级完成（移除审计日志）`；失败不影响启动。

### 3.2 前端

- 删除系统管理菜单项「审计日志（黑匣子）」（`#sys-menu-audit`）与 `setVisible('sys-menu-audit', isSuper)`；`isSuper` 随之删除；`#sys-menu-divider-1` 条件简化为 `isManager`。
- 删除审计弹窗 HTML（`#audit-log-modal` 全段）与 CSS（`.audit-*` 全部规则、`.audit-table` 换行覆盖）。
- 删除审计 JS：Esc 监听、`auditState` 与 `openAuditLogPanel` / `closeAuditLogPanel` / `loadAuditUsers` / `auditDateBoundary` / `updateAuditPager` / `loadAuditLogs` / `goAuditPage` / `resetAuditFilters`（含 `window.*` 导出）。
- 备份弹窗文案去掉「审计日志」：「全量备份包含所有账号（bcrypt 哈希）与团队信息…」。

### 3.3 数据（升级前已备份并导出）

| 对象 | 迁移前 | 处理 |
|---|---|---|
| `audit_logs` 行 | **164 行**（Info 131 / Warn 5 / Danger 28） | 导出 UTF-8 BOM CSV 后 DROP |
| `audit_logs` 表 | 1 张（含 `sqlite_autoindex_audit_logs_1`） | `DROP TABLE` |
| 审计索引 | 3 个（`idx_audit_logs_created/user/action`） | `DROP INDEX` |

> ⚠️ **不可逆**：迁移后无审计日志、无查看入口、无写日志调用；旧全量备份中的 `audit_logs` 表在导入时被「未知表接受并跳过」。

## 四、删 15 条遗留接口（现均 404）

| 方法 | 路径 |
|---|---|
| POST | `/api/admin/users/assign-team`（`/role` 已覆盖） |
| GET / POST / POST | `/api/context/get`、`/api/context/save`、`/api/context/extract` |
| GET | `/api/projects/export_zip` |
| POST | `/api/companies/delete`（前端零调用；`deleteCompanyCascade` 仍被账号强制删除复用） |
| POST / POST或GET / POST / GET | `/api/eval/run`、`/api/eval/runs`、`/api/eval/generate_questions`、`/api/eval/export` |
| POST | `/api/chat/reply` |
| GET / POST / POST / POST | `/api/templates`、`/api/templates/save`、`/api/templates/delete`、`/api/templates/extract` |

**死代码一并删除**：`checkL1` / `evaluateL2` / `detectSpokenNumbers` / `CN_NUMERAL_CHARS` 及其正则 / `sha256Hex`（含提交时「关联同版评测」代码块与响应 `eval_run_id`，`snapshots.eval_run_id` 列保留）/ `parseExtractResult`；对话 `CHAT_LLM_CONFIG` / `CHAT_HISTORY_LIMIT` / `CHAT_CONTENT_MAX` / `DEFAULT_CHAT_ROLE` / `CHAT_OUTPUT_CONSTRAINTS` / `buildChatSystemPrompt` / `sanitizeChatMessages` / `hasLayerContent` / `readProjectContextSafe`；`setRequestProjectId`；`archiver` 导入。保留 `eval_runs` / `prompt_templates` / `modules` / `module_versions` 表与备份范围（历史表留一版）。

## 五、依赖与静态资源

| 对象 | 变更 |
|---|---|
| `cheerio` / `typescript` / `@types/node` | 删除（全仓库 0 引用；`devDependencies` 整段移除） |
| `archiver` 8 | 删除（`/api/projects/export_zip` 是唯一使用者，删接口后零引用） |
| `package-lock.json` | `npm install` 重算（移除 62 个包，`node_modules` 137.8MB） |
| `public/logo.png` | 6402×1827 RGBA / 133,843 字节 → 1200×342 PNG8 带透明 / **14,017 字节**（−89.5%，Lanczos 缩放 + FASTOCTREE 量化，均值色差 0.275/255） |
| `public/vbs.ico` | 删除（108,148 字节；仅 README 文件树引用，`autostart/` 未使用） |
| `scripts/smoke-v1.62/63/64.mjs` | 移入 `scripts/legacy/`（无代码引用） |

## 六、备份与回滚（本版升级前已执行）

- 一致性数据库快照（better-sqlite3 `backup()`）：`data/backups/manual/pre-v1.70-20261128_1730.db`（1,019,904 字节，v1.69 结构 + 164 行审计）。
- 原始文件级副本（含 `-wal/-shm`）：`data/backups/manual/pre-v1.70-20261128_1730-raw/`（db 1,019,904 + wal 24,752 + shm 32,768）。
- 审计导出（UTF-8 BOM CSV）：`data/backups/manual/v1.70-export/audit_logs_20261128_1730.csv`（164 行，20,145 字节）。
- 原始 logo 留档：`data/backups/manual/logo-original-20261128.png`（133,843 字节）。
- 回滚：停服务 → 用 `pre-v1.70-*.db` 覆盖 `data/newrock.db`（删除 `-wal/-shm`）→ `git checkout` 回 v1.69.0（`2f5589f`）→ 重启。DROP TABLE 不可逆，必须用备份。

## 七、升级步骤

1. 确认备份存在（见「六」，agent 已在开发机完成）。
2. 重启 3100：`cmd /c "netstat -ano | findstr :3100"` 找 PID → `Stop-Process -Id <PID> -Force` → **用户在本机双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.70.0`。
3. 启动日志应出现（仅首次）：`[v1.70] 已删除审计日志表 audit_logs` 与 `[v1.70] 数据库升级完成（移除审计日志）`；路由日志 `54 条`。
4. 浏览器 **Ctrl+F5**：系统管理菜单无「审计日志」；模型配置中心只有「厂商 DeepSeek / 温度 / 模型名 / API Key / 设为激活 / 测试 / 保存」；备份弹窗文案不再提审计。

## 八、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **127 / 127**
- `.qa-test\run-dom.ps1` → **142 / 142**
- `node scripts/qa-button-inventory.mjs` → **78**（原 84）
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**
- 路由启动日志 **54 条**；16 条已删接口（17 个方法入口）登录态实测 404
- 迁移实测（生产库副本 `pre-v1.70-20261128_1730.db`，端口 3102）：`audit_logs` 表与 3 索引消失、业务/模型计数不变（users 4 / companies 4 / projects 10 / kb_items 43 / snapshots 14 / model_configs 2）、二次启动无重复删除动作、health `1.70.0`
- 旧备份兼容实测：注入 `audit_logs` / `llm_usage` / `read_grants` 假表 + `deleted_at` / `feature_overrides` / `price_*` 字段的全量备份 → `POST /api/backup/import` 200 success、`audit_logs` 被跳过、业务数据可读

## 九、已知影响与遗留

1. **审计日志不可恢复**：无查看入口、无写日志调用、无 CSV 导出接口；历史审计仅存 `v1.70-export/audit_logs_*.csv` 与数据库备份。
2. 生产 3100 当前为 **v1.69.0**；**需要用户重启后才会执行 v1.70 DROP 迁移**。重启前请确认备份文件仍在。
3. 评测 / 对话 / 模板 / 语境接口删除后无兼容层；历史表 `eval_runs` / `prompt_templates` / `modules` / `module_versions` 与 `snapshots.eval_pass/eval_score/eval_run_id` 列保留，旧全量备份仍可导入。
4. 模型中心不再支持第三方厂商 / 自定义 Base URL 界面；服务端仍接受 `base_url` 覆盖（SSRF 校验 + `.env Key` 白名单），供测试与私有网关使用。
5. 本次改动**未 push**，等用户统一确认。
