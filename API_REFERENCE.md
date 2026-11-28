# 核心 API 参考（v1.72.0）

> 完整路由以 `server.js` 启动日志为准（共 **51 条**）。V1.68.0 删 8 条、V1.69.0 删 6 条、V1.70.0 删 16 条、V1.72.0 删 4 条并新增 1 条（见文末「已删除接口」）；V1.71.0 只删数据表与列，**接口数量不变**。所有 `/api` 请求默认要求登录会话（白名单除外），并校验 `Host` / `Origin`。`/vendor/*`（marked / DOMPurify 本地库）为公开静态资源，不要求登录。

## 鉴权 / 探活 / 配置

- `POST /api/auth/login` `{username,password,remember?}`（v1.66：`remember:true` 会话 Cookie 30 天，缺省 2 小时；响应 `user` 不再含 `need_change_password`）
- `POST /api/auth/register`（局域网模式默认关闭，返回 `REGISTER_DISABLED`）
- `POST /api/auth/logout`
- `GET /api/auth/me` → 含 `trial_count`、`trial_limit`、`status`（v1.66 起无 `need_change_password`，该列已于 v1.71 删除）
- `POST /api/auth/change-password` `{old_password,new_password}`（仍保留兼容；登录不再强制改密）
- `GET /api/auth/config`（公开）→ `{register_enabled,lan_mode,version}`（v1.72 起不再下发 `kb_max_file_mb`）
- `GET /api/health`（公开）→ `{status,version,uptime_s,db_ok,mode,port}`

## 团队 / 用户 / 权限 / 备份（管理）

- `GET /api/teams`、`POST /api/teams/create`（超管）
- `GET /api/admin/users` → 含 `status/last_login_at/team_name`（v1.68 起无 `features/overrides`）
- `POST /api/admin/users/create` `{username,password,role,team_id}`
- `POST /api/admin/users/status` `{user_id,status:'active'|'disabled'}`
- `POST /api/admin/users/kick` `{user_id}`
- `POST /api/admin/users/delete` `{user_id}`（有业务数据返回 409 `USER_HAS_DATA`；`force:true` + `data_mode:'transfer'|'delete'`，v1.69 起 `delete` 为**物理删除不可恢复**）
- `POST /api/admin/users/reset-password` `{user_id}`
- `POST /api/admin/users/role` `{user_id,role,team_id}`
- `GET /api/admin/backups`、`POST /api/admin/backups/run`、`POST /api/admin/backups/prune`（超管）

## 客户 / 项目 / 置顶 / 移交

- `GET /api/companies`、`POST /api/companies/create|update`（v1.70：`POST /api/companies/delete` 已删除；公司仅在账号强制删除时级联物理删除）
- `GET /api/projects` → 每行含 `pinned`、`can_write`
- `POST /api/projects/create|update|delete`（v1.69：delete 物理级联删除知识库/提交记录/置顶，**不可恢复**）
- `POST /api/projects/clone` `{id,target_company_id?,name?,copy_mode?:'latest'|'all'|'none'}`
- `POST /api/projects/pin` `{project_id,pinned}`
- `POST /api/companies/pin` `{company_id,pinned}`（父级公司整体置顶）
- `GET /api/projects/transfer/candidates?project_id=`、`POST /api/projects/transfer` `{project_id,target_user_id}`

## 知识库 / 快照

- `POST /api/kb/import` `{project_id,file_name,text}`（v1.72：一文件一条纯文本，标题取文件名；单条正文 ≤64KB，超限 400 `KB_ITEM_TOO_LARGE`「请拆分后再上传」）
- `POST /api/kb/update` `{id,title,content}`（标题/正文非空，正文同样 ≤64KB；不再产生版本记录）
- `POST /api/kb/delete` `{id}`（物理删除，不可恢复；重复删除 404）
- `GET /api/kb/list?project_id=&page=&page_size=&q=` → `{id,title,content}`，`q` 只匹配 title/content
- `GET /api/kb/export?project_id=&format=txt|md` → 用「标题 + 正文」拼接，带 BOM
- `POST /api/prompt/assemble`
- `POST /api/snapshots/create|delete`（v1.69 物理删除，不可恢复）、`GET /api/snapshots/list|detail`
- `POST /api/snapshots/update-remark` `{id,remark}`（v1.65；空串=清空，≤200 字，需项目可写）
  → `{success,id,remark}`；越权 403；审计动作 `snapshot_remark_update`
- `GET /api/gate/export?snapshot_id=&format=txt|md`（v1.67 起不再校验 `eval_pass`，一律放行；导出头不含评测分）

## 模型 / 备份

> v1.70.0 移除评测 / 对话 / 模板接口；v1.71.0 删除了它们的数据表（`eval_runs` / `prompt_templates`）与 `snapshots.eval_*` 列。模型配置中心只保留 DeepSeek。

- `GET|POST /api/settings/api-key`（超管）
- `GET /api/models`、`POST /api/models/save|delete|test`（v1.70：`provider` 仅接受 `deepseek`，非 deepseek → 400「仅支持 DeepSeek 模型」；`base_url` / `display_name` 可省略，缺省官方端点与 `DeepSeek`；`/api/models/test` 的 `base_url` / `model_name` 均可省略，`provider` 参数忽略）
- `POST /api/ai/polish`
- `GET /api/backup/export?scope=business|full`、`POST /api/backup/import`

## 权限与错误码

- `401 UNAUTHORIZED`：未登录 / 会话失效（禁用、踢下线、版本变化）
- `403 ACCOUNT_DISABLED`：账号被禁用
- `403 TRIAL_EXHAUSTED`：免费试用额度用完（前端会引导配置个人 Key）
- `409 USER_HAS_DATA`：账号仍有业务数据，不能删除
- `400 KB_ITEM_TOO_LARGE`：知识库单条正文超过 64KB（v1.72 起取代旧的 413 `FILE_TOO_LARGE` 文件大小限制）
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

## v1.70 已删除接口（现均 404）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/audit-logs` | 审计日志（黑匣子）整体移除，`audit_logs` 表已 DROP |
| POST | `/api/admin/users/assign-team` | 已由 `/api/admin/users/role` 覆盖 |
| GET | `/api/context/get` | 语境接口移除（内部 `readProjectContext` / `applyContextReplace` 保留） |
| POST | `/api/context/save` | 同上 |
| POST | `/api/context/extract` | 同上 |
| GET | `/api/projects/export_zip` | 项目提交记录 Zip 导出（唯一依赖 archiver 的接口） |
| POST | `/api/companies/delete` | 公司删除接口（`deleteCompanyCascade` 仍在账号强制删除中复用） |
| POST | `/api/eval/run` | 评测运行（v1.67 起已无 UI） |
| POST 或 GET | `/api/eval/runs` | 评测历史落库 / 查询 |
| POST | `/api/eval/generate_questions` | AI 生成评测用例 |
| GET | `/api/eval/export` | 评测用例导出 |
| POST | `/api/chat/reply` | 多轮对话回复 |
| GET | `/api/templates` | 提示词模板库 |
| POST | `/api/templates/save` | 同上 |
| POST | `/api/templates/delete` | 同上 |
| POST | `/api/templates/extract` | 同上 |

> 数据层同步删除：`audit_logs` 表 + 3 个索引（迁移日志 `[v1.70] 已删除审计日志表 audit_logs`）。旧全量备份仍含 `audit_logs` 表时导入会**接受并跳过**。
>
> v1.71.0 已把当时的「兼容保留」全部删除：`eval_runs` / `prompt_templates` / `modules` / `module_versions` 四张表与 `snapshots.eval_pass|eval_score|eval_run_id|kb_versions_json|p0_validation_log|exported_at`、`users.need_change_password` 列；旧备份中的这些表/字段同样**接受并跳过**。

## v1.72 已删除接口（现均 404）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/kb/parse` | 调用大模型把文本提取成 Q/A 问答对 |
| POST | `/api/kb/parse-markdown` | 本地 Markdown 标题切块（`lib/markdownChunker.js` 已删） |
| POST | `/api/kb/extract-text` | .doc/.docx/.xls/.xlsx/.pdf → 纯文本（mammoth / xlsx / pdf-parse 已卸载） |
| POST | `/api/kb/save` | Q/A 问答对批量入库 |

> 数据层同步删除：`kb_item_versions` 表、`kb_items.question|answer|structure_mode` 列（迁移日志 `[v1.72] 知识库已简化为纯文本`），`/api/auth/config` 的 `kb_max_file_mb` 字段。旧备份含上述表/字段时导入**接受并跳过**（旧 Q/A 正文不会转写，需从 `data/backups/manual/v1.72-export/*.csv` 补录）。

