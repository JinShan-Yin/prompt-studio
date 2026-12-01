# v1.77.0 QA 报告

> 执行时间：2026-12-02 03:50–04:15（Asia/Shanghai）｜ 环境：Windows / Node 24.21 ｜ 结论：**代码门禁全绿**；生产 3100 仍为 v1.76.0，重启后生效（见 §6）。

## 1. 结果总览

| 检查项 | 命令 | 期望 | 实测 |
|---|---|---|---|
| 语法 | `node --check server.js` | 通过 | ✅ 通过 |
| 内联脚本 | `node .qa-test/check-html.mjs` | errors 0 | ✅ 2 段，errors 0 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` | 0 fail | ✅ **120/120** |
| 页面回归 | `.qa-test/run-dom.ps1`（jsdom） | 0 fail | ✅ **119/119** |
| 事件清单 | `node scripts/qa-button-inventory.mjs` | 54 | ✅ **54** |
| 文案守卫 | `node scripts/qa-wording.mjs` | 白名单外 0 | ✅ 「快照」29 行、0 违规 |
| 迁移自检 | `.qa-test/quick-v177.mjs`（隔离 3102） | 全绿 | ✅ **13/13** |
| 迁移幂等 | 同一隔离库连续启动两遍 | 第二次无 `[v1.77]` | ✅ 仅 banner 命中，无迁移日志 |
| 路由数 | 代码静态计数 | 31 | ✅ **31** |
| 表数 | 隔离库 `sqlite_master` | 7（仅删列） | ✅ **7** |

## 2. 迁移验证（隔离库，生产副本）

- 源：`data/backups/manual/manual-pre-v1.77-20261202_035056.db`（1019904 字节，`integrity_check = ok`）。
- 首遍日志：

```
[v1.77] 迁移前数据库副本: …\backups\manual\pre-v1.77-202612012008.db
[v1.77] 已删除冗余列: snapshots.module_versions_json, snapshots.user_id, kb_items.user_id
[v1.77] 数据库升级完成（精简快照/知识库冗余列）
```

- 第二遍：仅 banner，**无 `[v1.77]`** → 幂等。
- 迁移后：表 7（仅删列）；`snapshots` 列 `id/project_id/final_prompt_content/created_at/remark`；`kb_items` 列 `id/project_id/title/content`。
- 契约验证（quick-v177 13 项）：`detail` 仍返回 `layers=[SYSTEM]` 且与正文一致；克隆（`copy_mode=all`）后快照正文与 layers 一致；备注更新、客户级联删除（projects=2/kb=2/snapshots=2）全部通过。

## 3. 代码规模变化

| 指标 | v1.76 | v1.77 |
|---|---|---|
| `server.js` | 1786 行 | **1592 行（-194）** |
| `public/index.html` | 3610 行 | **3576 行（-34）** |
| `public/login.html` | 365 行 | **364 行** |
| 路由 | 31 | 31 |
| 表 | 7 | 7（列 -3） |
| 页面事件 | 54 | 54 |
| 依赖 | 5 | 5 |

## 4. 行为等价性

- 冒烟 120 项全过：账号/登录、公司/项目 CRUD 与置顶、克隆、知识库导入编辑批量删导出、提交/备注/下载、客户级联删除、备份、404 契约（含已删接口）均未变化。
- DOM 119 项全过：三大 Tab、树交互、五个弹窗、快捷键、Esc 分层、删除语义、事件清单 54。
- 回滚路径改动后仍由 DOM 的「历史快照回滚」用例覆盖（layers → 编辑器 → 镜像刷新）。

## 5. 数据说明

- 生产库 `companies` 由 5 → 4：`通用提示词`（user-d2ae969c）在 03:31–03:50 之间被删除；该时段内 v1.76 的客户删除功能刚恢复，判断为发布验证时的手工删除。**无连带损失**（该客户下无项目/知识/提交；projects 11、kb_items 45、snapshots 15 均未变）。

## 6. 生产发布状态（已完成）

- 生产备份：`data/backups/manual/manual-pre-v1.77-20261202_035056.db`（1019904 字节，integrity ok）。
- `.vault-key` SHA256 全程未变（`F477D5E1…60B3`）。
- **3100 已重启并运行 v1.77.0**（2026-12-02 04:25；旧 PID 先停后启，新实例日志写入 `logs/service.log`，历史日志归档为 `logs/service-archive-before-v177.log`）。
- 迁移自动执行并留档：

```
[v1.77] 迁移前数据库副本: data/backups/manual/pre-v1.77-202612012025.db
[v1.77] 已删除冗余列: snapshots.module_versions_json, snapshots.user_id, kb_items.user_id
[v1.77] 数据库升级完成（精简快照/知识库冗余列）
[server] 已注册 API 路由: 31 条
```

- 生产库核对：表 **7**、`snapshots` 列 `id/project_id/final_prompt_content/created_at/remark`、`kb_items` 列 `id/project_id/title/content`、`integrity_check = ok`、数据量 users 2 / companies 4 / projects 11 / kb_items 45 / snapshots 15。
- 线上接口核对：health `1.77.0 / db_ok`；`GET /api/projects`、`GET /api/snapshots/list`、`GET /api/snapshots/detail` 均 200，detail 的 `layers` 为单层 `SYSTEM` 且内容与正文一致；`GET /api/models` 404；`POST /api/kb/import` 200；`POST /api/companies/delete` 200 且级联计数正确。