# 核心 API 参考（v1.74.0）

> 完整路由以 `server.js` 启动日志为准（共 **37 条**）。V1.68 删 8、V1.69 删 6、V1.70 删 16、V1.72 删 4 增 1、V1.73 删 14、V1.74 无路由变化（见文末「已删除接口」）。所有 `/api` 请求默认要求登录会话（白名单除外），并校验 `Host` / `Origin`；不再提供跨域 CORS 头，仅同源访问。

## 鉴权 / 探活 / 配置

- `POST /api/auth/login` `{username,password,remember?}`（`remember:true` 会话 Cookie 30 天，缺省 2 小时）
- `POST /api/auth/logout`
- `GET /api/auth/me` → `{id,username,role}`（v1.74 起无 `trial_count/trial_limit`；v1.73 起无 `team_id/status`）
- `POST /api/auth/change-password` `{old_password,new_password}`（无 UI，保留 API）
- `GET /api/auth/config`（公开）→ `{lan_mode,version}`（v1.73 起无 `register_enabled`）
- `GET /api/health`（公开）→ `{status,version,uptime_s,db_ok,mode,port}`

## 账号 / 备份（管理，仅超管）

- `GET /api/admin/users` → `{id,username,role,created_at,last_login_at}`（v1.73 起无 `team_id/team_name/status`）
- `POST /api/admin/users/create` `{username,password}`（角色固定 `user`；重名 409）
- `POST /api/admin/users/reset-password` `{user_id}`（重置为 `123456` 并踢旧会话；不能重置其他超管）
- `POST /api/admin/backups/run` → `{file}`，在 `data/backups/auto/` 生成 `.db`（v1.73 起唯一备份接口，不自动清理）

## 客户 / 项目 / 置顶

- `GET /api/companies`、`POST /api/companies/create|update`（v1.73 起无 `category`）
- `GET /api/projects` → 每行含 `pinned`（v1.73 起无 `can_write/is_public/public_scope/target_agent_id/context_json`）
- `POST /api/projects/create|update|delete`（delete 物理级联删除知识库/提交记录/置顶，**不可恢复**）
- `POST /api/projects/clone` `{id,target_company_id?,name?,copy_mode?:'latest'|'all'|'none'}`
- `POST /api/projects/pin` `{project_id,pinned}`
- `POST /api/companies/pin` `{company_id,pinned}`

## 知识库 / 提交记录

- `POST /api/kb/import` `{project_id,file_name,text}`（一文件一条纯文本，标题取文件名；单条 ≤64KB，超限 400 `KB_ITEM_TOO_LARGE`）
- `POST /api/kb/update` `{id,title,content}`
- `POST /api/kb/delete` `{id}`（物理删除；重复删除 404）
- `GET /api/kb/list?project_id=&page=&page_size=&q=` → `{id,title,content}`
- `GET /api/kb/export?project_id=&format=txt|md` → 「标题 + 正文」拼接，带 BOM
- `POST /api/prompt/assemble` `{project_id?,layers}` → `{final_prompt}`（v1.73 起无 `context_applied`）
- `POST /api/snapshots/create|delete`、`GET /api/snapshots/list|detail`
- `POST /api/snapshots/update-remark` `{id,remark}`（空串=清空，≤200 字）
- `GET /api/gate/export?snapshot_id=&format=txt|md`

## 模型 / 润色

- `GET /api/models` → 每行 `{id,base_url,model_name,is_active,temperature,has_key,masked_key}`（v1.73 起无 `provider/display_name`）
- `POST /api/models/save|delete|test`（`provider` 参数忽略；`base_url` / `model_name` 可省略，缺省官方端点与 `deepseek-chat`；Key 留空=保持原值，仅超管官方端点可用 `.env` 兜底）
- `POST /api/ai/polish` `{layer:'SYSTEM',content}`（普通用户无私有 Key 返回 403，提示先在「模型配置中心」配置）

## 权限与错误码

- `401 UNAUTHORIZED`：未登录 / 会话失效（会话版本变化，如被重置密码）
- `403`（无 code）：普通用户未配置私有 Key 时调用 `/api/ai/polish`，提示「请先在「模型配置中心」配置自己的 API Key」
- `400 KB_ITEM_TOO_LARGE`：知识库单条正文超过 64KB
- `429 LOGIN_LOCKED`：登录失败次数过多
- 删除类接口（项目/知识条目/提交记录）为**物理删除**，无回收站、不可恢复；重复删除 404

## v1.73 已删除接口（现均 404）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET/POST | `/api/teams`、`/api/teams/create` | 团队概念整体移除（`teams` 表已 DROP） |
| POST | `/api/admin/users/status` | 账号禁用/启用（`users.status` 列已删） |
| POST | `/api/admin/users/kick` | 强制下线 |
| POST | `/api/admin/users/delete` | 删号 + 数据移交/级联 |
| POST | `/api/admin/users/role` | 角色/团队调整（角色只剩超管/普通用户） |
| POST | `/api/auth/register` | 自助注册（账号统一由管理员创建） |
| GET/POST | `/api/projects/transfer/candidates`、`/api/projects/transfer` | 项目所有权移交 |
| GET | `/api/admin/backups` | 备份列表 + 策略 + 运行时 |
| POST | `/api/admin/backups/prune` | 手动清理旧备份（v1.73 起不自动删备份） |
| GET/POST | `/api/backup/export`、`/api/backup/import` | JSON 业务/全量备份导出导入 |
| GET/POST | `/api/settings/api-key` | `.env` Key 查看/修改（改由手工编辑 `.env`） |

> 数据层同步删除（迁移日志 `[v1.73] 已删除列/表`）：`teams`、`app_settings` 两表；`users.team_id|status`、`projects.target_agent_id|context_json|is_public|public_scope`、`model_configs.provider|display_name|max_context_length`、`companies.category` 共 11 列。迁移前会生成 `data/backups/manual/pre-v1.73-*.db` 与 `v1.73-export/*.csv` 留档。

## v1.74 删除说明（无接口/路由变化）

- **公共 Key 免费试用彻底删除**：`chatCompletion` 只保留「本人私有 Key / 超管 `.env` 兜底」两条路；普通用户无私有 Key 直接 403，不再借用超管模型或系统 Key。
- **数据层**：启动迁移删除 `users.trial_count`（日志 `[v1.74]`），迁移前复制 `data/backups/manual/pre-v1.74-<stamp>.db`；幂等，二次启动不再出现 `[v1.74]`。
- **响应/错误码**：`GET /api/auth/me` 只返回 `id/username/role`；`403 TRIAL_EXHAUSTED` 与前端试用状态条一并下线。
- 代码清理：`TRIAL_LIMIT`、`getActiveAdminModel`、`consumeTrialOrThrow`、`rollbackTrial`、公共 Key 路由、试用计数回滚、`refreshAdminUserId`/`ADMIN_USER_ID`、`deleteCompanyCascade`、`assertProjectWritableByRow`、`canReadCompany`、`decorateProjectsForUser`、`LAYER_ORDER` 多层组装等死代码。

## 历史删除（摘要）

- **v1.68**：功能权限 / 只读授权 / 用量看板（8 接口 + `read_grants`/`project_grants`/`llm_usage` 表）。
- **v1.69**：回收站（6 接口 + 12 个软删列 + 4 索引 + 保留期配置）。
- **v1.70**：审计日志 / 评测 / 对话 / 模板 / 语境 16 接口 + `audit_logs` 表。
- **v1.71**：`modules`/`module_versions`/`eval_runs`/`prompt_templates` 四张死表 + 7 个遗留列。
- **v1.72**：知识库 Q/A 解析 4 接口（`parse`/`parse-markdown`/`extract-text`/`save`）+ `kb_item_versions` 表 + `question/answer/structure_mode` 列。
