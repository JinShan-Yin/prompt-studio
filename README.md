# NewRock AI Workbench v1.79.0

企业级**提示词协作与资产管理平台**。纯 Node.js（Express 5）+ 原生前端构建，用于集中管理提示词、知识库与提交记录。数据通过 SQLite 本地存储；默认仅监听本机 `127.0.0.1:3100`，开启 `LAN_ACCESS` 后可让局域网内设备访问。

> **版本说明**：当前代码为 **v1.79.0（精简批次 12）**——Tab「提示词编辑」改为「**Prompt编辑**」，并把「提交记录」与「知识库管理」的 Tab 顺序互换；在不改接口/数据/交互的前提下前端等价瘦身：删除死代码与 68 行冗余 `window` 导出、17 处 POST 样板收敛为 `postJson`、单层编辑器去多层泛化、清 15 个零引用 CSS 变量，`public/index.html` **3540→3338 行**；**无数据库迁移**，表仍 7 张、路由仍 31 条。
> `package.json`、启动日志与 `/api/health` 统一为 `1.79.0`；各版完整说明见 `docs/versions/`。


---

## 目录

- [功能特性](#功能特性)
- [版本演进（v1.61 → v1.79）](#版本演进v161--v179)
- [技术栈](#技术栈)
- [快速开始](#快速开始)
- [目录结构](#目录结构)
- [配置说明](#配置说明)
- [数据与迁移](#数据与迁移)
- [开机自启](#开机自启)
- [默认账号](#默认账号)
- [API 概览](#api-概览)
- [安全设计](#安全设计)
- [二次开发约定](#二次开发约定)
- [已知限制](#已知限制)
- [常见问题](#常见问题)
- [相关文档](#相关文档)

---

## 功能特性

### 多租户与权限

- **单层账号体系**（v1.73）：只有 `superadmin` / `user` 两种角色，无团队；账号由管理员在「系统管理 → 账号管理」创建，管理员可重置他人密码为 `123456`。
- bcrypt 密码哈希；**无自助注册**（v1.73 删除注册接口与登录页注册入口）；默认密码可直接登录，不做改密提醒。
- 数据按 `user_id` 做行级隔离：普通用户仅见本人数据，超管可见全部。
- ~~审计日志（黑匣子）~~：**v1.70.0 已彻底移除**（表、接口、面板、写日志调用全部删除）；历史审计仅存 `data/backups/manual/v1.70-export/audit_logs_*.csv` 与数据库备份。
- ~~模型配置中心~~：**v1.76.0 已彻底删除**（4 接口、`model_configs` 表、AES/vault 加密代码、前端弹窗）；工作台不再读取任何 API Key，`.env` 的 `DEEPSEEK_API_KEY` 已废止。

### 提示词工程

- 客户/行业 → 项目的两级树，支持置顶、搜索、多选批量删除、项目克隆（含知识库）。
- **单层系统提示词编辑**（v1.60 起由原 L0/L1/L3 扁平化而来）。
- **双层镜像编辑器**：底层 mirror div 着色、上层透明 textarea 输入，绝不使用 contenteditable；实时字符数与 Token 估算（`字符数 × 0.6`，50ms 防抖）。
- ~~AI 润色~~：v1.75.0 已彻底移除（前端入口、`/api/ai/polish`、`chatCompletion` 路由与限流全部删除）。
- ~~模板库~~：前端入口已于 v1.63 移除，后端 `/api/templates*` 于 **v1.70.0 删除**，`prompt_templates` 表已于 **v1.71.0 删除**。
- 本地草稿：按项目写入 `localStorage`，切换项目自动恢复。
- 提交时可填写版本备注，并支持 `Ctrl/Cmd + S` 快捷提交。

### 知识库

- **v1.72.0 起为纯文本知识库**：只接受 `.md` / `.txt`，**一个文件 = 一条记录**，原样保存，不解析、不调大模型、不切块；单条正文上限 **64KB**（超出提示拆分后重传）。
- 导入：点「📥 导入知识库」直接选文件 → 浏览器读文本 → `POST /api/kb/import`；标题取文件名（去扩展名，≤120 字）。
- 知识库列表：标题 + 正文前 160 字纯文本预览；关键字搜索匹配标题与正文；分页、跨页勾选、批量删除（串行）、导出菜单保留。
- 在线编辑：弹窗只有「标题 + 正文」两个字段，保存即覆盖；不再产生版本记录。
- 删除：单条或批量物理删除，不可恢复。
- 导出：`.txt` / `.md`，用「标题 + 正文」拼接，带 UTF-8 BOM，Windows 记事本/Excel 打开不乱码。

### 提交记录

- 提交（保存组装后的完整提示词 + 原始 layers + 版本备注）；**版本备注可在列表内直接编辑**（v1.65，留空即清除）。
- 前端分页（20 条/页）、跨页多选、批量删除、版本备注展示。
- 预览：只读弹窗展示提交记录正文，`Esc` 关闭。
- 对比：纯原生行级 LCS 算法，左旧右新双栏 Diff，超大文本自动退化为整段对比防卡死。
- 回滚：把提交记录内容写回当前编辑器（兼容旧三层快照的 L0/L1/L3 合并），并提示需重新提交。
- 下载：单条 / 批量下载 `.txt` / `.md`，带 BOM；批量逐条延时触发，避免浏览器拦截。
- 项目级 ZIP 导出：`manifest.json` + 每条提交记录一个 `.txt`。
- 导出接口：`GET /api/gate/export`（v1.67 起不再校验评测结果，所有提交记录均可导出；仍带 `no-store` 防缓存）。

### 模型配置（v1.76 已删除）

- **v1.76.0 起彻底下线**：`GET /api/models`、`POST /api/models/{save,delete,test}` 一律 404；`model_configs` 表已 `DROP`；AES-256-GCM 与 `getVaultKey`/`encryptSecret`/`decryptSecret` 代码全部删除。
- 工作台已无任何出站 HTTP 请求，也不再读取 `.env` 的 `DEEPSEEK_API_KEY`（该变量已废止，可自行删除）。
- `data/.vault-key` 文件保留：仅用于解密**历史备份**中的 `enc:v1:` Key，不再被运行中的服务读写。

### 兼容保留（无 UI）

历史删除清单（**不要恢复**；旧备份由「未知表 / 未知字段接受并跳过」兼容）：

| 版本 | 彻底删除 |
|---|---|
| v1.67–v1.68 | 评测板块与对话模拟器 UI；功能权限 / 项目只读授权 / 用量看板（UI + 8 接口 + 3 表 3 列） |
| v1.69 | 回收站（6 接口 + 12 软删列 + 4 索引 + 保留期配置），删除改为物理删除 + 级联 |
| v1.70 | 审计日志（`audit_logs` 表 + 3 索引 + 38 处写日志 + 面板）、15 条遗留接口、模板 / 语境 / 对话路由 |
| v1.71 | `modules` / `module_versions` / `eval_runs` / `prompt_templates` 4 张死表；`need_change_password` 与 `snapshots` 6 个遗留列 |
| v1.72 | `kb_item_versions` 表；`kb_items` 的 `question` / `answer` / `structure_mode` 列；`/api/kb/parse`、`/parse-markdown`、`/extract-text`、`/save` 4 条接口；mammoth / xlsx / pdf-parse 3 个依赖；前端的解析面板、导入模式弹窗与冲突检测 |


### 备份与迁移

- **备份（v1.73）**：只保留「系统管理 → 立即备份」，一键在 `data/backups/auto/` 生成 `.db`（`better-sqlite3 db.backup`）；**不自动清理、不自动备份**，需要时手工删除旧文件。恢复 = 停服后用备份覆盖 `data/newrock.db`（先删 `-wal`/`-shm`）。
- 数据库自动迁移：旧库改名、补列、多租户升级、各版删列删表，全部幂等（事务内），失败仅记录日志、不影响启动。
- 项目克隆：支持**跨公司克隆**（A 公司项目 → B 公司），可选「仅最新提交记录 / 全部提交记录 / 不复制」。

### 运维

- 默认仅监听 `127.0.0.1`，端口默认 `3100`；`LAN_ACCESS=true` 时监听 `0.0.0.0` 并只放行私有网段来源。
- `GET /api/health` 免登录健康检查（版本 / 运行时长 / 数据库 / 模式 / 端口）。
- 启动时做 WAL checkpoint；备份改为纯手动（v1.73），无定时器、无启动补备。
- `logs/service.log` 超 10MB 自动轮转（保留 5 份）；WAL 定期 checkpoint，退出前再收敛一次。
- 启动自带端口占用检测与自动释放；`SIGINT` / `SIGTERM` 优雅关闭并关闭数据库。
- 静态资源托管、SPA 回退、`/favicon.ico` 映射品牌 logo。
- 三套开机自启：systemd、supervisord、Windows 任务计划 + VBS 静默启动（详见 `autostart/`）。
- 管理员一键重启：双击 `autostart/restart-newrock-elevated.bat`（UAC 点“是”），或运行 `autostart/restart-newrock.ps1`（停旧进程 → 后台启动 → 等待 `/api/health` 并打印版本，日志见 `logs/restart-elevated.log`）。

---

## 版本演进（v1.61 → v1.79）

只保留结论；每版完整说明与回归记录见 `docs/versions/`。

| 版本 | 一句话 | 关键变化 |
|---|---|---|
| v1.61 | 知识库结构化 | Markdown 本地切片、多格式文档解析、本地 marked / DOMPurify |
| v1.62 | 局域网与权限框架 | 项目/公司置顶、跨公司克隆、个人 Key、账号治理、备份与运维、端口 3100 |
| v1.63 / v1.63.1 | 评测历史 / 授权 / 回收站 / 用量 | 顶部精简、知识库分页、所有权移交；备份改为每日 10:00 保留 7 份 |
| v1.64 | 回收站批量治理 | 保留期配置、用量 CSV 导出与阈值告警 |
| v1.65 / v1.65.1 | 审计分页 / 备注可编辑 / 首登提速 | 文案统一为「提交记录」；登录页极简、项目树默认收起 |
| v1.66.0 | 登录页重构 | 密码眼睛、记住我 30 天、默认密码不再提醒改密 |
| v1.67.0 / v1.67.1 | 移除评测板块 | 收敛三 Tab；修提交记录列宽（+38px 位移） |
| v1.68.0 | 减法批次 1 | 删功能权限 / 只读授权 / 用量看板（8 接口、3 表、3 列） |
| v1.69.0 | 减法批次 2 | 删回收站，软删除改物理删除 + 级联（6 接口、12 列、4 索引） |
| v1.70.0 | 减法批次 3 | 删审计日志与 15 条遗留接口，模型中心只留 DeepSeek |
| v1.71.0 | 减法批次 4 | 删 4 张死表（`modules`/`module_versions`/`eval_runs`/`prompt_templates`）与 7 个遗留列；备份清单收窄到 6 张业务表 |
| **v1.72.0** | **减法批次 5** | 知识库简化为纯文本（仅 .md/.txt、一文件一条、≤64KB）；删 `kb_item_versions` 与 3 个遗留列、4 条接口、3 个解析依赖；前端删解析面板/导入弹窗/冲突检测 |
| **v1.73.0** | **减法批次 6** | 账号管理只留建号/重置；备份只留「立即备份」；删团队/角色/禁用/踢人/删号/移交、注册、JSON 备份导入导出、`.env` Key 入口、语境变量、公共参考只读；删 `teams`/`app_settings` 与 11 列、`cors` 依赖与 vendor 库 |
| **v1.74.0** | **减法批次 7** | 删除公共 Key 免费试用与兜底：只留本人私有 Key / 超管 `.env`；删 `users.trial_count`、`TRIAL_EXHAUSTED`、前端试用状态条与 8 处死代码 |
| **v1.75.0** | **减法批次 8** | 删 AI 润色全链路（按钮/`polishLayer`/`/api/ai/polish`/`chatCompletion`/限流）；删 `auth/change-password`、`prompt/assemble` 两个零消费接口；删 `p-limit` 依赖与 15 处死代码/陈旧注释 |
| **v1.76.0** | **减法批次 9** | 删零消费的模型配置中心（4 接口 + `model_configs` 表 + AES/vault 代码 + 前端弹窗；事件 59→54、路由 34→31）；恢复 `POST /api/companies/delete` 修复一级菜单「接口不存在」；出站 HTTP 请求 1→0 |
| **v1.77.0** | **精简批次 10** | 功能零变化：删 180 行空转旧迁移（v1.68–v1.71）、合并 3 处备份与 2 处 CSV 导出样板、删 6 个冗余别名/包装；数据层删 3 个冗余列（表数不变，7 张）；`server.js` 1786→1592 行 |
| **v1.78.0** | **前端整洁批次 11** | 功能/接口/数据零变化：3 个共享类名去 `model` 化；删 171 条 CSS 死声明、41 条空规则（`!important` 144→134）；`openCreateModal` 139 行拆为 7 个助手；无迁移，表 7、路由 31；`index.html` 3576→3540 行 |
| **v1.79.0** | **精简批次 12** | 功能/接口/数据零变化：Tab「提示词编辑」→「Prompt编辑」；「提交记录」与「知识库管理」Tab 互换；删死代码/只写状态/68 行冗余 window 导出，17 处 POST 收敛为 `postJson`，清 15 个零引用 CSS 变量；`index.html` 3540→3338 行、`server.js` 1592→1593 行；无迁移，表 7、路由 31 |

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JavaScript（单文件 `public/index.html`，无框架、无第三方库） |
| 后端 | Node.js（ESM）+ Express 5 + express-session（内存会话） |
| 数据库 | SQLite（better-sqlite3）+ WAL 模式 |
| 依赖总数 | **5 个**：express、express-session、better-sqlite3、bcryptjs、dotenv |
| 运行环境 | Node.js 20+（实测 24.21），npm 10+；better-sqlite3 为原生模块，首次安装需可用的编译环境或预编译二进制 |

---

## 快速开始

### 环境要求

- Node.js 20 及以上（推荐 20 / 22 / 24 LTS），npm
- Windows / Linux / macOS 均可；本机 3100 端口未被占用

### 安装与启动

```bash
# 1. 安装依赖
npm install

# 2. 创建配置文件
cp .env.example .env
# Windows: copy .env.example .env
# 按需编辑 .env（v1.76 起无需任何 API Key）

# 3. 启动服务
npm start
# 等价于 node server.js
```

启动后访问：

```
http://127.0.0.1:3100
```

首次启动会自动创建 `data/newrock.db`；如果检测到旧库 `data/prompt-studio.db`，会先整体改名迁移，旧数据不丢。

### 快速自检

```bash
node --check server.js
curl -I http://127.0.0.1:3100/login.html     # 期望 200
curl -I http://127.0.0.1:3100/               # 未登录 302 到登录页
```

---

## 目录结构

```
.
├── server.js                  # 主入口：路由、中间件、DB 初始化、模型测试、启动逻辑（约 2.1k 行）
├── package.json
├── .env.example               # 环境变量模板
├── scripts/                   # 零依赖 QA 脚本：smoke-v1.65.mjs / qa-wording.mjs / qa-button-inventory.mjs
├── public/
│   ├── index.html             # 主工作台（单文件，内嵌 CSS/HTML/JS）
│   ├── login.html             # 登录（极简卡片：logo 主标题、眼睛图标、记住我）
│   ├── logo.png               # v1.70 起 1200px 宽 PNG8（14KB，原 130KB）
├── data/                      # SQLite 数据库、备份与加密密钥（git 忽略）
│   ├── newrock.db             # 业务库（WAL：newrock.db-wal / -shm）
│   ├── .vault-key             # 模型 Key 加密主密钥（0600，迁移时务必保留）
│   └── backups/               # 手动备份 auto/ 与迁移留档 manual/
├── logs/                      # Windows 自启运行日志 service.log；Linux 脚本日志 newrock.log
├── docs/versions/             # 版本升级说明与 QA 记录（保留最近 3 版）
├── autostart/                 # systemd / supervisord / Windows 任务计划 / 通用启动脚本
└── node_modules/
```

> `exports/`、`backups/` 为历史目录，当前版本不再默认创建。

---

## 配置说明

通过项目根目录的 `.env` 文件配置（参考 `.env.example`）：

```ini
PORT=3100
# 局域网访问（默认 false，仅监听 127.0.0.1）
LAN_ACCESS=false
# 会话密钥（可选；留空自动生成并保存在 data/.session-secret）
SESSION_SECRET=
```

### 端口

- 默认端口 **3100**，刻意避开 DeepSeek Harness 的 3000 / 3080 以及 Docker 常用的 3079 / 3088。
- 实际优先级：**系统环境变量 `PORT` > `.env` 的 `PORT` > 代码默认值 3100**（`dotenv` 不会覆盖已存在的环境变量）。
- systemd / supervisord 配置里显式写了 `Environment=PORT=3100`，会覆盖 `.env`；改端口时两处要同步。
- Windows 启动脚本不再导出 `PORT`，只读取 `.env` 用于提示；因此改端口以 `.env` 为准。

### 局域网访问（v1.62）

1. 在 `.env` 设置 `LAN_ACCESS=true`，重启服务；启动日志会打印 `[server] [LAN] 局域网访问: http://192.168.x.x:3100`。
2. 以管理员身份运行 `autostart/open-lan-firewall.ps1` 放行 Windows 防火墙 TCP 3100（仅专用网络配置）；卸载用 `-Uninstall`。
3. 其他设备直接访问上面的局域网地址；`/api` 仍会校验 `Host` / `Origin`，只接受回环与私有网段，公网域名一律 403。
4. 账号由管理员在「系统管理 → 账号管理」创建，无自助注册入口。
5. 局域网为 **HTTP 明文**，仅用于可信内网；不要做公网端口映射。会话仍是内存存储，重启需重新登录。

### API Key 与模型（v1.76 起不再需要）

- v1.76.0 起工作台完全离线运行：没有 AI 生成、没有模型配置中心，也不需要 `.env` 里的 `DEEPSEEK_API_KEY`。
- 历史 Key 仅存在于旧备份中，可用保留的 `data/.vault-key` 解密；新库不再存储任何 Key。

---

## 数据与迁移

- **数据库文件**：`data/newrock.db`（WAL 模式，同时存在 `-wal` / `-shm`）。
- **备份目录**：手动备份 `data/backups/auto/`（v1.73 起无启动前快照、无每日自动备份、不自动清理）；迁移留档 `data/backups/manual/`。
- **旧库改名**：首次启动若只存在 `data/prompt-studio.db`，会自动改名为 `newrock.db`（含 WAL/SHM），失败则回退旧路径并打印错误。
- **启动迁移**（全部幂等，失败仅记录日志、不影响启动）：
  - `snapshots` 补 `remark`；`eval_run_id` / `eval_pass` / `eval_score` 三列已于 v1.71 删除；
  - `projects` 补 `user_id`（v1.73 删 `context_json` / `is_public` / `public_scope` / `target_agent_id`）；
  - ~~`model_configs` 补齐动态路由所需列~~：v1.76 起改为直接 `DROP TABLE model_configs`；
  - v1.77 删 `snapshots.module_versions_json`（与 `final_prompt_content` 重复）与 `kb_items/snapshots.user_id`（与项目所有者重复），迁移前校验一致性，异常则跳过；
  - 新建 `users` 等表，业务表补 `user_id`，旧数据归属超管（`teams` / `app_settings` 已于 v1.73 DROP）；
  - ~~历史明文模型 Key 自动加密~~：v1.76 随表删除一并移除；
  - v1.68 删 `read_grants` / `project_grants` / `llm_usage` 与 3 个字段；v1.69 删 12 个软删列 + 4 索引 + 保留期配置；v1.70 `DROP TABLE audit_logs`；v1.71 删 7 个遗留列 + 4 张死表；v1.72 删 `kb_item_versions` 与 Q/A 三列；v1.73 删 `teams` / `app_settings` 与 11 列；v1.76 `DROP TABLE model_configs`；v1.77 删 3 个冗余列（均事务内幂等）。
- **留档**：每次破坏性迁移前自动生成 `data/backups/manual/pre-v<版本>-*.db`；v1.76 额外导出 `pre-v1.76-*-export/model_configs_*.csv`（Key 只写掩码）；更早版本见 `data/backups/manual/v1.7x-export/`。
- **加密密钥（历史）**：v1.76 起库中已无加密 Key，`data/.vault-key` 不再被服务读写；仅在需要解密 v1.76 之前的备份时保留。

---

## 开机自启

`autostart/` 目录提供各平台开箱即用的方案，详细说明见 [`autostart/README-自启说明.md`](autostart/README-自启说明.md)。

| 环境 | 方案 | 权限 |
|---|---|---|
| Linux 服务器（systemd） | `install-systemd.sh` + `newrock.service` | sudo |
| 容器 / 无 systemd | `newrock-supervisor.conf`（supervisord）或 `start-newrock.sh bg` | 不需要 |
| Windows 本机 | 任务计划程序 + VBS 静默启动 | 管理员 |

### Windows：后台静默运行（无黑窗口）

1. 右键 `autostart/install-autostart-windows.bat` → **以管理员身份运行**；
2. 菜单选择：
   - `[1] Install autostart`：创建登录时触发的任务 `NewRockAIWorkbench`，通过 VBS 隐藏窗口后台运行；
   - `[2] Uninstall autostart`：删除任务并执行 `taskkill /f /im node.exe`（会结束本机所有 node 进程，有其他 node 服务时请手动处理）；
   - `[3] Exit`。
3. 运行日志写入 `logs/service.log`，不弹窗、不自动打开浏览器。
4. 若 `node` 不在系统 PATH，编辑 `autostart/start-newrock.bat` 的 `NODE_EXE` 为绝对路径。
5. 只想立即静默启动、不设自启：双击 `autostart/start-newrock-silent.vbs`；手动调试可双击 `start-newrock.bat`。

### Linux：systemd 一键安装

```bash
sudo bash autostart/install-systemd.sh
systemctl status newrock
journalctl -u newrock -f
sudo bash autostart/install-systemd.sh uninstall   # 取消自启
```

### 通用脚本（前台 / 后台 / 状态 / 停止）

```bash
bash autostart/start-newrock.sh        # 前台运行
bash autostart/start-newrock.sh bg     # 后台运行（logs/newrock.log、logs/newrock.pid）
bash autostart/start-newrock.sh status
bash autostart/start-newrock.sh stop
```

---

## 默认账号

- 用户名：`admin`
- 密码：`newrock123`
- **默认密码可直接登录，不强制、不提示修改**（v1.66.0 起；原「首登改密」面板已移除）。
- 仅当 `users` 表为空时才会自动创建该账号；已有账号不会被覆盖。
- 管理员重置他人密码为 `123456`，重置后对方可直接用默认密码登录（v1.66.0 起不再提示改密）。

---

## API 概览

服务启动时注册 **31 条** `/api` 路由（启动日志会逐条打印）。主要分组：

| 分组 | 代表端点 |
|---|---|
| 鉴权 / 探活 | `POST /api/auth/login`、`/logout`；`GET /api/auth/me`、`/api/auth/config`、`/api/health` |
| 账号 / 备份 | `GET /api/admin/users`、`POST /api/admin/users/create`、`POST /api/admin/users/reset-password`、`POST /api/admin/backups/run`（均仅超管） |
| 知识库 | `POST /api/kb/import`（一文件一条，≤64KB）、`/update`、`/delete`；`GET /api/kb/list`（搜 title/content）、`/export` |
| 提示词 / 快照 | `POST /api/snapshots/create`、`/delete`、`/update-remark`（v1.65）；`GET /api/snapshots/list`、`/detail`、`/api/gate/export` |
| 客户 / 项目 | `GET/POST /api/companies*`（含 `POST /api/companies/delete`，物理级联）、`/api/projects*`、`POST /api/projects/clone`（支持 `target_company_id` / `copy_mode`）、`/api/projects/pin`、`/api/companies/pin` |

> `API_REFERENCE.md` 为精简版；完整路由、参数与返回结构以 `server.js` 与启动日志为准。

---

## 安全设计

- **最小暴露面**：默认只监听 `127.0.0.1`；`LAN_ACCESS=true` 时监听 `0.0.0.0`，但 `Host` / `Origin` 白名单只放行回环与 RFC1918 / IPv6 ULA / 链路本地，任意域名仍 403（防 DNS rebinding）。
- **会话保护**：`express-session` HttpOnly + SameSite=Lax Cookie（名 `newrock.sid`），未登录接口 401、页面 302；会话密钥来自 `SESSION_SECRET` 或持久化的 `data/.session-secret`，不再硬编码。未勾选「记住我」时 Cookie 2 小时有效；勾选后延长到 30 天（v1.66.0）。
- **登录限流**：同一 IP + 账号 10 分钟内失败 10 次即 429；重置密码后旧会话立即失效。
- **密码安全**：bcrypt 哈希存储，不保存明文；登录/重置均走统一校验（v1.75 起删除了无 UI 的改密接口）。
- **数据隔离**：业务查询按 `user_id` + 角色过滤；越权返回 403、不存在返回 404。
- **无密钥存储（v1.76）**：库中不再保存任何 API Key，AES/vault 代码已删除；`data/.vault-key` 仅为历史备份保留。
- **无出站请求（v1.76）**：服务端不再发起任何外部 HTTP 请求，SSRF 面随模型配置中心一并移除。
- **防 XSS**：动态 HTML 统一 `escapeHtml`；v1.73 起不再内置 Markdown 渲染库，正文按纯文本处理。
- **删除不可恢复**：v1.69 起公司/项目/知识条目/提交记录为物理删除 + 级联；v1.70 起 `audit_logs` 表已 DROP，不再记录操作审计（如需追溯请依赖数据库备份）。
- **响应头**：`X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`。

---

## 二次开发约定

1. **前端纯原生**：不引入 UI 框架，也不引入任何第三方前端库（`public/vendor/` 已于 v1.73 删除）。
2. **禁止 contenteditable**：编辑器依赖「底层 mirror div + 上层透明 textarea」；修改高度/滚动/赋值时必须同步 mirror（`refreshEditor` / `syncEditorHeight` / `syncEditorGutter` / `syncEditorScroll`），程序赋值要使用原生 `value` setter 并派发 `input` 事件。
3. **弹窗挂 body**：全屏弹窗/Portal 菜单必须挂在 `document.body`，避免被祖先 `overflow: hidden` 裁剪。
4. **SQL 必须带归属过滤**：所有业务查询带 `user_id` 或角色判断，新增接口同样遵守。
5. **数据变更先备份**：涉及表结构/迁移的改动，先在真实库上验证幂等与回滚。
6. **弹窗共享类名**：关闭按钮统一 `.modal-close-btn`、表单提示统一 `.form-hint`、表单行统一 `.form-row`；不再使用 `model-*` 前缀（v1.78 已清零）。

---

## 已知限制

1. **评测/对话/模板/语境已彻底移除（v1.67→v1.71）**：前端入口、后端接口、`eval_runs` / `prompt_templates` 表与 `snapshots.eval_*` 列全部删除；不要恢复。`/api/gate/export` 不校验评测、导出头不含评测分。
2. **变量/语境配置与模板库已移除**：前端不再有「插入变量」、语境卡片、变量高亮、模板应用入口；后端 `/api/context/*`、`/api/templates*` 已于 **v1.70 删除**，语境替换逻辑也随 v1.73 清理完毕。
3. **`.vault-key` 仅对历史备份有用（v1.76）**：新库不再有加密 Key；如需解密 v1.76 之前的备份，请一并保留 `data/.vault-key`。
4. **原地升级最低支持 v1.72（v1.77 起）**：v1.68–v1.71 的旧迁移已删除；更早备份请用「停服整库覆盖」恢复，不要走增量升级。
5. **会话为内存存储**：重启服务后需重新登录；重置密码通过 `session_version` 立即失效。
6. **账号不可禁用/删除**：v1.73 起只有「新建账号」与「重置密码」。
7. **删除不可恢复（v1.69.0 产品决定）**：回收站已删除，公司/项目/知识条目/提交记录删除即物理删除并级联清理，没有撤销入口；重要数据请先备份或导出。
8. **未做 HTTPS**：局域网仍为 HTTP 明文，仅用于可信内网。
9. **真实浏览器自动化受本机限制**：受限沙箱下本机系统策略拒绝 Edge 的命名管道/IPC；在 `danger-full-access` 策略下 Edge headless 可正常启动（v1.67.1 起用于列宽像素实测）。常规回归仍用 jsdom DOM 级回归；像素级 UI 建议人工抽查。
10. **知识库不再解析、不再分块（v1.72.0 产品决定）**：只接受 `.md` / `.txt`，一文件一条、原样保存、单条 ≤64KB；
   pdf / doc / docx / xls / xlsx 一律拒绝且**不提供兼容层**；旧备份里的 Q/A 文本导入后会留空标题/正文，需要旧内容时用 `data/backups/manual/v1.72-export/*.csv` 手工补录。
11. **用量看板、功能权限、项目只读授权已移除（v1.68.0 产品决定）**：不要恢复对应 UI/接口/表结构；历史用量 43 条仅存于升级前 CSV 与备份（`data/backups/manual/v1.68-export/`）。

---

## 常见问题

**Q：启动提示端口已被占用？**
`server.js` 内置端口占用检测与自动释放，会打印占用进程 PID 并重试一次；若仍失败可手动处理：

```bash
# Linux / macOS
lsof -i tcp:3100 && kill -TERM <PID>
# Windows
netstat -ano | findstr :3100
taskkill /PID <PID> /F
```

**Q：修改 `.env` 端口后服务仍在旧端口？**
检查系统环境变量或 systemd/supervisord 配置里的 `PORT`，它们会覆盖 `.env`。

**Q：数据库在哪？旧库怎么办？**
当前库为 `data/newrock.db`。首次启动检测到 `data/prompt-studio.db` 时会自动改名迁移；迁移前还会在 `data/backup-v1.60/` 留文件级备份。

**Q：重启后要重新登录？**
会话使用 `express-session` 内存存储，不持久化；这是预期行为。

**Q：大模型报 401 / 无可用 Key？**
v1.76 起工作台不再需要任何 Key：AI 润色与模型配置中心均已删除，服务端不发起任何外部请求；`.env` 中的 `DEEPSEEK_API_KEY` 已废止。

**Q：备份怎么恢复？**
v1.73 起只有手动 `.db` 备份：停服 → 用 `data/backups/auto/*.db`（或 `manual/pre-v1.73-*.db`）覆盖 `data/newrock.db`，删掉 `-wal`/`-shm` → 重启。JSON 导入/导出已下线。

**Q：局域网内其他电脑打不开？**
1) 确认 `.env` 有 `LAN_ACCESS=true` 且已重启；2) 启动日志应出现 `[server] [LAN] 局域网访问: http://...`；3) 以管理员运行 `autostart/open-lan-firewall.ps1` 放行 3100；4) 用 `http://<本机局域网IP>:3100` 访问，不要用 `127.0.0.1`。若仍失败，检查是否处于「公用网络」配置文件或路由隔离。

**Q：忘记密码怎么办？**
超管在「系统管理 → 账号管理 → 重置密码」重置为 `123456`；v1.73 起无「禁用/启用」概念，v1.75 起也没有自助改密接口。

**Q：置顶为什么换浏览器还在？**
v1.62 起置顶存储于数据库 `project_pins`，按用户独立保存，不再依赖 localStorage。

**Q：以前提示词里的 `{{变量}}` 现在怎么办？**
2026-11-25 起已移除「插入变量」与「语境配置」界面及前端高亮/提示，服务端也不再做占位符替换；直接写具体内容即可。

**Q：开机后服务没有自动启动？**
- systemd：`systemctl status newrock` 与 `journalctl -u newrock -n 50`（常见为 node 路径或目录权限问题）；
- Windows：任务计划程序查看 `NewRockAIWorkbench` 的上次运行结果，日志在 `logs/service.log`；
- 容器：确认 `pid 1` 是否为 systemd，否则改用 supervisord 方案。

---

## 相关文档

- [开机自启详细说明](autostart/README-自启说明.md)
- [API 参考（精简）](API_REFERENCE.md)
- [历史版本说明与 QA 记录](docs/versions/)（保留最近 3 版：v1.77 → v1.79）
