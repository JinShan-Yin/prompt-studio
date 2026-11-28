# 升级说明 v1.68.0 → v1.69.0

> 生成：2026-11-28｜适用：`D:\prompt-studio`｜轻量化批次 2：彻底删除回收站（软删除 → 物理删除 + 级联）｜**含破坏性数据迁移（删 12 列 + 4 索引 + 保留期配置），升级前必须先备份**

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.68.0` → **`1.69.0`**（`server.js` `APP_VERSION`、`package.json`、`/api/health`） |
| 定位 | 轻量化批次 2：彻底删除回收站；删除语义从软删除改为物理删除 + 级联 |
| 路由 | `76` → **`70` 条**（删除 6 条） |
| 数据库 | **破坏性迁移**：删 12 个软删列 + 4 个索引 + `app_settings.recycle_retention_days`；删除前先物理清理历史软删行；启动事务内幂等执行 |
| 依赖 | 无新增 / 无升级 |
| 前端 | `public/index.html` 5708 → **5491 行**；系统管理 3 Tab → **2 Tab**（用户与团队 / 备份与运维） |

## 二、删除清单

### 2.1 接口（6 条，现均 404）

| 方法 | 路径 |
|---|---|
| GET | `/api/recycle/list` |
| POST | `/api/recycle/restore` |
| POST | `/api/recycle/purge` |
| POST | `/api/recycle/purge-batch` |
| GET/POST | `/api/admin/recycle/settings` |
| POST | `/api/admin/recycle/prune` |

### 2.2 服务端逻辑

- `softDelete*` 四个函数删除，改为物理删除辅助：`deleteSnapshotCascade` / `deleteKbItemCascade`（含 `kb_item_versions`）/ `deleteProjectCascade`（知识库 + 版本 + 提交记录 + 项目置顶）/ `deleteCompanyCascade`（旗下项目 + 公司置顶）。
- 删除回收站辅助：`recycleRetentionDays` / `getAppSetting` / `setAppSetting` / `countRecycleByType` / `restoreRecycleEntity` / `purgeRecycleEntity` / `purgeExpiredRecycle` / `listRecycleItems` / `requireRecycleManager` / `requireRecycleRecord`；删除启动 90 秒后 / 每 24h 的过期清理定时器。
- 删除 `isRowDeleted` 与全部 `COALESCE(deleted_at,'') = ''` 过滤（32 处），访问校验不再有「已在回收站」分支。
- 账号强制删除的「连同数据」分支改为物理级联删除，提示改为「已彻底删除（不可恢复）」。
- 删除/级联操作写审计（`company_delete` / `project_delete` / `kb_delete` / `snapshot_delete`，级别 Warn）。

### 2.3 数据（删除前已备份并导出）

| 对象 | 迁移前 | 处理 |
|---|---|---|
| 软删行（`companies/projects/kb_items/snapshots`） | 0 / 0 / 0 / 0（回收站为空） | 按级联顺序物理清理（防删列后复活） |
| 12 个软删列 | `deleted_at/deleted_by/deleted_batch` × 4 表 | 先删 4 个索引，再 `DROP COLUMN` |
| 4 个索引 | `idx_{companies,projects,kb_items,snapshots}_deleted` | `DROP INDEX` |
| `app_settings.recycle_retention_days` | 1 行（30 天） | `DELETE`（已导出 CSV） |

> ⚠️ **不可逆**：迁移后无回收站、无撤销入口；重要数据请在升级前导出或备份。

### 2.4 前端

- 系统管理删除「♻️ 回收站」Tab 与 pane（类型筛选 / 保留期下拉 / 立即清理 / 彻底删除所选 / 记录表 / 分页）及全部配套 JS；保留「用户与团队 / 备份与运维」2 Tab。
- 删除确认框与提示改为「不可恢复」：项目/公司删除、提交记录批量删除、用户强制删除（「连同业务数据一起删除（不可恢复）」）。
- 删除成功提示改为「已删除」/「已删除（不可恢复）」（后端 message 驱动）。
- 事件处理函数 93 → **84**。

## 三、备份与回滚（本版升级前已执行）

- 一致性数据库快照（better-sqlite3 `backup()`，含 WAL 内容）：
  `data/backups/manual/pre-v1.69-20261128_1345.db`（1,019,904 字节，迁移前生产库快照）。
- 原始文件级副本（含 `-wal/-shm`）：`data/backups/manual/pre-v1.69-20261128_1345-raw/`。
- 回收站数据导出（UTF-8 BOM CSV）：`data/backups/manual/v1.69-export/` —
  `recycle_companies/projects/kb_items/snapshots_20261128_1345.csv`（均 0 行）、`recycle_retention_days_20261128_1345.csv`（1 行）。
- 回滚：停服务 → 用上述 `.db` 覆盖 `data/newrock.db`（同时删除 `-wal/-shm`）→ `git checkout` 回 v1.68.0 → 重启。删列不可逆，必须用备份。

## 四、升级步骤

1. 确认备份存在（见 `三；agent 已在开发机完成）。
2. 重启 3100：`cmd /c "netstat -ano | findstr :3100"` 找 PID → `Stop-Process -Id <PID> -Force` → **用户在本机双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.69.0`。
3. 启动日志应出现（仅首次）：`[v1.69] 已删除软删列: companies.deleted_at, …` 与 `[v1.69] 数据库升级完成（移除回收站：软删除改为物理删除）`。
4. 浏览器 **Ctrl+F5**：系统管理只剩 2 Tab；删除项目/公司/知识条目/提交记录后立即消失、提示「不可恢复」。

## 五、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **130 / 130**（删回收站断言，新增 6 接口 404 / 物理删除 / 级联 / 重复删除 404 / 旧备份软删字段兼容）
- `.qa-test\run-dom.ps1` → **145 / 145**（系统管理 2 Tab、删除即不可恢复、无回收站入口、6 接口 404）
- `node scripts/qa-button-inventory.mjs` → **84**（原 93）
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**
- 路由启动日志 **70 条**；6 个已删接口登录态实测 404
- 迁移实测（生产库副本 `pre-v1.69-20261128_1345.db`）：12 列与 4 索引消失、`app_settings` 清空、业务计数不变（companies 4 / projects 10 / kb_items 43 / snapshots 14 / users 4）；二次启动无重复删除动作
- 孤儿数据实测（QA 库）：删除公司/项目/账号后 `kb_items/kb_item_versions/snapshots/project_pins/company_pins` 孤儿计数全 0
- 旧格式全量备份导入：注入 `deleted_at/deleted_by/deleted_batch` 字段 → `POST /api/backup/import` 200 success，字段被跳过、业务数据可读

## 六、已知影响与遗留

1. **删除不可恢复**：回收站彻底消失，删除即物理删除；无保留期、无恢复接口。
2. 生产 3100 当前为 v1.68.0（已重启完成批次 1 迁移）；**需要用户按 `四重启后才会执行 v1.69 删列迁移**。重启前请确认备份文件仍在。
3. 旧备份行中的软删字段会被忽略；旧备份中的已删接口数据不会恢复。
4. 批次 3（v1.70.0）将删除遗留接口 / 前端死代码 / 依赖 / 资源压缩，届时文档继续更新。
5. 本次改动**未 push**，等用户统一确认。
