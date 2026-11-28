# QA 报告 · v1.74.0（减法批次 7）

> 日期：2026-11-28 ｜ 基线：v1.73.0（`89cabee`）｜ 环境：Windows / Node 24.21 / SQLite 3.53.4

## 1. 结论

| 项 | 结果 |
|---|---|
| `node --check server.js` | 通过 |
| `.qa-test/check-html.mjs` | 2 段内联脚本，errors **0** |
| 后端冒烟 `scripts/smoke-v1.65.mjs` | **121 / 121** 通过（v1.73 的 119 + 2 条 v1.74 断言） |
| 页面回归 `.qa-test/run-dom.ps1` | **125 / 125** 通过（v1.73 的 124 + 1 条试用状态条断言） |
| 事件清单 `qa-button-inventory.mjs` | **60**（与 v1.73 持平） |
| 文案守卫 `qa-wording.mjs` | 「快照」31 行，白名单外 **0** |
| 隔离库迁移（3102） | 一次迁移 + 二次启动零 `[v1.74]`；`quick-v174.mjs` **29/29** |
| 生产迁移 | 8 表 / `users` 7 列 / 无 `trial_count` / health `1.74.0` |

规模：`server.js` 2332 → **2240 行**、`index.html` 4110 → **4056 行**、`login.html` 381 → **380 行**、冒烟脚本 515 → **517 行**；路由仍 **37 条**、依赖仍 **6 个**、表仍 **8 张**。

## 2. 功能回归（冒烟，121 条）

新增/修改：

- `V1.74 me 不再返回 trial_count/trial_limit`：`GET /api/auth/me` 的 `user` 无 `trial_*`。
- `V1.74 普通用户无私有 Key 润色返回 403 且提示配置 Key`：普通账号 `u1` 调 `POST /api/ai/polish` → 403，message 含「模型配置中心」。
- `V1.70 mock LLM 调用链路（AI 润色）成功`：超管 + mock 模型仍 200。
- `V1.73 自助注册接口已删除（404）`：改为携带管理员会话请求（注册已移出白名单，未登录会先 401）。

其余 117 条 v1.73 基线全部通过（双模式启动、Host/Origin、账号、备份、项目/知识库/提交记录、模型、越权 403、15 条下架接口 404 等）。

## 3. 页面回归（DOM，125 条）

新增：

- `V1.74 模型弹窗无试用状态条且无 refreshModelTrialBar`：`#model-trial-bar` 不存在，`window.refreshModelTrialBar` 非函数。

其余 124 条 v1.73 基线全部通过；事件清单仍 60 个且全部已定义；无未捕获 JS 异常、无非预期 alert。

## 4. 迁移验证（隔离 3102，生产库副本）

首次启动日志：

```
[v1.74] 迁移前数据库副本: …\.qa-test\data-v174\backups\manual\pre-v1.74-202611281402.db
[v1.74] 已删除列: users.trial_count
[v1.74] 数据库升级完成（移除公共 Key 免费试用）
```

迁移后：

- `users` 列：`id, username, password_hash, role, created_at, session_version, last_login_at` = **7 列**，无 `trial_count`。
- 8 表保持：`companies / company_pins / kb_items / model_configs / project_pins / projects / snapshots / users`。
- `quick-v174.mjs`：**29/29**（health 1.74.0、me 三字段、无 `trial_*`、账号/备份/项目/模型/知识库、15 条下架接口 404）。
- 二次启动：`[v1.74]` 日志 **0 行**，health 正常；迁移幂等。

## 5. 生产发布（2026-11-28 22:06 已执行）

| 项 | 值 |
|---|---|
| 发布方式 | 停 3100（PID 30872）→ 手工复制 `data/backups/manual/manual-pre-v1.74-20261128_220557.db`（含 `-wal/-shm`）→ `node server.js` 后台启动（PID 3916） |
| health | `{"version":"1.74.0","db_ok":true,"mode":"lan"}` |
| 迁移日志 | `[v1.74] 迁移前数据库副本: D:\prompt-studio\data\backups\manual\pre-v1.74-202611281406.db`；`[v1.74] 已删除列: users.trial_count`；`已注册 API 路由: 37 条` |
| 表 / 列 | 8 表；`users` **7 列**（无 `trial_count`）、`projects` 4、`model_configs` 7、`companies` 3 |
| 行数 | users 2 / companies 4 / projects 11 / kb_items 45 / snapshots 15 / model_configs 1 / project_pins 0 / company_pins 0 |
| 接口抽查 | 登录 200；`/api/auth/me` 只返回 `id/username/role`；projects 11；kb/list 200 |
| 会话 | 重启导致全部会话失效，需重新登录 |

## 6. 已知问题

1. 普通用户不配置私有 Key 将无法使用 AI 润色（v1.74 产品决定，不再有公共 Key 兜底）。
2. `.env` Key 仍只能手工编辑；超管兜底仅对官方 `api.deepseek.com` 生效。
3. 无自动备份；`pre-v1.74-*.db` 只在首次迁移时生成一次。
4. DOM 回归依赖临时安装的 jsdom（npm 操作会 prune）。
5. `data/backups/auto` 不自动清理，长期会累积（每次约 1MB）。
