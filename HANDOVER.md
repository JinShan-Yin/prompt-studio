# NewRock AI Workbench · 移交记录（给新窗口）

> 更新：2026-11-28｜工作区：`D:\prompt-studio`｜版本：**v1.72.0**
> 原则：**先读本文件 + `Readme.md` + 工作区记忆；再动代码。**
> 最高原则：**后续版本以「做减法 / 轻量化代码」为主** —— 不新增功能面，优先删零消费的表、列、代码、依赖、文档。

---

## 0. 一句话现状

单机 Node.js + Express 5 + SQLite 的提示词协作平台，生产跑在 `http://127.0.0.1:3100`（LAN 模式）。v1.68→v1.72 连续五轮减法：功能权限/只读授权/用量看板 → 回收站 → 审计日志与遗留接口 → 四张死表与七列 → 知识库简化为纯文本。当前 **10 张表、51 条路由、7 个依赖**，冒烟 **134/134**、DOM **144/144**。

> **进程管理**：本机 DSH 沙箱会杀掉命令结束时仍存活的子进程。持久生产进程只能由用户双击 `autostart/start-newrock-silent.vbs` 启动；agent 可用后台作业临时托管（会话结束即停）。
> **本版状态**：**代码 = 生产 = v1.72.0**。2026-11-28 19:43 用户双击 `start-newrock-silent.vbs` 重启（PID 30040），迁移已执行：`[v1.72] 知识库已简化为纯文本`，10 张表、`kb_items` 43 行全部回填、CSV 43+43 留档、路由 51、health `1.72.0 / db_ok / lan`。

---

## 1. 接手前必须知道的 6 件事

1. **生产不要随意重启**：重启顺序 = `netstat -ano | findstr :3100` 找 PID → `Stop-Process -Id <PID> -Force` → **用户双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 确认版本。只双击 vbs 不会替换已在跑的实例（旧进程仍占 3100）。
2. **生产库是 `data/newrock.db`**，禁止用于测试；任何结构变更前先备份（v1.72 用了 better-sqlite3 在线备份 API，不重启生产即可得到一致性副本）。
3. **QA 必须隔离**：端口 3101 + `NEWROCK_DATA_DIR=.qa-test/data`；迁移实测用 3102、旧备份导入用 3103。
4. **Git**：提交只加代码/文档；**不要提交** `.env`、`data/`、`logs/`、`.qa-test/`、`.session-headers.jsonl`、`HANDOFF_*.md`。
5. **浏览器自动化**：常规回归用 jsdom（`.qa-test\run-dom.ps1`）；`danger-full-access` 下 headless Edge + CDP 可用。
6. **历史删除清单（不要恢复）**：评测/对话/模板/语境（v1.67→v1.71）、功能权限/只读授权/用量看板（v1.68）、回收站（v1.69）、审计日志（v1.70）、`modules`/`module_versions`/`eval_runs`/`prompt_templates`（v1.71）、**知识库 Q/A 与多格式解析（v1.72）**。

---

## 2. 版本与运行信息

| 项 | 值 |
|---|---|
| 版本 | `1.72.0`（package.json / 启动日志 / `/api/health`） |
| 入口 | `server.js`（**3293 行**） |
| 前端 | `public/index.html`（**4556 行**，单文件原生 JS；同口径 4865 → 4556） |
| 数据库 | `data/newrock.db`（SQLite + WAL），**10 张表** |
| 主密钥 / 会话密钥 | `data/.vault-key` / `data/.session-secret` |
| 路由数 | **51 条** `/api` |
| 生产 URL | http://127.0.0.1:3100 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs`（**134 项**） |
| 页面回归 | `.qa-test\run-dom.ps1`（**144 项**） |
| 事件清单 | `node scripts/qa-button-inventory.mjs`（**72**） |
| 文案守卫 | `node scripts/qa-wording.mjs`（白名单外 0） |
| 依赖 | **7 个**（bcryptjs / better-sqlite3 / cors / dotenv / express / express-session / p-limit） |

启动：

```powershell
cd D:\prompt-studio
npm start
curl.exe -s http://127.0.0.1:3100/api/health   # 期望 1.72.0 / db_ok / mode=lan
```

> 不要改的魔法数：关闭超时 `3000`、知识库单条上限 `KB_IMPORT_MAX_BYTES = 64 * 1024`。

---

## 3. 版本演进（细节见 `docs/versions/`）

| 版本 | 要点 |
|---|---|
| v1.60 | 提示词扁平化（L0/L1/L3 → 单一 `system_prompt`）、多格式文档解析 |
| v1.61 | 知识库 Markdown 本地切片、`/api/kb/extract-text`、本地 marked / DOMPurify |
| v1.62 | 局域网、置顶、跨公司克隆、个人 Key、账号治理、备份与运维、端口 3100 |
| v1.63 / v1.63.1 | 评测历史、客户级授权、回收站、知识库分页、用量看板、所有权移交；备份降噪 |
| v1.64 | 回收站批量治理与保留期、用量 CSV 导出与阈值告警 |
| v1.65 / v1.65.1 | 审计分页、备注可编辑、只读编辑器修复、首登提速、文案统一；登录页极简、树默认收起 |
| v1.66.0 | 登录页重构（眼睛、记住我 30 天）、默认密码不再提醒改密 |
| v1.67.0 / v1.67.1 | 移除评测板块（三 Tab）；提交记录列宽修复（+38px） |
| v1.68.0 | 删功能权限 / 只读授权 / 用量看板（8 接口、3 表、3 列） |
| v1.69.0 | 删回收站，软删除改物理删除 + 级联（6 接口、12 列、4 索引） |
| v1.70.0 | 删审计日志与 16 条遗留接口，模型中心只留 DeepSeek，删 4 个依赖 |
| v1.71.0 | 删 4 张死表 + 7 个遗留列；备份清单 8 → 6 表 |
| **v1.72.0** | **知识库简化为纯文本**：仅 `.md`/`.txt`、一文件一条、≤64KB；删 `kb_item_versions` 表与 `question`/`answer`/`structure_mode` 列、4 条接口、3 个解析依赖；前端删解析面板/导入弹窗/冲突检测 |

---

## 4. 代码地图

```
server.js                  后端：路由、DB/迁移、权限、加密、备份、LLM
public/index.html          前端全部 UI/JS（单文件）
public/login.html          登录/注册
public/vendor/             marked 9.1.6 / DOMPurify 3.0.6 本地库（提交记录预览/对比仍在用）
scripts/smoke-v1.65.mjs    后端 134 项冒烟
scripts/qa-button-inventory.mjs  事件清单（72）
scripts/qa-wording.mjs     文案守卫
docs/versions/             v1.60 需求 ~ v1.71 的 UPDATE / QA 归档
.qa-test/                  QA 产物与迁移/备份验证脚本（已忽略）
autostart/                 Windows/Linux 自启
data/ logs/                数据库、密钥、备份、日志（不要提交）
Readme.md                  权威文档
HANDOVER.md                本文件
API_REFERENCE.md           API 精简参考
UPDATE_v1.72.md / QA_REPORT_v1.72.md   当前版本说明与回归记录
```

**表（10 张）**：`users / teams / companies / projects / kb_items / snapshots / model_configs / app_settings / project_pins / company_pins`。
**kb_items（5 列）**：`id / project_id / title / content / user_id`（迁移库的物理顺序为 id, project_id, user_id, title, content）。

---

## 5. 开发红线

### 5.1 前端
- 编辑器 = 底层 `div#mirror-*` + 上层透明 `textarea#val-*`；**严禁 contenteditable**；程序赋值必须原生 setter + `input` 事件。
- 弹窗必须挂 `document.body`，避免被 `overflow: hidden` 裁剪。
- 前端纯原生，不引入 UI 框架；`public/vendor/` 是唯一的 Markdown 库来源。
- 知识库列表只输出**纯文本**（`escapeHtml` + 160 字预览），不要再把正文塞进 `innerHTML` 或做 Markdown 渲染。

### 5.2 SQLite / 迁移
- 批量删除串行（禁止 `Promise.all`）；迁移必须**幂等 + 事务内 + 迁移前备份**，失败只记录不阻断启动。
- v1.69 起无软删除：删除项目/公司必须物理级联 `kb_items` / `snapshots` / `project_pins` / `company_pins`（v1.72 起不再有 `kb_item_versions`）。
- v1.70 起无审计日志；v1.71 起无 `modules`/`module_versions`/`eval_runs`/`prompt_templates`；v1.72 起无 `kb_item_versions` 与 Q/A 列。
- 旧备份兼容：未知表 / 未知字段**接受并跳过**，不要改回抛错。

### 5.3 权限与数据
- 业务 SQL 必须带 `user_id` 或角色过滤；越权 403、不存在 404、删除后 404。
- 功能权限体系已删除，权限只由所有者 / 角色 / 公共参考项目决定。
- 不提交密钥与数据；模型 Key 依赖 `data/.vault-key`。

### 5.4 网络
- 默认只监听回环；`LAN_ACCESS=true` 才 `0.0.0.0`；Host/Origin 白名单只认回环与私有网段。
- 局域网为 HTTP 明文，仅用于可信内网；**未做 HTTPS**。

---

## 6. 测试 / 回归

```powershell
node --check server.js
node scripts/smoke-v1.65.mjs                 # 期望 pass=134 fail=0
npm i --no-save jsdom                        # DOM 回归需要（不写入 package.json）
powershell -NoProfile -ExecutionPolicy Bypass -File .qa-test\run-dom.ps1   # 144/144
node scripts/qa-button-inventory.mjs         # 72
node scripts/qa-wording.mjs                  # 白名单外 0
node .qa-test/check-html.mjs                 # 内联脚本 0 error
```

- 迁移实测：`.qa-test\test-migrate-v172.ps1`（生产库副本 → 3102，跑两次验证幂等）+ `.qa-test\inspect-v172.mjs` + `.qa-test\verify-backfill-v172.mjs`。
- 旧备份兼容：`.qa-test\test-import-oldbackup-v172.mjs`（3103，注入 `question/answer/structure_mode` 与 `kb_item_versions`）。
- 生产副本：`.qa-test\backup-prod-v172.mjs`（SQLite 在线备份，不停生产）。
- 真实浏览器：`danger-full-access` 下可用 Edge headless + CDP；窗口最小宽度约 500px。

---

## 7. 已知限制

1. **历史删除不可恢复**：审计/回收站/评测/模板/语境/权限相关、v1.71 四张死表、v1.72 知识库 Q/A 与版本表均已物理删除。
2. **旧备份的问答正文不会转写**：`question/answer` 属未知字段被跳过，导入后条目 title/content 为空串；需要旧文本请用 `data/backups/manual/v1.72-export/*.csv` 补录。
3. **知识库不再解析/分块**：pdf/doc/docx/xls/xlsx 一律拒绝，无兼容层；单条 ≤64KB。
4. **会话为 MemoryStore**：重启需重新登录；禁用/踢下线/重置密码靠 `session_version` 立即失效。
5. **未做 HTTPS**：局域网仅可信内网。
6. **全量备份的模型 Key 依赖 `data/.vault-key`**：跨机恢复必须一并复制。
7. **删除账号**：无数据直删；有数据必须 `force` + `data_mode`（移交 / 连同数据彻底删除）。
8. **真实浏览器自动化受本机 IPC 限制**；常规回归用 jsdom（需临时安装）。
9. **文案守卫**：用户可见文案不得出现「快照」，改「提交记录」；备份域「启动前快照」保留。
10. **默认密码不提醒（v1.66 产品决定）**：依赖「仅可信内网」前提。
11. **品牌口径**：登录页「AI Workbench」，`index.html` 与文档为「NewRock AI Workbench」。
12. **真实发布门禁未排期**；`/api/gate/export` 一律放行。
13. **移动端 390px 精确视口截图受 Chromium 最小窗口宽度限制**。

---

## 8. 后续批次

- **v1.73（候选，未开工）**：暂无明确需求。可做方向仅限「继续做减法」——如清理 `public/vendor` 未被使用的库、收敛 `docs/versions`；**不要**恢复解析/评测/审计/回收站，也不要做会话持久化与 HTTPS（按减法原则默认不做）。
- 若用户要求新增功能，先问清范围再动，默认拒绝扩散。

---

## 9. 新窗口接管步骤

1. 读：本文件 → `Readme.md` → `project-memory`（工作区记忆）→ 需要时 `docs/versions/`。
2. 查状态：`git status -sb`、`git log --oneline -5`、`curl.exe -s http://127.0.0.1:3100/api/health`。
3. 改代码前先跑冒烟（期望 134/134）；涉及 UI 跑 DOM（144/144，需先 `npm i --no-save jsdom`）；改文案跑 `qa-wording`。
4. 改 `server.js` 需重启 3100（**用户双击 vbs**）；纯前端改动 Ctrl+F5 即可。
5. 提交只 add 代码/文档；不提交 `.env` / `data/` / `logs/` / `.qa-test/` / `HANDOFF_*.md`。

---

## 10. 协作偏好

- 中文、结果优先、少铺垫；能直接判断就给判断和方案。
- 不为「确认」反复打断；**重大/不可逆操作先备份**，并向用户报备。
- UI 改动要截图或量化验证，不要只说「已改」。
- 产品方向：界面持续做减法；未被明确要求的旧入口不要恢复。

---

## 11. 提交清单

| 版本 | 提交 | 状态 |
|---|---|---|
| v1.68.0 | `dacb33a` feat + `6ef786b` docs + `8e05e3f` docs 哈希 | 未 push |
| v1.69.0 | `2cda99c` feat + `69caf69` docs + `2f5589f` docs 哈希 | 未 push |
| v1.70.0 | `6a81911` feat + `f6bfdd5` docs + `7cd1800` docs 哈希 | 未 push |
| v1.71.0 | `74af786` feat + `65f40e6` docs | 未 push |
| v1.72.0 | `7e8ddb8` feat + `c582514` docs + `8c2d971` docs 哈希 + 上线验证 docs | 未 push |

仓库：`https://github.com/JinShan-Yin/prompt-studio`；`main` 领先 origin 二十余次提交，等统一 push。
