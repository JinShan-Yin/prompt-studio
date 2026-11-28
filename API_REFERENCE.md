# 核心 API 参考（v1.69.0）

> 完整路由以 `server.js` 启动日志为准（共 **70 条**）。V1.68.0 已删除功能权限 / 项目只读授权 / 用量看板共 8 条接口，V1.69.0 已删除回收站 6 条接口（见文末「已删除接口」）。所有 `/api` 请求默认要求登录会话（白名单除外），并校验 `Host` / `Origin`。`/vendor/*`（marked / DOMPurify 本地库）为公开静态资源，不要求登录。

## 鉴权 / 探活 / 配置

- `POST /api/auth/login` `{username,password,remember?}`（v1.66：`remember:true` 会话 Cookie 30 天，缺省 2 小时；响应 `user` 不再含 `need_change_password`）
- `POST /api/auth/register`（局域网模式默认关闭，返回 `REGISTER_DISABLED`）
- `POST /api/auth/logout`
- `GET /api/auth/me` → 含 `trial_count`、`trial_limit`、`status`（v1.66 起无 `need_change_password`；v1.68 起无 `features`）
- `POST /api/auth/change-password` `{old_password,new_password}`（仍保留兼容；登录不再强制改密）
- `GET /api/auth/config`（公开）→ `{register_enabled,lan_mode,version,kb_max_file_mb}`
- `GET /api/health`（公开）→ `{status,version,uptime_s,db_ok,mode,port}`

## 团队 / 用户 / 权限 / 备份 / 审计（管理）

- `GET /api/teams`、`POST /api/teams/create`（超管）
- `GET /api/admin/users` → 含 `status/last_login_at/team_name`（v1.68 起无 `features/overrides`）
- `POST /api/admin/users/create` `{username,password,role,team_id}`
- `POST /api/admin/users/status` `{user_id,status:'active'|'disabled'}`
- `POST /api/admin/users/kick` `{user_id}`
- `POST /api/admin/users/delete` `{user_id}`（有业务数据返回 409 `USER_HAS_DATA`；`force:true` + `data_mode:'transfer'|'delete'`，v1.69 起 `delete` 为**物理删除不可恢复**）
- `POST /api/admin/users/reset-password` `{user_id}`
- `POST /api/admin/users/assign-team` `{user_id,team_id,role}`
- `POST /api/admin/users/role` `{user_id,role,team_id}`
- `GET /api/admin/backups`、`POST /api/admin/backups/run`、`POST /api/admin/backups/prune`（超管）
- `GET /api/admin/audit-logs?page=&page_size=&level=&action=&user_id=&q=&from=&to=`（超管；v1.65）
  → `{data,total,page,page_size,has_more,summary:{info,warn,danger}}`；`limit` 仍可用（= `page_size`，上限 200）
  → `from`/`to` 为 ISO 时间（前端把本地日期边界转 ISO）；解析失败或 `from>to` → 400 `INVALID_RANGE`
  → `q` 命中动作 / 详情 / 对象 / 用户名；不记录"查看审计"本身

## 客户 / 项目 / 置顶 / 移交

- `GET /api/companies`、`POST /api/companies/create|update|delete`（v1.69：delete 物理级联删除旗下项目/知识库/提交记录/置顶，**不可恢复**）
- `GET /api/projects` → 每行含 `pinned`、`can_write`
- `POST /api/projects/create|update|delete`（v1.69：delete 物理级联删除知识库/提交记录/置顶，**不可恢复**）
- `POST /api/projects/clone` `{id,target_company_id?,name?,copy_mode?:'latest'|'all'|'none'}`
- `POST /api/projects/pin` `{project_id,pinned}`
- `POST /api/companies/pin` `{company_id,pinned}`（父级公司整体置顶）
- `GET /api/projects/transfer/candidates?project_id=`、`POST /api/projects/transfer` `{project_id,target_user_id}`
- `GET /api/projects/export_zip`

## 语境 / 知识库 / 快照

- `GET /api/context/get`、`POST /api/context/save|extract`（遗留兼容）
- `POST /api/kb/parse`、`/parse-markdown`、`/extract-text`、`/save`、`/delete`（v1.69 物理删除，连带版本记录）、`/update`
- `GET /api/kb/list?project_id=&page=&page_size=&q=`、`/export?format=txt|md`
- `POST /api/prompt/assemble`
- `POST /api/snapshots/create|delete`（v1.69 物理删除，不可恢复）、`GET /api/snapshots/list|detail`
- `POST /api/snapshots/update-remark` `{id,remark}`（v1.65；空串=清空，≤200 字，需项目可写）
  → `{success,id,remark}`；越权 403；审计动作 `snapshot_remark_update`
- `GET /api/gate/export?snapshot_id=&format=txt|md`（v1.67 起不再校验 `eval_pass`，一律放行；导出头不含评测分）

## 评测 / 对话（v1.67 兼容保留，无 UI）/ 模型 / 模板 / 备份

> v1.67.0 移除评测板块：以下评测/对话接口仅向后兼容，前端已无调用方，不参与提交/导出判断。

- `POST /api/eval/run`、`/generate_questions`、`POST|GET /api/eval/runs`、`GET /api/eval/export`
- `POST /api/chat/reply`
- `GET|POST /api/settings/api-key`（超管）
- `GET /api/models`、`POST /api/models/save|delete|test`
- `GET /api/templates`、`POST /api/templates/save|delete|extract`
- `POST /api/ai/polish`
- `GET /api/backup/export?scope=business|full`、`POST /api/backup/import`

## 权限与错误码

- `401 UNAUTHORIZED`：未登录 / 会话失效（禁用、踢下线、版本变化）
- `403 ACCOUNT_DISABLED`：账号被禁用
- `403 TRIAL_EXHAUSTED`：免费试用额度用完（前端会引导配置个人 Key）
- `409 USER_HAS_DATA`：账号仍有业务数据，不能删除
- `413 FILE_TOO_LARGE`：知识库单文件超过 `KB_MAX_FILE_MB`
- `400 INVALID_RANGE`：审计导出的 `from`/`to` 非法或时间倒置（v1.65）
- `429 LOGIN_LOCKED`：登录失败次数过多
- v1.69 起删除类接口（公司/项目/知识条目/提交记录）为**物理删除**，无回收站、不可恢复；重复删除返回 404

## v1.68 已删除接口（现均 404）

- `GET /api/admin/features`、`POST /api/admin/features/matrix`、`POST /api/admin/users/features`（功能权限）
- `GET /api/projects/grants`、`POST /api/projects/grants/save`（项目只读授权）
- `GET /api/admin/usage/summary`、`GET /api/admin/usage/export`、`GET|POST /api/admin/usage/settings`（用量看板）

> 数据层同步删除：`read_grants` / `project_grants` / `llm_usage` 表，`users.feature_overrides`、`model_configs.price_input_per_m|price_output_per_m` 列，`app_settings.feature_matrix` / `usage_alert_*`。旧备份导入时这些表/字段会**被接受并跳过**。

## v1.69 已删除接口（现均 404）

- `GET /api/recycle/list`
- `POST /api/recycle/restore`
- `POST /api/recycle/purge`
- `POST /api/recycle/purge-batch`
- `GET|POST /api/admin/recycle/settings`
- `POST /api/admin/recycle/prune`

> 数据层同步删除：`companies/projects/kb_items/snapshots` 的 `deleted_at/deleted_by/deleted_batch` 共 12 列、4 个 `*_deleted` 索引、`app_settings.recycle_retention_days`，以及启动/每日过期清理定时器。旧备份行仍含上述字段时导入会**接受并跳过**。
