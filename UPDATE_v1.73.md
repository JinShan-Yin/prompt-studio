# v1.73.0 升级说明（减法批次 6）

> 发布日期：2026-11-28 ｜ 上一版本：v1.72.0 ｜ 迁移不可逆，升级前请先复制 `data/newrock.db`。

## 1. 一句话

账号管理只留「新建账号 / 重置密码」，备份只留「立即备份」，下架语境变量、公共参考只读与 `.env` Key 设置入口；删 `teams` / `app_settings` 两张表、11 个列、`cors` 依赖和未使用的 vendor 库。

## 2. 产品变化（可见）

| 位置 | 变化 |
|---|---|
| 系统管理菜单 | 5 项：**账号管理 / 立即备份 / 快捷键面板 / 模型配置中心 / 退出登录**（前两项仅超管可见） |
| 账号弹窗 | 单面板（无 Tab），标题「⚙️ 账号管理」，关闭按钮移到右上角；表格 4 列：账号 / 角色 / 最后登录 / 操作（仅「重置密码」）；只保留「新建账号 + 刷新」 |
| 备份 | 菜单「立即备份」一键生成 `.db` 到 `data/backups/auto/`；**无备份列表、无策略、无清理、无导出/导入、无每日自动备份** |
| 移除 | 团队、团队管理员、禁用/启用、强制下线、删除账号、项目移交、自助注册、公共参考项目、`.env` Key 弹窗 |

## 3. 接口变化

- 路由 **51 → 37**（删 14 条，新增 0）。
- 删除：`/api/teams`、`/api/teams/create`、`/api/admin/users/{status,kick,delete,role}`、`/api/auth/register`、`/api/projects/transfer{,/candidates}`、`/api/admin/backups`(GET)、`/api/admin/backups/prune`、`/api/backup/export`、`/api/backup/import`、`/api/settings/api-key`。
- 保留并收敛：`GET /api/admin/users`（去 `team_id/team_name/status`）、`POST /api/admin/users/create`（只收 `username/password`，角色固定 `user`）、`POST /api/admin/users/reset-password`、`POST /api/admin/backups/run`。
- `POST /api/models/save` 忽略 `provider`；`GET /api/models` 不再返回 `provider/display_name`。
- `POST /api/prompt/assemble` 不再接收 `context_data`，响应无 `context_applied`。

## 4. 数据层变化

| 对象 | 处理 |
|---|---|
| 表 `teams` | DROP（迁移前导出 CSV） |
| 表 `app_settings` | DROP（本来 0 行，仅被旧迁移 DELETE 触碰） |
| `users.team_id`、`users.status` | DROP |
| `projects.target_agent_id`、`context_json`、`is_public`、`public_scope` | DROP |
| `model_configs.provider`、`display_name`、`max_context_length` | DROP |
| `companies.category` | DROP |

结果：**10 → 8 张表**；`users` 8 列、`projects` 4 列、`model_configs` 7 列、`companies` 3 列。

同时修掉一个隐藏问题：v1.72 删掉的 `kb_items.structure_mode` 等列，原本会被 v5 迁移的「缺列就补」每启动一次补回来再删；本次把这些补列语句一并移除，**二次启动不再出现任何「补充列」日志**。

## 5. 迁移与留档

启动时自动执行（`[v1.73]` 前缀日志）：

1. `wal_checkpoint(TRUNCATE)` → 复制 `data/backups/manual/pre-v1.73-<stamp>.db`（含 `-wal`）。
2. 导出 `data/backups/manual/v1.73-export/`：`teams` / `users` / `projects` / `model_configs` / `companies` 五份 CSV。
3. 事务内：`UPDATE users SET role='user' WHERE role NOT IN ('superadmin','user')` → DROP 两表 → 逐个 DROP 11 列。
4. 失败只 `console.error('[v1.73] 数据库升级失败…')`，服务继续运行，数据不变。

生产实测：`teams 2 行`、`users 1 行`、`projects 10 行`、`model_configs 1 行`、`companies 4 行` 均已留档。

## 6. 升级步骤

```powershell
# 1. 停服
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
# 2. 手工备份（双保险）
Copy-Item data\newrock.db data\newrock.db.pre-v1.73
# 3. 启动（用户双击）
autostart\start-newrock-silent.vbs
# 4. 验证
curl http://127.0.0.1:3100/api/health      # 期望 1.73.0 / db_ok
```

## 7. 回滚

停服 → 用 `data/backups/manual/pre-v1.73-*.db` 覆盖 `data/newrock.db`（删 `-wal` / `-shm`）→ `git checkout <v1.72 提交>` → 重启。DROP 不可逆，只能靠备份回退；JSON 导入接口已删，历史 JSON 需临时检出 v1.72 代码导入。

## 8. 行为变化提示

- **不再自动备份**：请养成每周点一次「立即备份」的习惯；文件在 `data/backups/auto/`，不会自动清理。
- **不能禁用/删除账号**：若确认某账号不再使用，只能改库或恢复旧版本操作。
- **不能共享只读项目**：多账号之间数据完全隔离，超管可见全部。
- **prompt 里的 `{{industry}}` 等不再替换**为「通用」（现网 0 处使用）；其他 `{{变量}}` 原样保留。

## 9. 验证结果

见 `QA_REPORT_v1.73.md`：冒烟 119/119、DOM 124/124、事件 60、文案守卫 0；生产迁移 8 表 / `[v1.73]` 日志 / health `1.73.0`。
