# QA 报告 · v1.73.0（减法批次 6）

> 日期：2026-11-28 ｜ 基线：v1.72.0（`edc3e6f`）｜ 环境：Windows / Node 24.21 / SQLite 3.53.4

## 1. 结论

| 项 | 结果 |
|---|---|
| `node --check server.js` | 通过 |
| `.qa-test/check-html.mjs` | 2 段内联脚本，errors **0** |
| 后端冒烟 `scripts/smoke-v1.65.mjs` | **119 / 119** 通过 |
| 页面回归 `.qa-test/run-dom.ps1` | **124 / 124** 通过 |
| 事件清单 `qa-button-inventory.mjs` | **60**（原 72） |
| 文案守卫 `qa-wording.mjs` | 「快照」32 行，白名单外 **0** |
| 隔离库迁移（3102） | 一次迁移 + 二次启动幂等，`quick-v173.mjs` **28/28** |
| 生产迁移 | 8 表 / `[v1.73]` 日志 / health `1.73.0` |

规模：路由 **51 → 37**、表 **10 → 8**、依赖 **7 → 6**、`server.js` 3293 → **2333 行**、`index.html` 4784 → **4110 行**、`login.html` 447 → **381 行**、冒烟脚本 624 → 515 行。

## 2. 功能回归（冒烟，119 条）

覆盖并全部通过：
- 双模式启动（本机/局域网）、Host/Origin 防护、健康检查版本 `1.73.0`。
- 登录 / 记住我 2h·30d / me 字段收敛 / 无 `need_change_password`。
- 账号：建 3 个普通账号、重名 409、列表无 `team_id/status`、重置密码后旧会话失效。
- 备份：`POST /api/admin/backups/run` 200 且 `.db` 落盘；备份目录仅 1 份（无自动备份）。
- 客户/项目/置顶隔离、越权 403、无权置顶 403。
- 提交记录：创建/列表/备注编辑/清空/200 字截断/非法 400/不存在 404、物理删除与 404。
- 知识库：分页、搜索、一文件一条、编辑、64KB 上限、4 条旧接口 404。
- 模型：保存忽略 `provider`、列表无 `provider/display_name`、连通性测试、mock LLM 润色链路。
- **v1.73 下架 15 条接口全部 404**：teams(2)、users status/kick/delete/role、transfer(2)、backups list/prune、backup export/import、settings/api-key(2)、auth/register。
- 权限：普通用户不能建号（403）、不能重置他人密码（403）、不能手动备份（403）。

## 3. 页面回归（DOM，124 条）

覆盖并全部通过：
- 登录页：无注册入口/面板、无 `register_enabled`、页脚版本、记住我回填、眼睛切换、品牌/卡片规格。
- 菜单：5 项且 id 为 `sys-menu-accounts` / `sys-menu-backup` / `shortcuts` / `models` / `logout`；旧 id 不存在。
- 账号弹窗：无 Tab/pane、表格 4 列、**关闭按钮位于右上角**、新建账号成功、行内只有「重置密码」、无团队/角色/状态入口、可关闭。
- 立即备份：点击菜单 → toast「备份已完成」。
- 模型中心：只剩 DeepSeek、payload 仅 `model_name/temperature/is_active`。
- 项目菜单：无「移交所有权」「共享只读」；置顶/克隆/重命名/删除可用。
- 编辑器：可写态背景透明；无 `public-readonly` 依赖。
- 事件清单：60 个内联处理函数全部已定义。
- 收尾：无未捕获 JS 异常、无意外 alert。

## 4. 迁移验证（隔离库 3102，生产库副本）

首次启动日志：

```
[v1.73] 迁移前数据库副本: …\backups\manual\pre-v1.73-202611281203.db
[v1.73] 已导出留档 CSV: teams_….csv（2 行）
[v1.73] 已导出留档 CSV: users_….csv（1 行）
[v1.73] 已导出留档 CSV: projects_….csv（10 行）
[v1.73] 已导出留档 CSV: model_configs_….csv（1 行）
[v1.73] 已导出留档 CSV: companies_….csv（4 行）
[v1.73] 已删除列/表: 表 teams, 表 app_settings, users.team_id, users.status,
        projects.target_agent_id, projects.context_json, projects.is_public, projects.public_scope,
        model_configs.provider, model_configs.display_name, model_configs.max_context_length,
        companies.category
[v1.73] 数据库升级完成（单层账号 + 无团队/语境/公共只读）
```

迁移后结构：`users` 8 列、`projects` 4 列、`model_configs` 7 列、`companies` 3 列，共 8 表。
二次启动：无任何 `[v1.73]` 迁移行、无「补充列」日志（隐藏回加问题已修）。

## 5. 生产发布（2026-11-28 20:38 已执行）

| 项 | 值 |
|---|---|
| 发布方式 | 停 3100（PID 30040）→ 手工复制 `data/backups/manual/manual-pre-v1.73-20261128_2036.db` → 启动 v1.73（迁移自动执行） |
| health | `{"version":"1.73.0","db_ok":true,"mode":"lan"}` |
| 日志 | `[v1.73] 迁移前数据库副本: data/backups/manual/pre-v1.73-202611281238.db`；5 份 CSV（teams 2 / users 1 / projects 10 / model_configs 1 / companies 4）；删 2 表 + 11 列；`已注册 API 路由: 37 条` |
| 表 / 行数 | 8 表；users 1 / companies 4 / projects 10 / kb_items 45 / snapshots 14 / model_configs 1 / project_pins 0 / company_pins 0 |
| 列 | `users` 8、`projects` 4、`model_configs` 7、`companies` 3 |
| 接口抽查 | 登录 200、projects 10、kb/list 45、users 1；`/api/teams`、`/api/admin/backups`、`/api/backup/export`、`/api/settings/api-key` 均 404 |
| 会话 | 重启导致全部会话失效，需重新登录 |

## 6. 已知问题

1. 无自动备份，需人工点「立即备份」。
2. 旧 JSON 备份无法在 UI 导入；`.db` 恢复需停服覆盖。
3. 账号不能禁用/删除（只能重置密码）。
4. 测试脚本 `.qa-test/dom-e2e.mjs` 依赖临时安装的 jsdom（npm 操作会 prune）。
5. `data/backups/auto` 不自动清理，长期会累积（每次约 1MB）。
