# QA 报告 · v1.75.0（减法批次 8）

> 日期：2026-11-28 ｜ 基线：v1.74.0（`91cb974`）｜ 环境：Windows / Node 24.21 / SQLite 3.53.4

## 1. 结论

| 项 | 结果 |
|---|---|
| `node --check server.js` | 通过 |
| `.qa-test/check-html.mjs` | 2 段内联脚本，errors **0** |
| 后端冒烟 `scripts/smoke-v1.65.mjs` | **120 / 120** 通过（-2 条润色断言，+1 条三接口 404 断言） |
| 页面回归 `.qa-test/run-dom.ps1` | **125 / 125** 通过（-1 条润色断言，+1 条「无润色入口」断言） |
| 事件清单 `qa-button-inventory.mjs` | **59**（-1：`polishLayer`） |
| 文案守卫 `qa-wording.mjs` | 含「快照」29 行，白名单外 **0** |
| 依赖 | **5** 个（`npm ls --depth=0`，`p-limit` / `yocto-queue` 已移除） |
| `/api` 路由 | **34** 条 |
| 数据库 | 8 表，结构未变，无 v1.75 迁移日志 |
| 生产发布 | 2026-11-28 23:51，health `1.75.0 / db_ok / lan` |

规模：`server.js` 2240 → **2067 行**、`index.html` 4056 → **3994 行**、`login.html` 380 → **364 行**、`scripts/smoke-v1.65.mjs` 517 → **524 行**。

## 2. 功能回归（冒烟，120 条）

删除：

- `V1.70 mock LLM 调用链路（AI 润色）成功`（路由已删）。
- `V1.74 普通用户无私有 Key 润色返回 403 且提示配置 Key`（行为不存在）。

新增：

- `V1.75 三个零消费接口已删除（404）`：管理员会话依次请求 `/api/ai/polish`、`/api/auth/change-password`、`/api/prompt/assemble`，全部 404。

其余 118 条 v1.74 基线全部通过（双模式启动、Host/Origin、账号、备份、项目/知识库/提交记录、模型保存/测试、越权 403、各版下架接口 404 等）。

## 3. 页面回归（DOM，125 条）

新增/修改：

- `V1.75 编辑页无 AI 润色入口`：`#polish-system` 不存在且 `window.polishLayer` 非函数。
- `V1.75 事件处理函数清单为 59 个且全部已定义`（原 60，随 `polishLayer` 删除）。

其余 123 条 v1.74 基线全部通过；事件 59 个全部已定义；无未捕获 JS 异常、无非预期 alert。Diff 仍可用（改为前端本地组装当前文本）。

## 4. 迁移验证

本次 **无数据库迁移**：

- 启动日志无 `[v1.75]` 行；
- 表仍 8 张：`companies / company_pins / kb_items / model_configs / project_pins / projects / snapshots / users`；
- `users` 7 列、`projects` 4 列、`model_configs` 7 列、`companies` 3 列，与 v1.74 一致；
- 数据未变（生产：users 2 / companies 5 / projects 12 / kb_items 45 / snapshots 15 / model_configs 1 / pins 0）。

## 5. 生产发布（2026-11-28 23:51 已执行）

| 项 | 值 |
|---|---|
| 发布前提 | 手工复制 `data/backups/manual/manual-pre-v1.75-20261128_230426.db`（含 `-wal/-shm`） |
| 发布方式 | `autostart/start-newrock-silent.vbs` 启动 → 内置端口检测发现旧进程 PID 3916 → 自动终止 → 新实例监听 3100 |
| health | `{"version":"1.75.0","db_ok":true,"mode":"lan","port":3100}`（发布后 6s 首次探活成功） |
| 启动日志 | `NewRock AI Workbench v1.75.0`、`已注册 API 路由: 34 条`、无迁移行 |
| 表 / 列 | 8 表；`users` 7 列；无结构变化 |
| 会话 | 重启导致全部会话失效，需重新登录 |

> 备注：首次在受限沙箱内执行重启时，`netstat` 被沙箱拒绝，新实例无法定位旧 PID 并安全退出（旧实例未受影响，health 仍为 1.74.0）；随后以更高权限重试同一条命令成功。

## 6. 已知问题

1. 模型配置中心保留但无业务消费方（`/api/models*` 仅服务自身），已列入 v1.76 删除候选。
2. `.vault-key` 仍保留，删除模型中心前不可丢；当前库内 1 条加密模型 Key。
3. DOM 回归依赖临时安装的 jsdom（本次用 `--no-save --cache .npm-cache-tmp` 安装，跑完需 `npm prune`）。
4. `data/backups/auto` 不自动清理，长期会累积（每次约 1MB）。
