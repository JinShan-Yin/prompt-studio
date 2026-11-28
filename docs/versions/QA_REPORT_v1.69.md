# QA 报告 · v1.69.0（轻量化批次 2：彻底删除回收站，软删 → 物理删除 + 级联）

> 生成：2026-11-28｜环境：Windows + Node 24 + jsdom（3101 + mock LLM）｜**含破坏性数据迁移（已先备份）**

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **130 / 130 通过**（原 135：删 35 条回收站断言，新增 7 条已删接口 404 + 物理删除/级联/重复删除 404 + 旧备份软删字段兼容） |
| 页面全按钮回归 `.qa-test\run-dom.ps1`（jsdom + 3101 + mock LLM） | **145 / 145 通过** |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **84**（原 93；删回收站面板内联事件） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条**（「快照」44 条均属备份域） |
| API 路由（启动日志） | `76` → **`70` 条**（删 6 条，无新增） |
| 语法检查 | `node --check server.js` 通过；`index.html` 内联脚本解析 **0 error**（`.qa-test/check-html.mjs`） |
| 变更规模 | `server.js` 4547 → **4192 行**（−355）；`public/index.html` 5708 → **5491 行**（−217） |
| 破坏性迁移 | 生产库副本实测：12 个软删列 + 4 索引消失、`app_settings` 清空、业务计数不变、二次启动幂等 |
| 孤儿数据 | QA 库实测：删除公司/项目/账号后 `kb_items/kb_item_versions/snapshots/project_pins/company_pins` 孤儿计数全 0 |
| 旧备份兼容 | 注入 `deleted_at/deleted_by/deleted_batch` 的旧格式全量备份导入 200 success，字段被忽略 |

最终复跑：**2026-11-28 14:0x** 四项全绿（冒烟 130/130、DOM 145/145、事件 84、文案 0）。

## 二、需求覆盖与验证

| 需求 | 实现 | 验证 |
|---|---|---|
| 删 6 条回收站接口 | 路由整体移除 | 冒烟新增 7 组（含 settings GET/POST）「已删接口 404」；登录态实测 404 JSON、无 500 |
| softDelete → 物理删除 + 级联 | `delete{Company,Project,KbItem,Snapshot}Cascade`；公司→项目→知识库（含版本）/提交记录 + 置顶清理 | 冒烟断言删除成功/级联计数/立即不可见/重复删除 404；QA 库孤儿计数全 0 |
| 删 12 软删列 + 4 索引 | v1.69 启动迁移：先清理软删行 → 删索引 → 删列 | 生产库副本实测列/索引消失、业务计数不变 |
| 删保留期 + 清理定时器 | `app_settings.recycle_retention_days` 删除；启动/每日定时器移除 | 启动日志无 recycle 定时器；`app_settings` 为空 |
| 简化全部软删过滤 | 删 `isRowDeleted` 与 32 处 `COALESCE(deleted_at,'')` | 冒烟/DOM 全绿；代码 grep `deleted_at` 仅剩 v1.69 迁移内引用 |
| 前端删回收站 Tab/pane | 系统管理 2 Tab；回收站 pane/JS 全删 | DOM 断言恰好 2 Tab/2 pane、无 `recycle` DOM、6 接口 404 |
| 删除文案「不可恢复」 | 确认框/提示/toast/强制删除单选 | DOM 断言 confirm 含「不可恢复」且无「回收站」、toast 含「已删除」 |
| 旧备份兼容 | 依赖导入白名单「忽略未知字段」 | 冒烟注入软删字段导入 200 success，导入后行无 `deleted_*` 字段 |

## 三、破坏性迁移实测（生产库副本 `pre-v1.69-20261128_1345.db`，1,019,904 字节）

- 预迁移：`companies 4 / projects 10 / kb_items 43 / kb_item_versions 43 / snapshots 14 / users 4 / audit_logs N`；回收站软删行 0/0/0/0；`app_settings` 仅 `recycle_retention_days=30`。
- 首次启动日志：`[v1.69] 已删除软删列: companies.deleted_at, companies.deleted_by, companies.deleted_batch, projects.…, snapshots.…` + `[v1.69] 数据库升级完成（移除回收站：软删除改为物理删除）`；health `db_ok`。
- 迁移后：4 张业务表无 `deleted_*` 列；4 个 `*_deleted` 索引不存在；`app_settings` 为空；业务计数与迁移前一致；路由 70。
- 二次启动：无「已删除软删列」日志（幂等），health `db_ok`、version `1.69.0`。
- 备份/导出留档：`data/backups/manual/pre-v1.69-20261128_1345.db`（+ `-raw/` 含 -wal/-shm）、`data/backups/manual/v1.69-export/*.csv`（回收站 4 表 0 行 + 保留期 1 行）。

## 四、孤儿数据 / 级联实测（QA 隔离库，端口 3103）

- 建公司 → 项目 → 知识库 2 条 + 提交记录 1 条 + 项目置顶 → 删除公司 → 返回 `projects=1`、message「已删除（不可恢复）」；
  DB 复核：公司/项目/知识库/提交记录/项目置顶计数全 0；`kb_item_versions` 孤儿 0；`project_pins`/`company_pins` 孤儿 0。
- 建账号 → 项目 → 知识库 + 提交记录 → 项目移交该账号 → 超管强制删除账号（`data_mode='delete'`）→ 返回「3 条业务数据已彻底删除（不可恢复）」；
  DB 复核：该项目/知识库/提交记录计数全 0；无 `kb_items` 指向不存在项目、无 `snapshots` 指向不存在项目。

## 五、测试明细

- **冒烟 130/130**：删除原「回收站」22 条、V1.64 回收站批量/保留期 13 条；新增 7 条已删回收站接口 404、项目/知识条目/提交记录物理删除（成功文案/KB 级联计数/立即不可见/详情 404/重复删除 404）、公司级联删除与无孤儿、强制删除物理删除断言、旧备份软删字段忽略断言。保留认证/记住我、备份策略、团队用户、评测 L1 兼容、KB 分页/搜索/413、审计分页筛选、vendor、备注、文案、V1.66 默认密码等全部原覆盖。
- **DOM 回归 145/145**：系统管理 2 Tab/2 pane、无 `recycle` DOM、`switchSystemAdminTab('recycle')` 不渲染、项目删除 confirm 含「不可恢复」且树立即消失、无回收站入口、6 条回收站路由 7 个方法入口 404、强制删除文案「不可恢复」、事件清单 84 全部已定义、无未捕获 JS 异常。
- **文案守卫**：白名单外 0 条。

## 六、遗留风险与后续

1. **删除不可恢复**：回收站已彻底移除；生产执行 v1.69 迁移前必须确认备份（`pre-v1.69-20261128_1345.db`）。
2. 生产 3100 当前 v1.68.0；用户重启后才会执行删列迁移。**重启前备份文件必须在**。
3. 回收站为空的旧数据不受影响；旧备份软删字段被忽略，不会「复活」回业务表。
4. 本批改动未 push。
5. 批次 3（v1.70.0）将删遗留接口/前端死代码/依赖/资源，等待用户确认。
