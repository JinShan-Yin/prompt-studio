# NewRock AI Workbench v1.72.0

企业级、多租户的**提示词协作与 AI 资产管理平台**。纯 Node.js（Express 5）+ 原生前端构建，用于集中管理 AI 智能体的提示词、知识库、多模型路由与提交记录。数据通过 SQLite 本地存储；默认仅监听本机 `127.0.0.1:3100`，开启 `LAN_ACCESS` 后可让局域网内设备访问。

> **版本说明**：当前代码为 **v1.72.0（轻量化批次 5）**——在 v1.68→v1.71 四轮减法之后，把知识库从「Q/A 问答对 + 版本表 + 多格式解析」收敛为**纯文本**：一个文件 = 一条记录、原样保存，删掉 `kb_item_versions` 表、`structure_mode` 列与 `question/answer` 列、4 条解析/入库接口和 3 个解析依赖（mammoth / xlsx / pdf-parse，−29.1MB），前端删除解析面板、导入模式弹窗与「冲突检测」。
> `package.json`、启动日志与 `/api/health` 统一为 `1.72.0`；各版完整说明见 `docs/versions/`。

---

## 目录

- [功能特性](#功能特性)
- [版本演进（v1.61 → v1.71）](#版本演进v161--v171)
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

- 团队（Team）、用户、三种角色：`superadmin` / `teamadmin` / `user`。
- 手机号或邮箱注册、bcrypt 密码哈希；管理员重置密码为 `123456`；**默认密码可直接登录，不做任何改密提醒**（v1.66.0 起）。
- 数据按 `user_id` + 角色做行级隔离：个人仅见本人，团管可见同团队，超管可见全部。
- 公共参考项目（`global` / `team` 两种范围）全员或同团队只读访问。
- ~~审计日志（黑匣子）~~：**v1.70.0 已彻底移除**（表、接口、面板、写日志调用全部删除）；历史审计仅存 `data/backups/manual/v1.70-export/audit_logs_*.csv` 与数据库备份。
- 普通用户可使用超管配置的公共模型 Key 试用 3 次；超出后需配置自己的 Key。

### 提示词工程

- 客户/行业 → 项目的两级树，支持置顶、搜索、多选批量删除、项目克隆（含知识库）。
- **单层系统提示词编辑**（v1.60 起由原 L0/L1/L3 扁平化而来）。
- **双层镜像编辑器**：底层 mirror div 着色、上层透明 textarea 输入，绝不使用 contenteditable；实时字符数与 Token 估算（`字符数 × 0.6`，50ms 防抖）。
- AI 润色：卡片右上角入口，整段系统提示词交给大模型精简改写，保留业务语义与结构。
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

- 提交（保存组装后的完整提示词 + 原始 layers + 语境替换结果 + 版本备注）；**版本备注可在列表内直接编辑**（v1.65，留空即清除）。
- 前端分页（20 条/页）、跨页多选、批量删除、版本备注展示。
- 预览：只读弹窗展示提交记录正文，`Esc` 关闭。
- 对比：纯原生行级 LCS 算法，左旧右新双栏 Diff，超大文本自动退化为整段对比防卡死。
- 回滚：把提交记录内容写回当前编辑器（兼容旧三层快照的 L0/L1/L3 合并），并提示需重新提交。
- 下载：单条 / 批量下载 `.txt` / `.md`，带 BOM；批量逐条延时触发，避免浏览器拦截。
- 项目级 ZIP 导出：`manifest.json` + 每条提交记录一个 `.txt`。
- 导出接口：`GET /api/gate/export`（v1.67 起不再校验评测结果，所有提交记录均可导出；仍带 `no-store` 防缓存）。

### 多模型路由

- 模型配置中心（**v1.70.0 起只保留 DeepSeek**）：模型名（默认 `deepseek-chat`）、温度、API Key、激活开关；`provider` 固定 `deepseek`，`base_url` / 显示名称不再由界面输入（服务端仍接受 `base_url` 覆盖，走 SSRF 校验，供测试/私有网关使用）。
- API Key 使用 **AES-256-GCM** 加密后落库（密钥在 `data/.vault-key`），前端只返回掩码（前 3 + 后 4）。
- 连通性测试（20s 超时）、单用户单活模型、超管公共模型回落与试用扣减。
- `.env` 的 `DEEPSEEK_API_KEY` 支持页面原子写入、立即生效；仅超管可查看/修改。
- 安全限制：非本机 Base URL 必须 HTTPS、禁止内网/链路本地地址；`.env` 真实 Key 只允许发送给 `api.deepseek.com`，自定义端点必须自带 Key。

### 兼容保留（无 UI）

历史删除清单（**不要恢复**；旧备份由「未知表 / 未知字段接受并跳过」兼容）：

| 版本 | 彻底删除 |
|---|---|
| v1.67–v1.68 | 评测板块与对话模拟器 UI；功能权限 / 项目只读授权 / 用量看板（UI + 8 接口 + 3 表 3 列） |
| v1.69 | 回收站（6 接口 + 12 软删列 + 4 索引 + 保留期配置），删除改为物理删除 + 级联 |
| v1.70 | 审计日志（`audit_logs` 表 + 3 索引 + 38 处写日志 + 面板）、15 条遗留接口、模板 / 语境 / 对话路由 |
| v1.71 | `modules` / `module_versions` / `eval_runs` / `prompt_templates` 4 张死表；`need_change_password` 与 `snapshots` 6 个遗留列 |
| v1.72 | `kb_item_versions` 表；`kb_items` 的 `question` / `answer` / `structure_mode` 列；`/api/kb/parse`、`/parse-markdown`、`/extract-text`、`/save` 4 条接口；mammoth / xlsx / pdf-parse 3 个依赖；前端的解析面板、导入模式弹窗与冲突检测 |

> 仅保留无 UI 的兼容代码：`applyContextReplace` / `readProjectContext`（提交与导出使用）。

### 备份与迁移

- 备份两档：**业务数据**（5 张：`model_configs` / `companies` / `projects` / `kb_items` / `snapshots`）与**全量**（额外含 `users` / `teams` / `app_settings` / `project_pins` / `company_pins`）。旧备份中的已删表（`read_grants` / `project_grants` / `llm_usage` / `audit_logs` / `modules` / `module_versions` / `eval_runs` / `prompt_templates` / `kb_item_versions`）与已删字段（`deleted_*` / `feature_overrides` / `price_*` / `need_change_password` / `eval_*` / `kb_versions_json` / `p0_validation_log` / `exported_at` / `question` / `answer` / `structure_mode`）一律**接受并跳过**。
- 备份导入：按 `version/scope` 分流严格校验（字段白名单、主键、引用完整性、至少 1 个可登录超管）；导入前自动落一份全量安全备份；事务失败自动回滚。
- 自动备份：**每日 10:00 在线备份一次，保留 7 份**（`BACKUP_AUTO_HOUR` / `BACKUP_AUTO_KEEP` 可调）；**启动前快照默认关闭**（`BACKUP_STARTUP_ENABLED=true` 可临时开启，保留 3 份）；管理面板可查看、手动触发与清理。
- 数据库自动迁移：旧库改名、补列、多租户升级、各版删列删表，全部幂等（事务内），失败仅记录日志、不影响启动。
- 项目克隆：支持**跨公司克隆**（A 公司项目 → B 公司），可选「仅最新提交记录 / 全部提交记录 / 不复制」。

### 运维

- 默认仅监听 `127.0.0.1`，端口默认 `3100`；`LAN_ACCESS=true` 时监听 `0.0.0.0` 并只放行私有网段来源。
- `GET /api/health` 免登录健康检查（版本 / 运行时长 / 数据库 / 模式 / 端口）。
- 启动时做 WAL checkpoint；每日 10:00 自动备份并保留最近 7 份；停机超过 24 小时时启动 5 分钟后补备一次；启动前快照默认关闭。
- `logs/service.log` 超 10MB 自动轮转（保留 5 份）；WAL 定期 checkpoint，退出前再收敛一次。
- 启动自带端口占用检测与自动释放；`SIGINT` / `SIGTERM` 优雅关闭并关闭数据库。
- 静态资源托管、SPA 回退、`/favicon.ico` 映射品牌 logo。
- 三套开机自启：systemd、supervisord、Windows 任务计划 + VBS 静默启动（详见 `autostart/`）。
- 管理员一键重启：双击 `autostart/restart-newrock-elevated.bat`（UAC 点“是”），或运行 `autostart/restart-newrock.ps1`（停旧进程 → 后台启动 → 等待 `/api/health` 并打印版本，日志见 `logs/restart-elevated.log`）。

---

## 版本演进（v1.61 → v1.72）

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

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JavaScript（单文件 `public/index.html`，无框架）；marked + DOMPurify 做 Markdown 安全渲染 |
| 后端 | Node.js（ESM）+ Express 5 + express-session（内存会话） |
| 数据库 | SQLite（better-sqlite3）+ WAL 模式 |
| 依赖总数 | **7 个**：express、express-session、better-sqlite3、bcryptjs、cors、dotenv、p-limit |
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
# 编辑 .env，填入 DEEPSEEK_API_KEY（没有真实 Key 时可先填占位值）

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
├── server.js                  # 主入口：路由、中间件、DB 初始化、LLM 路由、启动逻辑（约 3.2k 行）
├── package.json
├── .env.example               # 环境变量模板
├── lib/
│   └── markdownChunker.js     # v1.61 本地 Markdown 切片（标题切块 / 熔断 / 表格自然语言化）
├── scripts/                   # 零依赖 QA 脚本：smoke-v1.65.mjs / qa-wording.mjs / qa-button-inventory.mjs
│   └── legacy/                # v1.70 起归档的历史冒烟（smoke-v1.62/63/64，无代码引用）
├── public/
│   ├── index.html             # 主工作台（单文件，内嵌 CSS/HTML/JS）
│   ├── login.html             # 登录 / 注册（极简卡片：logo 主标题、眼睛图标、记住我、忘记密码提示）
│   ├── logo.png               # v1.70 起 1200px 宽 PNG8（14KB，原 130KB）
│   └── vendor/                # marked 9.1.6 / DOMPurify 3.0.6 本地库（v1.65 起唯一加载源）
├── data/                      # SQLite 数据库、备份与加密密钥（git 忽略）
│   ├── newrock.db             # 业务库（WAL：newrock.db-wal / -shm）
│   ├── .vault-key             # 模型 Key 加密主密钥（0600，迁移时务必保留）
│   ├── backup-v1.60/          # v1.60 结构迁移前的文件级备份
│   └── backup-before-import-*.json  # 每次备份导入前的安全快照
├── logs/                      # Windows 自启运行日志 service.log；Linux 脚本日志 newrock.log
├── autostart/                 # systemd / supervisord / Windows 任务计划 / 通用启动脚本
└── node_modules/
```

> `exports/`、`backups/` 为历史目录，当前版本不再默认创建。

---

## 配置说明

通过项目根目录的 `.env` 文件配置（参考 `.env.example`）：

```ini
PORT=3100
DEEPSEEK_API_KEY=sk-your_api_key_here
# 局域网访问（默认 false，仅监听 127.0.0.1）
LAN_ACCESS=false
# 局域网模式下是否保留自助注册（默认关闭）
ALLOW_SELF_REGISTER=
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
4. 局域网模式默认关闭自助注册，账号请在「系统管理 → 用户与团队」创建。
5. 局域网为 **HTTP 明文**，仅用于可信内网；不要做公网端口映射。会话仍是内存存储，重启需重新登录。

### API Key 与模型

- 系统级 `.env` Key 属于全局公共资产，仅超管可在「模型配置中心 → 快速设置 .env Key」查看掩码/修改。
- 普通用户可在模型配置中心保存自己的模型与 Key；Key 加密落库，页面只显示掩码。
- 普通用户没有私有 Key 时，会使用超管的激活模型并消耗一次试用额度（共 3 次）；请求失败会自动回滚额度。
- 自定义/第三方 Base URL 必须自带 API Key，禁止回退系统 `.env` Key。

---

## 数据与迁移

- **数据库文件**：`data/newrock.db`（WAL 模式，同时存在 `-wal` / `-shm`）。
- **备份目录**：启动前快照 `data/backups/startup/`（默认关闭；开启时保留 3 份）；每日/手动在线备份 `data/backups/auto/`（保留 7 份）；导入前安全备份 `data/backup-before-import-*.json`。
- **旧库改名**：首次启动若只存在 `data/prompt-studio.db`，会自动改名为 `newrock.db`（含 WAL/SHM），失败则回退旧路径并打印错误。
- **启动迁移**（全部幂等，失败仅记录日志、不影响启动）：
  - `snapshots` 补 `remark`；`eval_run_id` / `eval_pass` / `eval_score` 三列已于 v1.71 删除；
  - `projects` 补 `context_json` / `is_public` / `public_scope` / `user_id`；
  - `model_configs` 补齐动态路由所需列；
  - 新建 `teams` / `users`，业务表补 `user_id`，旧数据归属超管（`audit_logs` 建表已于 v1.70 删除，旧库由 v1.70 迁移 DROP）；
  - 历史明文模型 Key 自动加密；
  - v1.68 删 `read_grants` / `project_grants` / `llm_usage` 与 3 个字段；v1.69 删 12 个软删列 + 4 索引 + 保留期配置；v1.70 `DROP INDEX idx_audit_logs_*` + `DROP TABLE audit_logs`；v1.71 删 7 个遗留列 + 4 张死表（均事务内幂等）。
- **备份范围**：业务备份覆盖 **6 张业务表**（v1.71 起不再含 `audit_logs` / `modules` / `module_versions` / `eval_runs` / `prompt_templates`）；全量备份额外含 `users` / `teams` / `app_settings` / `project_pins` / `company_pins`；导入按 scope 替换对应表。
- **加密密钥**：`data/.vault-key` 丢失后，数据库中已加密的模型 Key 将无法解密，迁移/换机时请与数据库一并保留。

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

服务启动时注册 **51 条** `/api` 路由（启动日志会逐条打印）。主要分组：

| 分组 | 代表端点 |
|---|---|
| 鉴权 / 探活 | `POST /api/auth/login`、`/logout`、`/register`、`/change-password`；`GET /api/auth/me`、`/api/auth/config`、`/api/health` |
| 团队 / 用户 | `GET /api/teams`、`POST /api/teams/create`、`GET /api/admin/users`、`POST /api/admin/users/create`、`/role`、`/status`、`/kick`、`/delete`（支持 `force + data_mode`）、`/reset-password`、`GET /api/admin/backups`、`POST /api/admin/backups/run` |
| 知识库 | `POST /api/kb/import`（一文件一条，≤64KB）、`/update`、`/delete`；`GET /api/kb/list`（搜 title/content）、`/export` |
| 提示词 / 快照 | `POST /api/prompt/assemble`、`/api/snapshots/create`、`/delete`、`/update-remark`（v1.65）；`GET /api/snapshots/list`、`/detail`、`/api/gate/export` |
| 客户 / 项目 | `GET/POST /api/companies*`（无 delete）、`/api/projects*`、`POST /api/projects/clone`（支持 `target_company_id` / `copy_mode`）、`/api/projects/pin`、`/api/companies/pin`、`GET /api/projects/transfer/candidates`、`POST /api/projects/transfer` |
| 模型 / 设置 / 润色 | `GET/POST /api/settings/api-key`、`GET /api/models`、`POST /api/models/save`、`/delete`、`/test`（仅 DeepSeek）、`POST /api/ai/polish` |
| 备份 | `GET /api/backup/export`、`POST /api/backup/import`、`GET /api/admin/backups`、`POST /api/admin/backups/run`、`POST /api/admin/backups/prune` |

> `API_REFERENCE.md` 为精简版；完整路由、参数与返回结构以 `server.js` 与启动日志为准。

---

## 安全设计

- **最小暴露面**：默认只监听 `127.0.0.1`；`LAN_ACCESS=true` 时监听 `0.0.0.0`，但 `Host` / `Origin` 白名单只放行回环与 RFC1918 / IPv6 ULA / 链路本地，任意域名仍 403（防 DNS rebinding）。
- **会话保护**：`express-session` HttpOnly + SameSite=Lax Cookie（名 `newrock.sid`），未登录接口 401、页面 302；会话密钥来自 `SESSION_SECRET` 或持久化的 `data/.session-secret`，不再硬编码。未勾选「记住我」时 Cookie 2 小时有效；勾选后延长到 30 天（v1.66.0）。
- **登录限流**：同一 IP + 账号 10 分钟内失败 10 次即 429；账号被禁用后无法登录，已登录会话立即失效。
- **密码安全**：bcrypt 哈希存储，不保存明文；登录/改密/重置均走统一校验。
- **数据隔离**：业务查询按 `user_id` + 角色过滤；公共项目只读；越权返回 403、不存在返回 404。
- **密钥加密**：模型 API Key 使用 AES-256-GCM 加密落库，`data/.vault-key` 权限 0600；前端只展示掩码，保存时留空或含 `*` 表示保持原值。
- **防 SSRF / Key 外泄**：非本机 Base URL 必须 HTTPS，禁止内网/链路本地地址；`.env` 真实 Key 只允许注入 `api.deepseek.com`。
- **防 XSS**：Markdown 先 `marked.parse` 再 `DOMPurify.sanitize`，失败降级纯文本；动态 HTML 统一 `escapeHtml`。
- **删除不可恢复**：v1.69 起公司/项目/知识条目/提交记录为物理删除 + 级联；v1.70 起 `audit_logs` 表已 DROP，不再记录操作审计（如需追溯请依赖数据库备份）。
- **响应头**：`X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'`、`X-Content-Type-Options: nosniff`。

---

## 二次开发约定

1. **前端纯原生**：不引入 UI 框架；`public/vendor/` 存放本地离线副本（v1.65 起 marked / DOMPurify 只从本地加载，不再引用 CDN）。
2. **禁止 contenteditable**：编辑器依赖「底层 mirror div + 上层透明 textarea」；修改高度/滚动/赋值时必须同步 mirror（`refreshEditor` / `syncEditorHeight` / `syncEditorGutter` / `syncEditorScroll`），程序赋值要使用原生 `value` setter 并派发 `input` 事件。
3. **弹窗挂 body**：全屏弹窗/Portal 菜单必须挂在 `document.body`，避免被祖先 `overflow: hidden` 裁剪。
4. **SQL 必须带归属过滤**：所有业务查询带 `user_id` 或角色判断，新增接口同样遵守。
5. **数据变更先备份**：涉及表结构/迁移的改动，先在真实库上验证幂等与回滚。

---

## 已知限制

1. **评测/对话/模板/语境已彻底移除（v1.67→v1.71）**：前端入口、后端接口、`eval_runs` / `prompt_templates` 表与 `snapshots.eval_*` 列全部删除；不要恢复。`/api/gate/export` 不校验评测、导出头不含评测分。
2. **变量/语境配置与模板库已移除**：前端不再有「插入变量」、语境卡片、变量高亮、模板应用入口；后端 `/api/context/*`、`/api/templates*` 已于 **v1.70 删除**，仅 `applyContextReplace` 等内部函数保留（提交/导出使用）。
3. **全量备份中的模型 Key 依赖本机主密钥**：`model_configs.api_key` 由 `data/.vault-key` 加密；跨机恢复时需同时复制该文件，否则导入后这些 Key 无法解密（界面会提示，需重新填写）。
4. **会话为内存存储**：重启服务后需重新登录；禁用 / 踢下线 / 重置密码通过 `session_version` 立即失效。
5. **删除账号分两种**：无业务数据可直接删除；有数据时超管可选择强制删除（业务数据移交给当前超管 / 连同数据彻底删除，v1.69 起为物理删除不可恢复）。
6. **删除不可恢复（v1.69.0 产品决定）**：回收站已删除，公司/项目/知识条目/提交记录删除即物理删除并级联清理，没有撤销入口；重要数据请先备份或导出。
7. **未做 HTTPS**：局域网仍为 HTTP 明文，仅用于可信内网。
8. **真实浏览器自动化受本机限制**：受限沙箱下本机系统策略拒绝 Edge 的命名管道/IPC；在 `danger-full-access` 策略下 Edge headless 可正常启动（v1.67.1 起用于列宽像素实测）。常规回归仍用 jsdom DOM 级回归；像素级 UI 建议人工抽查。
9. **知识库不再解析、不再分块（v1.72.0 产品决定）**：只接受 `.md` / `.txt`，一文件一条、原样保存、单条 ≤64KB；
   pdf / doc / docx / xls / xlsx 一律拒绝且**不提供兼容层**；旧备份里的 Q/A 文本导入后会留空标题/正文，需要旧内容时用 `data/backups/manual/v1.72-export/*.csv` 手工补录。
10. **用量看板、功能权限、项目只读授权已移除（v1.68.0 产品决定）**：不要恢复对应 UI/接口/表结构；历史用量 43 条仅存于升级前 CSV 与备份（`data/backups/manual/v1.68-export/`）。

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
超管在「模型配置中心 → 快速设置 .env Key」配置系统 Key，或每人在模型配置中保存自己的 Key；普通用户 3 次试用用完后必须配置私有 Key。

**Q：导入备份会覆盖账号吗？**
分两种：导入「业务数据」备份只替换 10 张业务表，账号保持不变；导入「全量」备份会同时替换 `users` / `teams` / `app_settings` / 置顶表，导入后可能需要重新登录；旧备份中的 `audit_logs` 表按未知表跳过。

**Q：局域网内其他电脑打不开？**
1) 确认 `.env` 有 `LAN_ACCESS=true` 且已重启；2) 启动日志应出现 `[server] [LAN] 局域网访问: http://...`；3) 以管理员运行 `autostart/open-lan-firewall.ps1` 放行 3100；4) 用 `http://<本机局域网IP>:3100` 访问，不要用 `127.0.0.1`。若仍失败，检查是否处于「公用网络」配置文件或路由隔离。

**Q：忘记密码 / 账号被禁用怎么办？**
超管在「系统管理 → 用户与团队」重置密码为 `123456` 或启用账号；被禁用账号无法登录，启用后即可恢复。

**Q：置顶为什么换浏览器还在？**
v1.62 起置顶存储于数据库 `project_pins`，按用户独立保存，不再依赖 localStorage。

**Q：以前提示词里的 `{{变量}}` 现在怎么办？**
2026-11-25 起已移除「插入变量」与「语境配置」界面及前端高亮/提示，直接写具体内容即可。旧提示词中的 `{{industry}}` 等占位符若仍存在，服务端会按项目遗留 `context_json` 替换（为空时替换为「通用」）；如需完全保留字面量，请手动改为普通文本。

**Q：开机后服务没有自动启动？**
- systemd：`systemctl status newrock` 与 `journalctl -u newrock -n 50`（常见为 node 路径或目录权限问题）；
- Windows：任务计划程序查看 `NewRockAIWorkbench` 的上次运行结果，日志在 `logs/service.log`；
- 容器：确认 `pid 1` 是否为 systemd，否则改用 supervisord 方案。

---

## 相关文档

- [开机自启详细说明](autostart/README-自启说明.md)
- [API 参考（精简）](API_REFERENCE.md)
- [历史版本说明与 QA 记录](docs/versions/)（v1.60 需求 → v1.70 升级说明）
- [v1.61_update9 端口与自启说明](docs/versions/UPDATE_v1.61_update9.md)
