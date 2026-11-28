# NewRock AI Workbench v1.70.0

企业级、多租户的**提示词协作与 AI 资产管理平台**。纯 Node.js（Express 5）+ 原生前端构建，用于集中管理 AI 智能体的提示词、知识库、多模型路由与提交记录。数据通过 SQLite 本地存储；默认仅监听本机 `127.0.0.1:3100`，开启 `LAN_ACCESS` 后可让局域网内设备访问。

> **版本说明**：当前代码为 **v1.60 底座 + v1.61 知识库结构化升级 + v1.62（局域网 / 权限框架 / 置顶 / 跨公司克隆 / 个人 Key / 账号治理 / 备份与运维）+ v1.63（评测历史 / 客户级授权 / 回收站 / 知识库分页 / 用量看板 / 所有权移交 / 用户治理 + 顶部精简）+ v1.63.1（备份降噪：每日 10:00 / 保留 7 份 / 关闭启动前快照）+ v1.64（回收站批量治理与保留期配置 / 用量 CSV 导出与阈值告警）+ v1.65（审计日志分页筛选 / 用量逐条明细导出 / 提交记录备注可编辑 / 只读编辑器可见性 / 首登加载提速 / 文案统一为「提交记录」）+ v1.65.1（登录页极简改版：品牌移出卡片、删除登录/注册胶囊标签组；首页项目树默认收起且展开态不被数据刷新重置）+ v1.66.0（登录页重构：logo 主标题 + 浅蓝副标题、密码眼睛图标、记住我 30 天、忘记密码提示；默认密码登录不再提醒改密）+ v1.67.0（产品做减法：移除「智能体评测」板块与多轮对话模拟器，导航收敛为提示词编辑 / 知识库 / 提交记录三大 Tab；后端评测接口仅保留兼容）+ v1.67.1（提交记录表格列宽修复：生成时间列左移 38px、操作列加宽至 190px，三按钮不再被压/遮挡）+ v1.68.0（轻量化批次 1：彻底删除功能权限 / 项目只读授权 / 用量看板，系统管理收敛为 3 Tab；删 8 条接口与 3 张表/3 个字段，旧备份兼容）+ v1.69.0（轻量化批次 2：彻底删除回收站，软删除改为物理删除 + 级联，系统管理收敛为 2 Tab；删 6 条接口、12 个软删列、4 个索引与保留期配置，旧备份兼容）+ v1.70.0（轻量化批次 3：彻底删除审计日志（黑匣子），模型配置中心只保留 DeepSeek；删 16 条遗留接口、死代码与 4 个依赖，压缩 logo、删除 vbs.ico、归档历史冒烟）**。
> `package.json`、启动日志与 `/api/health` 统一为 `1.70.0`。

---

## 目录

- [功能特性](#功能特性)
- [v1.70.0 更新要点](#v1700-更新要点)
- [v1.69.0 更新要点](#v1690-更新要点)
- [v1.68.0 更新要点](#v1680-更新要点)
- [v1.67.1 更新要点](#v1671-更新要点)
- [v1.67.0 更新要点](#v1670-更新要点)
- [v1.66.0 更新要点](#v1660-更新要点)
- [v1.65.1 更新要点](#v1651-更新要点)
- [v1.65 更新要点](#v165-更新要点)
- [v1.64 更新要点](#v164-更新要点)
- [v1.63.1 更新要点](#v1631-更新要点)
- [v1.63 更新要点](#v163-更新要点)
- [v1.62 更新要点](#v162-更新要点)
- [v1.61 更新要点](#v161-更新要点)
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
- ~~模板库~~：前端入口已于 v1.63 移除，后端 `/api/templates*` 于 **v1.70.0 删除**（`prompt_templates` 表保留在备份范围）。
- 本地草稿：按项目写入 `localStorage`，切换项目自动恢复。
- 提交时可填写版本备注，并支持 `Ctrl/Cmd + S` 快捷提交。

### 知识库

- 导入格式：`.txt` / `.md` / `.markdown` / `.doc` / `.docx` / `.xls` / `.xlsx` / `.pdf`（旧版 `.doc` 为二进制 OLE，仅做文本容错提取，建议先另存为 `.docx`）。
- 两种入库模式：
  - **保留原结构（智能分块）**：本地 Markdown 算法，按 `#` ~ `######` 标题切块，单块超过 1500 字符先按段落、再按字符强切；表格自动拆成“子表 + 自然语言描述”（如“中环店的电话是 3100 2002”），不调用大模型。
  - **提取为 Q/A 问答对**：调用大模型把文本改写为标准问答对。
- 知识库列表：关键字搜索、冲突检测（同问题不同答案）、Markdown 安全渲染（marked + DOMPurify），表格限高并可横向滚动。
- 在线编辑：直接编辑原始 Markdown 源码（不做渲染），保存时写入新版本记录。
- 删除：支持单条与批量；**批量删除严格串行**，避免 SQLite 锁死。
- 导出：`.txt` / `.md`，带 UTF-8 BOM，Windows 记事本/Excel 打开不乱码。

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

- 「智能体评测」板块与多轮对话模拟器已于 **v1.67.0 移除**（产品做减法）：前端不再有评测 Tab、对话模拟器、AI 出题、一键回归、评测历史与评测导出入口。
- `/api/eval/*`、`/api/chat/reply` 于 **v1.70.0 删除**；`eval_runs` 表与 `snapshots.eval_pass/eval_score/eval_run_id` 列保留在备份范围；提交不再关联新评测，导出不再校验评测结果。
- 「功能权限」「项目只读授权」「📊 用量看板」已于 **v1.68.0 彻底移除**（UI + 接口 + 数据表/字段）：不再有按角色/用户关闭功能的门禁，不再有共享只读授权，不再记录 LLM 用量与成本。旧备份导入仍兼容。
- 「回收站」已于 **v1.69.0 彻底移除**：项目 / 公司 / 知识条目 / 提交记录的删除改为**物理删除 + 级联**（公司 → 项目 → 知识库/提交记录），立即不可恢复、无回收站入口；系统管理收敛为 2 Tab（用户与团队 / 备份与运维）。
- 「审计日志」与「语境 / 评测 / 对话 / 模板」接口已于 **v1.70.0 删除**：`audit_logs` 表 DROP、`logAction` 移除、系统管理菜单不再有审计入口；16 条遗留接口现均 404。

### 备份与迁移

- 备份两档：**业务数据**（10 张业务表，兼容旧备份）与**全量**（额外含 `users` / `teams` / `app_settings` / `project_pins` / `company_pins`）。v1.68 起旧备份中的已删表（`read_grants` / `project_grants` / `llm_usage`）与已删字段会被**接受并跳过**；v1.69 起旧备份行中的 `deleted_at/deleted_by/deleted_batch` 软删字段同样被忽略；v1.70 起旧备份中的 `audit_logs` 表按未知表跳过。
- 备份导入：按 `version/scope` 分流严格校验（字段白名单、主键、引用完整性、至少 1 个可登录超管）；导入前自动落一份全量安全备份；事务失败自动回滚。
- 自动备份：**每日 10:00 在线备份一次，保留 7 份**（`BACKUP_AUTO_HOUR` / `BACKUP_AUTO_KEEP` 可调）；**启动前快照默认关闭**（`BACKUP_STARTUP_ENABLED=true` 可临时开启，保留 3 份）；管理面板可查看、手动触发与清理。
- 数据库自动迁移：旧库改名、补列、多租户升级、`prompt_templates` 重建表，全部幂等，失败不影响启动。
- 项目克隆：支持**跨公司克隆**（A 公司项目 → B 公司），可选「仅最新提交记录 / 全部提交记录 / 不复制」；知识库保留 `structure_mode`。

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

## v1.70.0 更新要点

| 类别 | 内容 |
|---|---|
| 删除审计日志 | 彻底移除「审计日志（黑匣子）」：删 `GET /api/admin/audit-logs`（现 404）、`inferAuditLevel` / `logAction` 与 **38 处**写日志调用、建表与 v5 补列/回填、3 个索引、备份清单条目；前端删系统管理菜单项、弹窗 HTML、`.audit-*` CSS 与面板 JS |
| 模型中心只留 DeepSeek | 删「厂商」下拉（固定文案 DeepSeek）/ Base URL / 显示名称 / ⚡快速添加；后端 `provider` 仅接受 `deepseek`（其余 400「仅支持 DeepSeek 模型」），`base_url` / `display_name` 可省略（缺省官方端点 / `DeepSeek`），`/api/models/test` 的 `base_url`、`model_name` 均可省略 |
| 删 15 条遗留接口 | `POST /api/admin/users/assign-team`、`/api/context/{get,save,extract}`、`GET /api/projects/export_zip`、`POST /api/companies/delete`、`/api/eval/{run,runs,generate_questions,export}`、`POST /api/chat/reply`、`/api/templates{,/save,/delete,/extract}`（路由 70 → **54**） |
| 删死代码 | 评测 L1/L2 / 中文数字检测 / `sha256Hex` / 提交时「关联同版评测」代码块与响应 `eval_run_id` / `parseExtractResult`、对话 5 个常量与 4 个函数、`setRequestProjectId`、`KNOWN_LLM_HOSTS`、`archiver` 导入 |
| 数据迁移（破坏性） | 启动事务内幂等：`DROP INDEX idx_audit_logs_{created,user,action}` → `DROP TABLE audit_logs`；**迁移前已备份** `data/backups/manual/pre-v1.70-20261128_1730.db`（+ `-raw` 含 -wal/-shm）并导出 `data/backups/manual/v1.70-export/audit_logs_20261128_1730.csv`（164 行） |
| 依赖与资源 | 删 `cheerio` / `typescript` / `@types/node` / `archiver`（`npm install` 移除 62 个包）；`logo.png` 133,843 → **14,017 字节**（1200×342 PNG8 带透明）；删 `vbs.ico`（108KB）；历史冒烟移入 `scripts/legacy/` |
| 前端 | 事件处理函数 84 → **78**；系统管理菜单 5 项（无审计）；备份弹窗文案去掉「审计日志」 |
| 备份兼容 | 旧全量备份仍含 `audit_logs` 表时按「未知表接受并跳过」，导入 200 success、业务数据可读 |
| 测试与规模 | 路由 70 → **54**；冒烟 **127/127**；DOM **142/142**；事件 **78**；文案 0；`server.js` 4192 → **3238 行**；`index.html` 5491 → **4865 行** |
| 兼容性 | 历史表 `eval_runs` / `prompt_templates` / `modules` / `module_versions` 与 `snapshots.eval_pass/eval_score/eval_run_id` 列保留；旧备份可导入 |

---

## v1.69.0 更新要点

| 类别 | 内容 |
|---|---|
| 删除回收站 | 删除 6 条接口：`GET /api/recycle/list`、`POST /api/recycle/restore`、`POST /api/recycle/purge`、`POST /api/recycle/purge-batch`、`GET|POST /api/admin/recycle/settings`、`POST /api/admin/recycle/prune`（现均 404） |
| 物理删除 + 级联 | `softDelete*` 改为物理删除：公司 → 项目 → 知识库（含版本） / 提交记录，并清理 `project_pins` / `company_pins`；删除后立即不可见、重复删除 404、无孤儿数据 |
| 数据迁移（破坏性） | 启动事务内幂等：先按级联顺序物理清理历史软删行（防删列后复活），再删 12 个软删列（`companies/projects/kb_items/snapshots` × `deleted_at/deleted_by/deleted_batch`）、4 个 `*_deleted` 索引、`app_settings.recycle_retention_days`；**迁移前已备份** `data/backups/manual/pre-v1.69-20261128_1345.db`（+ `-raw` 含 -wal/-shm）与回收站 CSV 导出 |
| 定时清理 | 删除启动 90 秒后 / 每 24h 的回收站过期清理定时器 |
| 前端 | 系统管理 **3 Tab → 2 Tab**（用户与团队 / 备份与运维）；删除回收站 Tab/pane、恢复/保留期/批量彻底删除全部 JS；删除确认框与提示改为「不可恢复」；事件处理函数 93 → **84** |
| 删除文案 | 项目/公司/知识条目/提交记录删除成功提示「已删除（不可恢复）」；账号强制删除「连同数据彻底删除」改为物理删除口径 |
| 备份兼容 | 旧备份行仍含 `deleted_at/deleted_by/deleted_batch` 字段时「接受并跳过」，导入后可读 |
| 测试与规模 | 路由 76 → **70**；冒烟 **130/130**；DOM **145/145**；事件 **84**；文案 0；`server.js` 4547 → **4192 行**；`index.html` 5708 → **5491 行** |
| 兼容性 | 无新依赖；旧备份可导入；评测/模板/语境兼容接口不动 |

---

## v1.68.0 更新要点

| 类别 | 内容 |
|---|---|
| 删除功能权限 | 删除 3 条接口（`/api/admin/features`、`/api/admin/features/matrix`、`/api/admin/users/features`）、`FEATURE_DEFS/KEYS/MATRIX/ROUTE_RULES`、`featureGate` 中间件与个人覆盖解析；`auth/me` 与用户列表不再返回 `features/overrides`；`users.feature_overrides` 列删除 |
| 删除只读授权 | 删除 2 条接口（`/api/projects/grants`、`/api/projects/grants/save`）与 `hasReadGrant/isReadOnlyGrantee`、授权清理逻辑；`read_grants`、`project_grants` 表删除；项目/公司菜单「共享只读」入口移除 |
| 删除用量看板 | 删除 3 条接口（`/api/admin/usage/summary|export|settings`）、`recordLlmUsage` 与 `llm_usage` 表、告警阈值、模型单价列与成本估算；模型配置弹窗不再有单价输入 |
| 系统管理 | 6 Tab → **3 Tab**（用户与团队 / 备份与运维 / ♻️ 回收站；回收站归批次 2 再删，最终 2 Tab） |
| 数据迁移 | 启动时事务内幂等删表/删列；**迁移前已备份** `data/backups/manual/pre-v1.68-20261128_1250.db` 并导出授权 4 条 / 用量 43 条等 CSV 至 `data/backups/manual/v1.68-export/` |
| 备份兼容 | 旧全量备份含已删表/字段时「接受并跳过」，不再报未知表/未知字段；导入后清理残留 `feature_matrix`/`usage_alert_*` |
| 测试与规模 | 路由 84 → **76**；冒烟 **135/135**；DOM **150/150**；事件 108 → **93**；文案 0；`server.js` 5267 → 4547 行；`index.html` 6404 → 5708 行 |
| 兼容性 | 无新依赖；旧备份可导入；历史评测/模板/语境兼容接口不动 |

---

## v1.67.1 更新要点

| 类别 | 内容 |
|---|---|
| 列宽修复 | 提交记录表格（`table.snapshot-table`）删「评测状态」列后遗留 5 列 CSS：生成时间列 `170px` → `148px`（左对齐、`padding-left:12px`、`nowrap`），操作列 `130px/居中` → `190px/右对齐`（表头 `padding-right:22px`），删除两条 `nth-child(5)` 规则 |
| 位移口径 | 生成时间左移 (148+190)−(170+130)=**38px≈1cm**；`table-layout: fixed` 下与容器宽度无关，1366px 视口实测列宽 40/630/148/190，无横向滚动、三按钮（预览 / 下载 ▾ / 复制）完整 |
| 兼容性 | 纯 CSS 改动，**无接口/表结构/依赖变更**，测试基线不变（冒烟 150/150、DOM 145/145、事件 108、文案 0） |

---

## v1.67.0 更新要点

| 类别 | 内容 |
|---|---|
| 移除评测板块 | 删除第 3 个 Tab「⚖️ 智能体评测」及整张卡片：多轮对话模拟器、AI 生成测试用例、一键回归、评测历史、评测用例导出与「填入对话」全部入口移除；`switchTab`、功能门禁与系统管理「功能权限」同步收敛 |
| 三 Tab 导航 | 产品面收敛为「提示词编辑 / 知识库 / 提交记录」；提交记录列表移除「评测状态」列，不再按 `eval_pass` 禁用勾选与下载（所有提交记录均可批量下载） |
| 后端兼容 | 评测路由与 `eval_runs` 表保留（无 UI 调用方）；`/api/gate/export` 移除评测门禁与导出头中的评测分；提交仍写死 `eval_pass=1 / eval_score=5.0` 以兼容历史数据 |
| 功能权限 | 功能组由 4 个降为 3 个（提示词编辑 / 知识库 / 提交记录）；`feature_matrix` 与个人覆盖中的旧 `eval` 键静默忽略 |
| 测试与规模 | 冒烟 **150/150** 不变（后端兼容层仍覆盖）；DOM 回归 146 → **145**（评测段移除、新增 4 条「已移除」断言）；事件处理函数 113 → **108**；`index.html` 约 7.2k → 6.4k 行 |
| 兼容性 | **无表结构变更、无新依赖、路由仍 84 条**；导出文件不再含评测分字段 |

---

## v1.66.0 更新要点

| 类别 | 内容 |
|---|---|
| 登录页重构 | 单列居中：品牌区（卡片外，**纵向堆叠**：`logo.png` 作主标题、`AI Workbench` 作大写品牌标签副标题 14px/700/字距 `.10em`/`#0c479b`（取 logo「迅」字同色）/`opacity:.8`，显式使用 Segoe UI 避免雅黑拉丁字形）→ 400px 卡片 → 页脚；背景改为极弱浅灰径向渐变，卡片 18px 圆角 + 多层柔和悬浮阴影 |
| 密码可见性 | 密码框右侧极简线性 SVG 眼睛按钮：点击切换 `password ↔ text`，图标在「眼睛 ↔ 带斜杠眼睛」间切换，同步 `aria-label` / `aria-pressed` |
| 选项行 | Flex 两端对齐：左侧原生 checkbox「记住我」（`accent-color` 品牌色），右侧「忘记密码？」文字链接（无自助重置，仅提示联系管理员） |
| 记住我 | 勾选后账号写入 `localStorage`（下次自动回填并勾选），登录会话 Cookie 由 2 小时延长到 **30 天**；不保存密码。受 MemoryStore 限制，服务重启后会话仍需重新登录 |
| 默认密码 | **移除首登改密门禁**：登录页删除 `#pwd-panel` 与「检测到默认密码」提示；`/api/auth/login|me` 不再返回 `need_change_password`；建号 / 重置密码不再置 1，提示语改为中性；默认密码可直接登录、无任何提醒 |
| 兼容性 | 无表结构变更（保留 `need_change_password` 列，不 DROP）、无新依赖、路由仍 **84 条**；`/api/auth/login` 新增可选 `remember` 参数 |

---

## v1.65.1 更新要点

| 类别 | 内容 |
|---|---|
| 登录页改版 | 品牌移到卡片之外：`logo.png` 与「AI Workbench」同一行、baseline 对齐后整组居中；文字取 logo「时」字同色 `#0c479b`、字号与 logo 内文字一致（18px/700）；**删除「登录 / 注册」胶囊标签组及其灰色底框**；卡片只留表单（浅灰填充输入框、蓝色主按钮）；注册改为底部文字链接（自助注册关闭时隐藏并提示找管理员）；页脚改为 `.login-foot` 显示版本与访问模式 |
| 首页项目树默认收起 | 登录 / 刷新后所有公司分组折叠（只显示公司名 + ▶）；展开态存 `expandedCompanyIds`（内存、不落 localStorage），重命名 / 置顶 / 增删等 `fetchData()` 后不再重置；新建 / 克隆 / 选中项目自动展开其所属公司并在树中高亮 |
| 兼容性 | **无 API、无表 / 列变更**（路由仍 84 条、无新依赖）；`scripts/smoke-v1.65.mjs` 版本断言改为读 `package.json` |

---

## v1.65 更新要点

| 类别 | 内容 |
|---|---|
| 审计日志可用性 | `GET /api/admin/audit-logs` 新增 `page/page_size/user_id/q/from/to`，返回 `total/has_more/summary{info,warn,danger}`；`audit_logs` 新增 3 个索引；面板加日期范围 / 用户 / 关键词筛选与翻页；`limit` 保留为 `page_size` 别名（上限 200） |
| 用量明细导出 | `GET /api/admin/usage/export?mode=detail`：逐条 14 列（含项目 / 耗时）+ 合计行 + BOM；`max_rows`（默认 5 万）超限返回 400 `TOO_MANY_ROWS`，不静默截断；聚合导出行保持原样 |
| 提交记录备注可编辑 | 新接口 `POST /api/snapshots/update-remark` `{id,remark}`：≤200 字、空串清除、项目可写校验、审计 `snapshot_remark_update`；列表备注单元格点击即改 |
| 只读项目编辑器修复 | 共享只读项目原本因 textarea 不透明底色盖住镜像文字，正文**完全不可见**；改为 10% 半透明底（`--readonly-tint`）+ 虚线边框，正文可见可复制 |
| 首登加载提速 | `index.html` 移除两条解析阻塞的 bootcdn 脚本，改用本地 `/vendor/marked.min.js`、`/vendor/purify.min.js`（9.1.6 / 3.0.6）；`/vendor/*` 加入免登录静态白名单；访问日志加 ISO 时间戳 |
| 文案统一 | 提交记录删除提示改为「已删除」（成功）/「删除完成：成功 N 条，失败 M 条」；全站用户可见文案不再出现「快照」，统一「提交记录」；新增 `scripts/qa-wording.mjs` 守卫（备份域「启动前快照」保留） |
| 兼容性 | **无表 / 列变更**，仅 3 个索引；聚合导出、审计旧 `limit` 调用、发布门禁与备份策略均不变 |

---

## v1.64 更新要点

| 类别 | 内容 |
|---|---|
| 回收站批量清理 | 当前页复选框 + 全选 +「彻底删除所选」；支持按删除批次清理。新接口 `POST /api/recycle/purge-batch`：逐条串行、单次上限 200、逐条校验归属，上级级联后子记录计为 skipped |
| 保留期可视化 | 回收站面板 7/15/30/60/90 天下拉（仅超管可改）；`GET\|POST /api/admin/recycle/settings` 读写保留期与清理状态；改保留期不立即删除，下次自动清理生效 |
| 立即清理过期 | `POST /api/admin/recycle/prune`（仅超管）串行清理过期记录并写 Danger 审计；面板显示类型统计、总数、下次/上次清理时间 |
| 用量 CSV 导出 | `GET /api/admin/usage/export`：按日期 × 模型 × 用途 × 用户聚合，UTF-8 BOM + 合计行；超管全量、团管按团队 |
| 用量阈值告警 | 日 token / 日成本阈值（0=关闭，仅超管可改）；汇总返回 thresholds/alerts/today；超阈值在面板顶部黄条提示，**只展示不阻断** |
| 兼容性 | 无数据库结构变更，仅写 app_settings 三行；同路径 GET/POST 合并注册避免 405；原单条 purge 与汇总字段保持兼容 |

---

## v1.63.1 更新要点

| 类别 | 内容 |
|---|---|
| 自动备份降噪 | 删除「每次启动 60 秒后首次自动备份」；改为**每日 10:00** 一次（`BACKUP_AUTO_HOUR`），保留 **7 份**（`BACKUP_AUTO_KEEP`） |
| 启动前快照 | **默认完全关闭**（`BACKUP_STARTUP_ENABLED=false`）；关闭时启动自动清理历史启动快照；如需迁移前备份可临时设为 true（保留 3 份，仅复制非空 WAL） |
| 边车清理 | 删除 .db 时同步删除 `-wal/-shm`；启动自动清理无主边车，避免文件数虚高 |
| 可观测与清理 | 备份面板显示总量/策略/下次自动时间；新增「清理旧备份」按钮与 `POST /api/admin/backups/prune`（超管，审计 Danger） |
| 漏备份兜底 | 最近 auto 不存在或超过 24h 时，启动 5 分钟后补备一次，随后回到每日 10:00 |
| 升级注意 | 可选在 `.env` 设置 `BACKUP_AUTO_HOUR` / `BACKUP_AUTO_KEEP` / `BACKUP_STARTUP_ENABLED`；本次无数据库结构变更 |

---

## v1.63 更新要点

| 类别 | 内容 |
|---|---|
| 评测历史（不拦截） | `POST/GET /api/eval/runs` 落库评测结果（用例/通过/L1 失败/平均分/提示词哈希），评测页显示最近 5 次；提交关联同版评测 `eval_run_id`，但 `eval_pass=1 / eval_score=5.0` 与导出门禁行为保持不变（**v1.67.0 起评测页已移除，此能力仅保留后端兼容**） |
| 只读授权升级 | 新表 `read_grants`：客户级（覆盖该客户后续新项目）或项目级 × 用户 / 团队 / 所有团队；旧 `project_grants` 自动迁入；公司/项目菜单均有「共享只读…」入口 |
| 回收站 | 项目 / 公司 / 知识条目 / 提交记录软删除，按批次恢复；保留 30 天自动清理；修复删除项目/公司遗留孤儿知识库与提交记录的问题 |
| 知识库分页 | `/api/kb/list` 支持 `page/page_size/q`；前端 50 条/页 + 服务端搜索；单文件上限 `KB_MAX_FILE_MB`（默认 20MB），超限返回 413 JSON |
| 用量/成本看板 | 新增 `llm_usage` 记录每次 LLM 调用的 token/耗时/用途/模型；系统管理「📊 用量看板」按模型/用户/天聚合；模型配置新增输入/输出单价（元/百万 token） |
| 所有权移交 | 项目菜单「👤 移交所有权…」，同步项目/知识库/提交记录归属；超管任意、团管限本团队 |
| 父级公司置顶 | 公司菜单「📌 置顶（全部内容）」：以公司名义进入置顶区并展示旗下全部项目，普通树中不再重复；按用户隔离，只读授权用户也可置顶可见公司 |
| 用户治理 | 超管可编辑用户角色与团队（团队管理员必须选团队，保存后强制重登）；有数据账号支持强制删除：数据移交超管或连同数据进回收站 |
| 顶部精简 | 顶部 6 个入口合并为 1 个「系统管理」齿轮菜单（用户与权限/备份/审计/快捷键/模型配置/退出）；删除功能导航与备份 JSON 快捷图标 |
| 编辑页精简 | 删除「应用模板」「恢复初始模板」入口与模板弹窗；新建项目弹窗「创建客户或行业」改为与「新增项目」一致的圆+图标按钮，文案统一 |
| 缺陷修复 | AI 润色缺少 `stripCodeFence` 导致 500；团管空团队越权；assign-team 隐式降级；上传 413；L1 中文数字误判；成本舍入；同路径 GET/POST 路由 405 |

> 升级提醒：首次以 v1.63 启动前先把 `data/newrock.db`（含 `-wal/-shm`）复制到 `data/backup-v1.63/`。迁移只新增表/列，不重建、不删除旧数据；启动前仍会自动做文件级快照。

---

## v1.62 更新要点

| 类别 | 内容 |
|---|---|
| 局域网访问（P0） | 新增 `LAN_ACCESS` 开关：默认仅本机，开启后监听 `0.0.0.0`；`Host/Origin` 白名单放行 RFC1918 私有网段与 IPv6 ULA/链路本地，仍拒绝任意域名（防 DNS rebinding）。启动日志打印局域网访问 URL |
| 功能级权限 | `app_settings.feature_matrix` 角色默认矩阵 + `users.feature_overrides` 个人三态覆盖；4 个功能组（提示词编辑 / 知识库 / 评测 / 提交记录）可独立关闭，关闭后前端隐藏入口且后端 403；超管永久全开（**v1.67.0 起评测功能组移除，仅剩 3 组**） |
| 项目只读授权 | 新增 `project_grants`：管理员可把任意项目只读共享给指定用户，覆盖项目 + 知识库 + 提交记录；所有写接口 403；编辑者/超管不受影响 |
| 项目置顶 | 置顶改为服务端持久化（`project_pins`，每人一套），只置顶项目并显示所属公司；置顶项从下方树移除，不再重复 |
| 跨公司克隆 | 克隆弹窗可选目标公司与提交记录复制模式；修复 `structure_mode` 丢失；默认复制最新提交记录，克隆品可直接回滚到原提示词 |
| 个人 API Key | 模型中心新增「一键添加我的 Key」；首次保存自动激活；支持删除与设为当前；试用耗尽自动引导；普通用户不再看到超管专用的 `.env Key` 入口 |
| 账号治理 | `users.status / session_version / last_login_at`；管理员可启用/禁用、强制下线、重置密码、删除空账号；禁用或踢下线后旧会话立即 401 |
| 备份升级 | 备份分「业务数据 / 全量」两档；全量覆盖账号与权限；导入前全量安全备份；模型 Key 跨机恢复需同步 `data/.vault-key` |
| 备份与运维 | 备份两档 + 导入校验；v1.63.1 起每日 10:00 在线备份、保留 7 份、启动前快照默认关闭；`/api/health`；日志轮转；WAL 定期 checkpoint |
| 局域网安全 | 局域网模式默认关闭自助注册；新增登录失败限流（10 分钟 10 次）；会话密钥持久化到 `data/.session-secret`，Cookie 名统一为 `newrock.sid` |

> 升级提醒：首次以 v1.62 启动前先把 `data/newrock.db`（含 `-wal/-shm`）复制到 `data/backup-v1.62/`。本次迁移只新增表与列，不重建、不删除旧数据。

---

## v1.61 更新要点

| 类别 | 内容 |
|---|---|
| 知识库切片 | 新增 `lib/markdownChunker.js`：本地 Markdown 标题切块、1500 字双重熔断、表格感知分片 + 自然语言化 |
| 新增接口 | `POST /api/kb/parse-markdown`（本地切片，不调用大模型），与旧 `/api/kb/parse`（LLM 提取）并存 |
| 文档解析 | 新增 `POST /api/kb/extract-text`，支持 `.docx`（mammoth）、`.xls/.xlsx`（SheetJS）、`.pdf`（pdf-parse） |
| 前端渲染 | 引入 marked 9.1.6 + DOMPurify 3.0.6（bootcdn 国内源，`public/vendor/` 本地兜底），知识库卡片安全渲染 Markdown |
| 表格样式 | 表格外层限高并横向滚动、单元格 1px 灰边框、JSON 代码块深色底 |
| 端口/运维 | v1.61_update9：端口 3000 → 3100，新增 `autostart/`（systemd / supervisord / Windows），未改业务逻辑 |

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JavaScript（单文件 `public/index.html`，无框架）；marked + DOMPurify 做 Markdown 安全渲染 |
| 后端 | Node.js（ESM）+ Express 5 + express-session（内存会话） |
| 数据库 | SQLite（better-sqlite3）+ WAL 模式 |
| 文档解析 | mammoth（.docx）、xlsx（.xls/.xlsx）、pdf-parse（.pdf） |
| 其他依赖 | bcryptjs、cors、dotenv、p-limit |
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
  - `snapshots` 补 `eval_pass` / `eval_score` / `remark`（v1.67 起不再有 UI 消费评测字段，仅保留历史数据兼容）；
  - `projects` 补 `context_json` / `is_public` / `public_scope` / `user_id`；
  - `model_configs` 补齐动态路由所需列；
  - 新建 `teams` / `users`，业务表补 `user_id`，旧数据归属超管（`audit_logs` 建表已于 v1.70 删除，旧库由 v1.70 迁移 DROP）；
  - 历史明文模型 Key 自动加密；
  - `prompt_templates` 三层合并为 `system_prompt` 并重建表（迁移前自动备份到 `data/backup-v1.60/`）；
  - v1.68 删 `read_grants` / `project_grants` / `llm_usage` 与 3 个字段；v1.69 删 12 个软删列 + 4 索引 + 保留期配置；v1.70 `DROP INDEX idx_audit_logs_*` + `DROP TABLE audit_logs`（均事务内幂等）。
- **备份范围**：业务备份覆盖 10 张业务表；全量备份额外含 `users` / `teams` / `app_settings` / `project_pins` / `company_pins`（v1.70 起不再含 `audit_logs`）；导入按 scope 替换对应表。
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

服务启动时注册 **54 条** `/api` 路由（启动日志会逐条打印）。主要分组：

| 分组 | 代表端点 |
|---|---|
| 鉴权 / 探活 | `POST /api/auth/login`、`/logout`、`/register`、`/change-password`；`GET /api/auth/me`、`/api/auth/config`、`/api/health` |
| 团队 / 用户 | `GET /api/teams`、`POST /api/teams/create`、`GET /api/admin/users`、`POST /api/admin/users/create`、`/role`、`/status`、`/kick`、`/delete`（支持 `force + data_mode`）、`/reset-password`、`GET /api/admin/backups`、`POST /api/admin/backups/run` |
| 知识库 | `POST /api/kb/parse`、`/parse-markdown`、`/extract-text`、`/save`、`/update`、`/delete`；`GET /api/kb/list`、`/export` |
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

1. **评测板块已移除（v1.67.0 产品决定）**：前端「智能体评测 / 多轮对话 / 一键回归 / 评测导出」入口全部删除，不要恢复；后端 `/api/eval/*`、`/api/chat/reply`、`eval_runs` 与 `snapshots.eval_pass/eval_score` 仅保留兼容。提交仍写死 `eval_pass=1 / eval_score=5.0`，`/api/gate/export` 不再校验评测、导出头不再输出评测分。
2. **变量/语境配置与模板库已移除**：前端不再有「插入变量」、语境卡片、变量高亮、模板应用入口；后端 `/api/context/*`、`/api/templates*` 已于 **v1.70 删除**，仅 `applyContextReplace` 等内部函数保留（提交/导出使用）。
3. **全量备份中的模型 Key 依赖本机主密钥**：`model_configs.api_key` 由 `data/.vault-key` 加密；跨机恢复时需同时复制该文件，否则导入后这些 Key 无法解密（界面会提示，需重新填写）。
4. **会话为内存存储**：重启服务后需重新登录；禁用 / 踢下线 / 重置密码通过 `session_version` 立即失效。
5. **删除账号分两种**：无业务数据可直接删除；有数据时超管可选择强制删除（业务数据移交给当前超管 / 连同数据彻底删除，v1.69 起为物理删除不可恢复）。
6. **删除不可恢复（v1.69.0 产品决定）**：回收站已删除，公司/项目/知识条目/提交记录删除即物理删除并级联清理，没有撤销入口；重要数据请先备份或导出。
7. **未做 HTTPS**：局域网仍为 HTTP 明文，仅用于可信内网。
8. **真实浏览器自动化受本机限制**：受限沙箱下本机系统策略拒绝 Edge 的命名管道/IPC；在 `danger-full-access` 策略下 Edge headless 可正常启动（v1.67.1 起用于列宽像素实测）。常规回归仍用 jsdom DOM 级回归；像素级 UI 建议人工抽查。
9. **知识库大文档仍不自动分块**（v1.65 未做，v1.66 候选）：`/api/kb/parse`（LLM 模式）仍按 500 字切块后**全量并发**，超长文档会占满模型队列并长时间挂起且失败块被静默丢弃；`/api/kb/parse-markdown` 一次接收全文并同步计算，超大文档会短暂阻塞事件循环；右侧「解析文本」仍固定调用 LLM 模式。建议大文档先人工拆分。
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
- [当前状态与交接说明](CURRENT_STATUS.md)
- [项目上下文与开发红线](PROJECT_CONTEXT.md)
- [v1.60 需求文档](v1.60_REQUIREMENTS.md)
- [v1.61_update9 端口与自启说明](UPDATE_v1.61_update9.md)
- [v1.62 更新说明](UPDATE_v1.62.md)
