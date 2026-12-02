# NewRock AI Workbench · 移交记录（v1.77.0 / 给新窗口）

> 更新：2026-12-03 ｜ 代码 = 生产 = **v1.77.0**（精简批次 10），已 push 到 origin/main ｜ 依据：`Readme.md`、`UPDATE_v1.77.md`、`QA_REPORT_v1.77.md` 与当前代码。

## 0. 一句话现状

单机 Node.js + Express 5 + SQLite 的提示词/知识库/提交记录工作台；**单层账号、无团队、无公共只读、无公共 Key、无自动备份、无 AI 生成、无模型配置中心**（润色 v1.75 删、模型中心 v1.76 删）。表 **7** 张（v1.77 仅删 3 个冗余列）、路由 **31** 条、依赖 5 个、`server.js` **1592 行**、服务端出站请求 **0**。

## 1. 接手前必须知道的 6 件事

1. **删除不可恢复**：客户/行业 / 项目 / 知识条目 / 提交记录 = 物理删除 + 级联，无回收站（客户删除会级联其下全部项目，v1.76 恢复该接口）。
2. **v1.73 删掉了团队、角色、禁用、踢人、删号、项目移交**；账号只能在「系统管理 → 账号管理」新建 / 重置密码。
3. **v1.75 删 AI 润色、v1.76 删模型配置中心**：`/api/models*` 4 条路由 404、`model_configs` 表 DROP、AES/vault 代码删净；工作台不再调用任何大模型，也不读取任何 API Key（`.env` 的 `DEEPSEEK_API_KEY` 已废止）。
4. **备份只剩手动**「立即备份」（`data/backups/auto/*.db`），不再自动备份、不自动清理；恢复 = 停服覆盖。
5. 会话是 MemoryStore，**重启即全员重登**；局域网 HTTP 明文，仅可信内网。
6. 迁移是幂等 + 事务内 + 迁移前留档；但 **DROP 不可逆**，动生产前先复制 `data/newrock.db`。

## 2. 版本与运行信息

| 项 | 值 |
|---|---|
| 版本 | `1.77.0`（`/api/health`、启动 banner、`package.json` 三处一致） |
| 端口 | 默认 `127.0.0.1:3100`；`LAN_ACCESS=true` → `0.0.0.0:3100` |
| 数据库 | `data/newrock.db`（WAL） |
| 主密钥 / 会话密钥 | `data/.vault-key`（历史保留，不再读写）/ `data/.session-secret` |
| 表 | `companies` `projects` `kb_items` `snapshots` `users` `project_pins` `company_pins` = **7**（v1.77 仅删列：`snapshots.module_versions_json`、`kb_items/snapshots.user_id`） |
| 路由 | **31** 条（启动日志逐条打印） |
| 依赖 | bcryptjs / better-sqlite3 / dotenv / express / express-session = **5** |
| 生产实例 | 由 `autostart/start-newrock-silent.vbs` 持久运行；health `1.77.0 / db_ok` |
| Git | HEAD = `8f64696` = origin/main（v1.76/v1.77 四个提交均已 push） |

## 3. 版本演进（摘要）

| 版本 | 内容 |
|---|---|
| v1.67–v1.69 | 删评测、回收站；删除改物理删除 + 级联 |
| v1.70 | 删审计日志 + 15 条遗留接口；模型中心只留 DeepSeek |
| v1.71 | 删 4 张死表 + 7 个遗留列 |
| v1.72 | 知识库纯文本化（一文件一条），删 Q/A、解析依赖与 4 条接口 |
| v1.73 | 账号收敛、备份收敛、删团队/角色/禁用/踢人/删号/移交/注册/JSON 备份/`.env` Key 入口/语境变量/公共只读 |
| v1.74 | 删公共 Key 免费试用与兜底：只留本人私有 Key / 超管 `.env`；删 `users.trial_count` |
| **v1.75** | 删 AI 润色全链路与 `p-limit`；删 `auth/change-password`、`prompt/assemble`；清 15 处死代码/陈旧注释 |
| **v1.76** | 删模型配置中心（4 接口 + 表 + vault 代码 + 弹窗）；恢复 `POST /api/companies/delete` 修复一级菜单「接口不存在」 |

## 4. 代码地图

| 区域 | 位置 |
|---|---|
| 常量 / 环境 / 会话密钥 | `server.js` 1–112 |
| 备份（仅 `createDatabaseBackup`） | `server.js` 113–146 |
| `initDb()`：建表 + v1.72→v1.77 迁移 | `server.js` 188–461 |
| Express 中间件 + `sendJson`/`route()`（无 cors、JSON 10MB、Origin/Host 白名单） | `server.js` 697–930 |
| 认证（登录/登出/me）+ 权限辅助 | `server.js` 932–1045 |
| 账号接口（3 条）+ 立即备份 | `server.js` 1037–1107 |
| 知识库 / 提交记录 / 客户-项目 / 克隆 / 启动 | `server.js` 1108–1786 |
| 迁移实现（v1.72→v1.77） | `server.js` 188–461 |
| 前端单文件 | `public/index.html`（约 3610 行：CSS ~810 / HTML ~180 / JS ~2.6k） |
| 登录页 | `public/login.html`（约 364 行，无注册、无 panel 机制） |

## 5. 开发红线

### 5.1 前端
- 双层编辑器（mirror div + 透明 textarea），禁止 contenteditable；改值必须用原生 setter + `input` 事件。
- `public/index.html` 仍是单文件内嵌 CSS/JS；不要拆成多文件（统计口径与 QA 脚本都按单文件）。
- 弹窗关闭统一 `.model-close-btn`，右上角；Esc 逐层关闭。

### 5.2 SQLite / 迁移
- 迁移幂等 + 事务内 + 迁移前落盘；失败只 `console.error`，不阻断启动。
- **删列前必须删掉「缺列就补」的 ALTER**，否则每次启动都会把列补回来再删（v1.73/v1.74 已清理）。
- `users.trial_count` 已删；不要再在建表 / 建号 INSERT / `publicUser` 里加回试用字段。
- 批量删除串行；删除即物理级联。

### 5.3 权限与数据
- 业务 SQL 必须带 `user_id` 过滤；超管可见全部，普通用户只看本人。
- 越权 403、不存在 404、删除后 404。
- 账号角色只有 `superadmin` / `user`；`POST /api/admin/users/create` 固定写 `user`。
- LLM：v1.76 起服务端**零出站请求**；禁止恢复润色 / 模型配置中心 / 公共 Key / 试用计数。

### 5.4 网络
- 只认字面 IP + localhost；拒绝任意域名（防 DNS rebinding）；`LAN_ACCESS` 只放行 RFC1918 / ULA / 链路本地。
- 不引入 cors；跨域需求出现时再单独评估。

## 6. 测试 / 回归

| 项 | 命令 / 说明 |
|---|---|
| 语法 | `node --check server.js`；`.qa-test/check-html.mjs` → errors 0 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` → **120/120**（v1.76 基线，含 4 条模型接口 404 与客户级联删除） |
| 页面回归 | `.qa-test\run-dom.ps1` → **118/118**（需先 `npm i --no-save jsdom`，并删 `.qa-test/data`） |
| 事件清单 | `node scripts/qa-button-inventory.mjs` → **54** |
| 文案守卫 | `node scripts/qa-wording.mjs` → 白名单外 **0**（「快照」31 行均在备份域） |
| 迁移 | `.qa-test/quick-v176.mjs`（隔离 3102 全量自检；v1.76 有 `DROP TABLE model_configs`） |
| 迁移幂等 | 同一隔离库启动两遍：第二次 `[v1.76]` 日志 0 行 |
| 真实浏览器 | `.qa-test/shot-kb-modal-v172.mjs`（headless Edge + CDP，只读探测 3100） |

## 7. 已知限制

1. v1.71→v1.76 的删表删列不可逆；留档在 `data/backups/manual/`（`pre-v1.72-*.db` ~ `pre-v1.76-*.db` 与各版 `*-export/`）。
2. 无自动备份：忘记点「立即备份」就没有当日备份；建议每周手动点一次。
3. `.env` 的 `DEEPSEEK_API_KEY` 已废止（v1.76 起无代码读取）；`data/.vault-key` 仅用于解密历史备份。
4. 旧 JSON 备份无法在 UI 恢复；`.db` 恢复需停服覆盖。
5. 未做 HTTPS；会话 MemoryStore；默认密码不再提醒。
6. `server.js` 仍单文件（1592 行），暂不拆分。

## 8. 后续批次建议

- v1.78 候选：共享类名轻量改名（`.model-close-btn` → `.modal-close-btn`、`.model-test-result` → `.form-hint`，影响 5 个弹窗，需同步 DOM 回归）。
- 可选：CSS 重复选择器合并（65 个重复定义、144 个 `!important`，需配合计算样式比对）；`openCreateModal`(139 行) 拆分。
- 只做减法与修复：清理 `data/backups/manual` 历史 CSV、继续收敛 `docs/versions`。
- 明确不做：恢复团队/角色/评测/审计/回收站、公共 Key 试用、AI 润色、JSON 备份导入、自动备份、会话持久化、HTTPS、品牌改名。

## 9. 新窗口接管步骤

1. `cd D:\prompt-studio`；`git status` 确认干净；`node --check server.js`。
2. `npm start`（或双击 `autostart/start-newrock-silent.vbs`）；`curl http://127.0.0.1:3100/api/health` 应返回 `1.77.0 / db_ok`。
3. 看启动日志：`已注册 API 路由: 31 条`；已升级过的库无 `[v1.77]` 迁移日志。
4. 跑冒烟 + DOM 回归，基线见 §6。
5. 改代码前先读 `Readme.md` 的「开发红线」与本节。

## 10. 协作偏好

- 中文沟通；先给结论与数字，再展开；**减法优先**（能删就删，不新增接口/依赖）。
- 每批次产出 `UPDATE_vX.md` + `QA_REPORT_vX.md`，历史版本归档到 `docs/versions/`（只保留最近 3 版）。
- 生产发布前必须本地隔离库跑迁移两遍；发布后记录 health、日志与表结构实测。
