# 升级说明 v1.67.1 → v1.68.0

> 生成：2026-11-28｜适用：`D:\prompt-studio`｜轻量化批次 1：全栈删除「功能权限 / 项目只读授权 / 用量看板」｜**含破坏性数据迁移（删表删列），升级前必须先备份**

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.67.1` → **`1.68.0`**（`server.js` `APP_VERSION`、`package.json`） |
| 定位 | 轻量化批次 1：彻底删除功能权限、项目只读授权、用量看板（UI + 接口 + 数据表/列） |
| 路由 | `84` → **`76` 条**（删除 8 条） |
| 数据库 | **破坏性迁移**：删 3 表 + 删 3 列 + 清 2 类 app_settings；启动时事务内幂等执行 |
| 依赖 | 无新增 / 无升级 |
| 前端 | `public/index.html` 6404 → **5708 行**；系统管理 6 Tab → **3 Tab**（回收站归批次 2 再删） |

## 二、删除清单

### 2.1 接口（8 条，现均 404）

| 方法 | 路径 |
|---|---|
| GET | `/api/admin/features` |
| POST | `/api/admin/features/matrix` |
| POST | `/api/admin/users/features` |
| GET | `/api/projects/grants` |
| POST | `/api/projects/grants/save` |
| GET | `/api/admin/usage/summary` |
| GET | `/api/admin/usage/export` |
| GET/POST | `/api/admin/usage/settings` |

### 2.2 服务端逻辑

- 删除功能权限体系：`FEATURE_DEFS/KEYS/DEFAULT_FEATURE_MATRIX/FEATURE_ROUTE_RULES`、`featureGate` 中间件、角色默认矩阵缓存、个人功能覆盖解析；`/api/auth/login|me` 与 admin 用户列表不再返回 `features`/`overrides`。
- 删除只读授权体系：`hasReadGrant` / `isReadOnlyGrantee`、`canReadProject` 的授权分支、授权保存/对象解析、用户删除·移交·项目/公司删除时对授权表的清理、项目移交时的授权清理。
- 删除用量体系：`recordLlmUsage`、`llm_usage` 写入、用量汇总/聚合/明细导出、告警阈值读写、模型单价与成本估算。
- 备份兼容（必须）：`FULL_BACKUP_TABLES` 移除 3 张已删表；导入时**旧备份含已删表 → 接受并跳过**（`console.warn`，不再报「未知数据表」）；**旧备份行含已删字段 → 忽略并跳过**（不再报「未知字段」）；旧备份带回的 `feature_matrix`/`usage_alert_*` 配置在导入后清理。

### 2.3 数据（删除前已备份并导出 CSV）

| 对象 | 迁移前 | 处理 |
|---|---|---|
| `read_grants` 表 | 4 行（公司「通用Prompt」只读给 所有人 + test01/test02/jsyin） | 已导出 CSV → **DROP TABLE** |
| `project_grants` 表 | 0 行 | 已导出表头 CSV → **DROP TABLE** |
| `llm_usage` 表 | 43 行（chat 15 / eval_l2 15 / eval_questions 1 / kb_parse 12） | 已导出 CSV → **DROP TABLE** |
| `users.feature_overrides` | 0 条非空 | 已导出 CSV → **DROP COLUMN** |
| `model_configs.price_input_per_m / price_output_per_m` | 2 条模型（均为 0） | 已导出 CSV → **DROP COLUMN** |
| `app_settings.feature_matrix` / `usage_alert_*` | 1 条 feature_matrix | 已导出 CSV → **DELETE** |

> ⚠️ **数据影响**：4 条只读授权被删除后，相关账号（test01 / test02 / jsyin / 「所有人」）将**失去公司「通用Prompt」的只读访问**。如需保留，请在重启后由超管重新以「公共参考项目」或所有权移交方式开放（本版已无只读授权入口）。

### 2.4 前端

- 系统管理删除「功能权限」「项目只读授权」「📊 用量看板」三个 Tab 与全部配套 JS/CSS；保留「用户与团队 / 备份与运维 / ♻️ 回收站」（3 Tab）。
- 删除项目/公司菜单「🔗 共享只读…」入口、克隆弹窗「共享只读项目」文案。
- 模型配置弹窗删除输入/输出单价字段；`/api/models` 不再返回 `price_*`。
- 只读态仅保留「公共参考项目」语义（badge 与拦截提示固定为公共项目口径）。
- 事件处理函数 108 → **93**。

## 三、备份与回滚（本版升级前已执行）

- 一致性数据库备份（better-sqlite3 `backup()`，含 WAL 内容）：
  `data/backups/manual/pre-v1.68-20261128_1250.db`（1,019,904 字节，迁移前生产库快照）。
- 数据导出（UTF-8 BOM CSV）目录 `data/backups/manual/v1.68-export/`：
  `read_grants_20261128.csv`(4)、`project_grants_20261128.csv`(0)、`llm_usage_20261128.csv`(43)、`app_settings_removed_keys_20261128.csv`(1)、`model_configs_price_20261128.csv`(2)、`users_feature_overrides_20261128.csv`(0)。
- 回滚：停服务 → 用上述 `.db` 覆盖 `data/newrock.db`（同时删除 `-wal/-shm`）→ `git checkout` 回 v1.67.1 → 重启。注意回滚前启动过 v1.68 会删除表/列，必须用备份恢复。

## 四、升级步骤

1. 确认备份存在（见 §三；agent 已在开发机完成）。
2. 重启 3100：`cmd /c "netstat -ano | findstr :3100"` 找 PID → `Stop-Process -Id <PID> -Force` → **用户在本机双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.68.0`。
3. 启动日志应出现（仅首次）：`[v1.68] 已删除表/列: read_grants, project_grants, llm_usage, users.feature_overrides, model_configs.price_input_per_m, model_configs.price_output_per_m` 与 `[v1.68] 数据库升级完成`。
4. 浏览器 **Ctrl+F5**：系统管理应只剩 3 个 Tab；项目/公司菜单无「共享只读」；模型弹窗无单价；提交记录列宽保持 v1.67.1 的 148/190px。

## 五、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **135 / 135**（删 30 条已删功能断言，新增 15 条 v1.68 断言）
- `.qa-test\run-dom.ps1` → **150 / 150**（jsdom 全按钮回归）
- `node scripts/qa-button-inventory.mjs` → **93**（原 108）
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**
- 路由启动日志 **76 条**；8 个已删接口登录态实测 404
- 迁移实测（生产库副本）：预迁移 counts companies 4 / projects 10 / kb 43 / snapshots 14 / users 4 / read_grants 4 / llm_usage 43 → 迁移后业务数据不变、3 表与 3 列消失、app_settings 仅剩 `recycle_retention_days`
- 迁移幂等：二次启动无重复删除日志、health db_ok
- 旧格式全量备份导入：注入 `read_grants/project_grants/llm_usage` 假表 + users.feature_overrides + model_configs.price_* → `POST /api/backup/import` 200 success，导入后业务数据可读、字段被跳过

## 六、已知影响与遗留

1. **系统管理仍为 3 Tab**（用户与团队 / 备份与运维 / 回收站），不是最终 2 Tab；「回收站」在批次 2（v1.69.0）删除后才收敛为 2 Tab。
2. 生产实例当前仍运行 v1.66.0（在本版 v1.68.0 之前还有 v1.67.0/v1.67.1 未重启），需用户按 §四重启后才会真正执行删表迁移；**重启前请确认备份文件仍在**。
3. 用量功能彻底消失：LLM 调用不再落库，历史 43 条仅存于 CSV/备份；无成本估算与告警。
4. 授权用户失去只读访问（见 §2.3 警告）。
5. 批次 2 将删除回收站（软删除 → 物理删除）、批次 3 删遗留接口/死代码/依赖，届时文档继续更新。
6. 本次改动**未 push**，等用户统一确认。
