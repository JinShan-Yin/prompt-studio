# 核心 API 参考（v1.79.0）

> 完整路由以 `server.js` 启动日志为准（共 **31 条**，v1.79 无路由变化）。V1.68 删 8、V1.69 删 6、V1.70 删 16（其中 `companies/delete` 于 V1.76 恢复）、V1.72 删 4 增 1、V1.73 删 14、V1.74 无路由变化、V1.75 删 3、V1.76 删 4 增 1、V1.77/V1.78/V1.79 无路由变化（见文末「已删除接口」）。所有 `/api` 请求默认要求登录会话（白名单除外），并校验 `Host` / `Origin`；不再提供跨域 CORS 头，仅同源访问。

## 鉴权 / 探活 / 配置

- `POST /api/auth/login` `{username,password,remember?}`（`remember:true` 会话 Cookie 30 天，缺省 2 小时）
- `POST /api/auth/logout`
- `GET /api/auth/me` → `{id,username,role}`（v1.74 起无 `trial_count/trial_limit`；v1.73 起无 `team_id/status`）
- `GET /api/auth/config`（公开）→ `{lan_mode,version}`（v1.73 起无 `register_enabled`）
- `GET /api/health`（公开）→ `{status,version,uptime_s,db_ok,mode,port}`

## 账号 / 备份（管理，仅超管）

- `GET /api/admin/users` → `{id,username,role,created_at,last_login_at}`（v1.73 起无 `team_id/team_name/status`）
- `POST /api/admin/users/create` `{username,password}`（角色固定 `user`；重名 409）
- `POST /api/admin/users/reset-password` `{user_id}`（重置为 `123456` 并踢旧会话；不能重置其他超管）
- `POST /api/admin/backups/run` → `{file}`，在 `data/backups/auto/` 生成 `.db`（v1.73 起唯一备份接口，不自动清理）

## 客户 / 项目 / 置顶

- `GET /api/companies`、`POST /api/companies/create|update`（v1.73 起无 `category`）
- `POST /api/companies/delete` `{id}`（v1.76 恢复；物理级联其下项目 → 知识库/提交记录/置顶 + 公司置顶，**不可恢复**；返回 `{projects,kb,snapshots,project_ids}`）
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
- `POST /api/snapshots/create|delete`、`GET /api/snapshots/list|detail`
- `POST /api/snapshots/update-remark` `{id,remark}`（空串=清空，≤200 字）
- `GET /api/gate/export?snapshot_id=&format=txt|md`

## 权限与错误码

- `401 UNAUTHORIZED`：未登录 / 会话失效（会话版本变化，如被重置密码）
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

## v1.75 删除说明（删 3 条路由）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/ai/polish` | AI 润色整链移除（前端按钮、`polishLayer`、`chatCompletion`、LLM 限流）；`p-limit` 依赖一并删除 |
| POST | `/api/auth/change-password` | 无 UI 无调用方；改密只走超管重置 |
| POST | `/api/prompt/assemble` | 前端 `getCurrentLayers()` 已能本地组装，仅 Diff 用过一次 |

> 本次无数据库迁移、无表结构变更；`model_configs`、`data/.vault-key` 与模型测试接口原样保留（当前无业务消费方，v1.76 再评估）。

## v1.76 删除说明（删 4 条路由 / 恢复 1 条）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/models` | 模型配置中心整体下线 |
| POST | `/api/models/save` | 模型保存下线 |
| POST | `/api/models/delete` | 模型删除下线 |
| POST | `/api/models/test` | 唯一出站 LLM 请求下线（服务端出站 HTTP 现为 0） |

- **数据层**：启动迁移 `DROP TABLE model_configs`（日志 `[v1.76]`），迁移前复制 `data/backups/manual/pre-v1.76-<stamp>.db` 并导出 `pre-v1.76-<stamp>-export/model_configs_*.csv`（`api_key` 只写掩码）；幂等，二次启动不再出现 `[v1.76]`。
- **代码清理**：`getVaultKey`/`encryptSecret`/`decryptSecret`/`maskKeyForDisplay`、`DEFAULT_LLM_CONFIG`、SSRF 校验块（`validateModelBaseUrl`/`resolveModelApiKey`）、`redactSecrets`/`requestChatCompletion`/`testModelConnection`/`getActiveModelConfig`、`toPublicModel`、前端模型弹窗与 `window.*` 导出。
- **恢复接口**：`POST /api/companies/delete`（v1.70 误删后前端菜单一直在调用，长期报「接口不存在」）；权限沿用 `requireCompanyAccess`（越权 403 / 不存在 404），物理级联。
- **保留**：`data/.vault-key` 与 `.env` 不动；前者仅用于解密历史备份。

## v1.77 精简说明（无路由变化）

- **路由/接口**：31 条不变；`GET /api/snapshots/detail` 的 `layers` 字段保持原样（单层 `SYSTEM`，内容取自 `final_prompt_content`）。
- **数据层**：启动迁移 `[v1.77]` 删除 3 个冗余列 —— `snapshots.module_versions_json`（与 `final_prompt_content` 重复）、`snapshots.user_id` 与 `kb_items.user_id`（与项目所有者重复）。迁移前校验一致性（多层快照 / 归属不一致 / 孤儿记录），异常则跳过并告警；表数保持 **7 张**。
- **迁移链**：删除 v1.68–v1.71 四段空转迁移；原地升级最低支持 **v1.72**，更早备份只能整库覆盖恢复。
- **代码**：合并迁移备份/CSV 导出样板，删除 `requireProjectWritable`、`getSessionUser`、两个单行级联包装与 `assemblePrompt`；前端回滚逻辑收敛到既有编辑器助手。

## v1.78 前端整洁说明（无接口/数据变化）

- **路由**：31 条不变；`server.js` 1592 行不变，无新增/删除接口。
- **数据层**：**无迁移**；从 v1.77 库启动不会出现 `[v1.78]` 日志，表仍 7 张、列不变。
- **前端**：3 个共享类名去 `model` 化（`.model-close-btn`→`.modal-close-btn`、`.model-test-result`→`.form-hint`、`.model-form-row`→`.form-row`）；删除 171 条 CSS 死声明（41 条规则清空，`!important` 144→134）；`openCreateModal` 139 行拆为 7 个助手函数，行为不变。
- **契约**：`GET /api/health` 版本号变为 `1.78.0`；其余请求/响应结构不变。

## v1.79 精简说明（无接口/数据变化）

- **路由**：31 条不变；无新增/删除接口；`server.js` 1593 行（仅头部说明与版本号）。
- **数据层**：**无迁移**；从 v1.78 库启动不会出现 `[v1.79]` 日志，表仍 7 张、列不变。
- **前端**：Tab「提示词编辑」→「Prompt编辑」；「提交记录」与「知识库管理」Tab 互换；删除 68 行冗余 `window` 导出、死代码与只写状态，17 处 POST 收敛为 `postJson`，清 15 个零引用 CSS 变量；`index.html` 3540→3338 行。
- **契约**：`GET /api/health` 与 `GET /api/auth/config` 的版本号变为 `1.79.0`；其余请求/响应结构不变。

## 历史删除（摘要）

- **v1.68**：功能权限 / 只读授权 / 用量看板（8 接口 + `read_grants`/`project_grants`/`llm_usage` 表）。
- **v1.69**：回收站（6 接口 + 12 个软删列 + 4 索引 + 保留期配置）。
- **v1.70**：审计日志 / 评测 / 对话 / 模板 / 语境 16 接口 + `audit_logs` 表。
- **v1.71**：`modules`/`module_versions`/`eval_runs`/`prompt_templates` 四张死表 + 7 个遗留列。
- **v1.72**：知识库 Q/A 解析 4 接口（`parse`/`parse-markdown`/`extract-text`/`save`）+ `kb_item_versions` 表 + `question/answer/structure_mode` 列。
