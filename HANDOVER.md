# NewRock AI Workbench · 移交记录（v1.74.0 / 给新窗口）

> 更新：2026-11-28 ｜ 代码 = 生产 = **v1.74.0**（减法批次 7）｜ 依据：`Readme.md`、`UPDATE_v1.74.md`、`QA_REPORT_v1.74.md` 与当前代码。

## 0. 一句话现状

单机 Node.js + Express 5 + SQLite 的提示词/知识库/提交记录工作台；**单层账号（超管 / 普通用户）、无团队、无公共只读、无公共 Key 试用、无自动备份**。表 8 张、路由 37 条、依赖 6 个、`server.js` 约 2.2k 行。

## 1. 接手前必须知道的 6 件事

1. **删除不可恢复**：项目 / 知识条目 / 提交记录 = 物理删除 + 级联，无回收站。
2. **v1.73 删掉了团队、角色、禁用、踢人、删号、项目移交**；账号只能在「系统管理 → 账号管理」新建 / 重置密码。
3. **v1.74 删掉了公共 Key 免费试用**：普通用户没有私有 Key 时 AI 润色直接 403，必须自配 Key；只有超管可用 `.env` 的 `DEEPSEEK_API_KEY` 兜底。
4. **备份只剩手动**「立即备份」（`data/backups/auto/*.db`），不再自动备份、不自动清理；恢复 = 停服覆盖。
5. 会话是 MemoryStore，**重启即全员重登**；局域网 HTTP 明文，仅可信内网。
6. 迁移是幂等 + 事务内 + 迁移前留档；但 **DROP 不可逆**，动生产前先复制 `data/newrock.db`。

## 2. 版本与运行信息

| 项 | 值 |
|---|---|
| 版本 | `1.74.0`（`/api/health`、启动 banner、`package.json` 三处一致） |
| 端口 | 默认 `127.0.0.1:3100`；`LAN_ACCESS=true` → `0.0.0.0:3100` |
| 数据库 | `data/newrock.db`（WAL） |
| 主密钥 / 会话密钥 | `data/.vault-key` / `data/.session-secret` |
| 表 | `model_configs` `companies` `projects` `kb_items` `snapshots` `users` `project_pins` `company_pins` = **8** |
| 路由 | **37** 条（启动日志逐条打印） |
| 依赖 | bcryptjs / better-sqlite3 / dotenv / express / express-session / p-limit = **6** |
| 生产实例 | PID 3916（2026-11-28 22:06 启动）；health `1.74.0 / db_ok / lan` |
| Git | `427e65d` feat(v1.74) + 本 docs 提交（本地，未 push） |

## 3. 版本演进（摘要）

| 版本 | 内容 |
|---|---|
| v1.67–v1.69 | 删评测、回收站；删除改物理删除 + 级联 |
| v1.70 | 删审计日志 + 15 条遗留接口；模型中心只留 DeepSeek |
| v1.71 | 删 4 张死表 + 7 个遗留列 |
| v1.72 | 知识库纯文本化（一文件一条），删 Q/A、解析依赖与 4 条接口 |
| v1.73 | 账号收敛（建号/重置）、备份收敛（立即备份）、删团队/角色/禁用/踢人/删号/移交/注册/JSON 备份/`.env` Key 入口/语境变量/公共只读；删 `teams`+`app_settings` 与 11 列、`cors`、vendor 库 |
| **v1.74** | 删公共 Key 免费试用与兜底：只留本人私有 Key / 超管 `.env`；删 `users.trial_count`、`TRIAL_EXHAUSTED`、前端试用状态条与 8 处死代码 |

## 4. 代码地图

| 区域 | 位置 |
|---|---|
| 常量 / 环境 / 加密 / 会话密钥 | `server.js` 1–170 |
| 备份（仅 `createDatabaseBackup`） | `server.js` 169–198 |
| `initDb()`：建表 + v1.68→v1.74 迁移 | `server.js` 240–730 |
| LLM 路由（私有 Key / 超管 `.env`） | `server.js` 780–950 |
| Express 中间件（无 cors、JSON 10MB、Origin/Host 白名单） | `server.js` 1020–1100 |
| 认证（登录/登出/me/改密）+ 权限辅助 | `server.js` 1190–1290 |
| 账号接口（3 条）+ 立即备份 | `server.js` 1360–1440 |
| 知识库 / 提交记录 / 项目 / 公司 / 模型 / 润色 / 克隆 | `server.js` 1450–2110 |
| 迁移实现 | `server.js` 620–730 |
| 前端单文件 | `public/index.html`（约 4056 行：CSS ~870 / HTML ~230 / JS ~2.9k） |
| 登录页 | `public/login.html`（约 380 行，无注册） |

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
- LLM：普通用户只走本人私有 Key；禁止恢复公共 Key / 超管模型借用 / 试用计数。

### 5.4 网络
- 只认字面 IP + localhost；拒绝任意域名（防 DNS rebinding）；`LAN_ACCESS` 只放行 RFC1918 / ULA / 链路本地。
- 不引入 cors；跨域需求出现时再单独评估。

## 6. 测试 / 回归

| 项 | 命令 / 说明 |
|---|---|
| 语法 | `node --check server.js`；`.qa-test/check-html.mjs` → errors 0 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` → **121/121**（v1.74 基线） |
| 页面回归 | `.qa-test\run-dom.ps1` → **125/125**（需先 `npm i --no-save jsdom`，并删 `.qa-test/data`） |
| 事件清单 | `node scripts/qa-button-inventory.mjs` → **60** |
| 文案守卫 | `node scripts/qa-wording.mjs` → 白名单外 **0**（「快照」31 行均在备份域） |
| 迁移 | `.qa-test/quick-v174.mjs`（隔离 3102 全量自检 **29** 项） |
| 迁移幂等 | 同一隔离库启动两遍：第二次 `[v1.74]` 日志 0 行 |
| 真实浏览器 | `.qa-test/shot-kb-modal-v172.mjs`（headless Edge + CDP，只读探测 3100） |

## 7. 已知限制

1. v1.71→v1.74 的删表删列不可逆；留档在 `data/backups/manual/`（`pre-v1.72-*.db`、`pre-v1.73-*.db`、`pre-v1.74-*.db`、`v1.72-export/`、`v1.73-export/`）。
2. 无自动备份：忘记点「立即备份」就没有当日备份；建议每周手动点一次。
3. `.env` Key 只能手工编辑；模型 Key 正常走「模型配置中心」，普通用户必须自配。
4. 旧 JSON 备份无法在 UI 恢复；`.db` 恢复需停服覆盖。
5. 未做 HTTPS；会话 MemoryStore；默认密码不再提醒。
6. `server.js` 仍单文件（约 2.2k 行），暂不拆分。

## 8. 后续批次建议

- 只做减法与修复：清理 `data/backups/manual` 历史 CSV、继续收敛 `docs/versions`、给「立即备份」加最近备份时间提示（若确需）。
- 明确不做：恢复团队/角色/评测/审计/回收站、公共 Key 试用、JSON 备份导入、自动备份、会话持久化、HTTPS、品牌改名。

## 9. 新窗口接管步骤

1. `cd D:\prompt-studio`；`git status` 确认干净；`node --check server.js`。
2. `npm start`（或双击 `autostart/start-newrock-silent.vbs`）；`curl http://127.0.0.1:3100/api/health` 应返回 `1.74.0 / db_ok`。
3. 看启动日志：`已注册 API 路由: 37 条`、无 `[v1.74]` 重复迁移行（首次升级会有且仅有一次）。
4. 跑冒烟 + DOM 回归，基线见 §6。
5. 改代码前先读 `Readme.md` 的「开发红线」与本节。

## 10. 协作偏好

- 中文沟通；先给结论与数字，再展开；**减法优先**（能删就删，不新增接口/依赖）。
- 每批次产出 `UPDATE_vX.md` + `QA_REPORT_vX.md`，历史版本归档到 `docs/versions/`（只保留最近 3 版）。
- 生产发布前必须本地隔离库跑迁移两遍；发布后记录 health、日志与表结构实测。
