# QA 报告 · v1.68.0（轻量化批次 1：删除功能权限 / 只读授权 / 用量看板）

> 生成：2026-11-28｜环境：Windows + Node 24 + jsdom（3101 + mock LLM）｜**含破坏性数据迁移（已先备份）**

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **135 / 135 通过**（原 150：删 30 条已删功能断言，新增 15 条 v1.68 断言） |
| 页面全按钮回归 `.qa-test\run-dom.ps1`（jsdom + 3101 + mock LLM） | **150 / 150 通过** |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **93**（原 108；删 15 个已删面板内联事件） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条**（「快照」44 条均属备份域） |
| API 路由（启动日志） | `84` → **`76` 条**（删 8 条，无新增） |
| 语法检查 | `node --check server.js` 通过；`index.html` 内联脚本解析 **0 error**（`.qa-test/check-html.mjs`） |
| 变更规模 | `server.js` 5267 → **4547 行**（−720）；`public/index.html` 6404 → **5708 行**（−696） |

最终复跑：**2026-11-28 13:28** 四项全绿（冒烟 135/135、DOM 150/150、事件 93、文案 0）。

## 二、需求覆盖与验证

| 需求 | 实现 | 验证 |
|---|---|---|
| 删除 8 个接口 | 路由整体移除 | 冒烟新增 8 组「已删接口 404」断言；登录态实测均 404 JSON、无 500 |
| 删功能权限 | 常量/门禁中间件/矩阵缓存/个人覆盖/API 字段全部移除 | 登录/me/admin users 不再返回 features/overrides；功能门禁 403 路径消失（权限只由角色与归属决定） |
| 删只读授权 | 判定函数、授权路由、删除/移交清理、备份表与完整性校验全部移除 | 无授权用户看不到他人公司（新增断言）；授权 404；旧备份授权表被跳过 |
| 删用量看板 | 记录函数、汇总/导出/告警/单价全删 | 用量 404；模型接口无 price_*；LLM 调用链路（润色/知识库解析/评测兼容/对话）仍全部通过 |
| 删表删列 | 启动迁移事务内 `DROP TABLE` ×3、`DROP COLUMN` ×3、清 app_settings | 生产库副本迁移实测（见 §三）；重复启动幂等 |
| 备份兼容 | FULL 表集合更新；旧备份未知表/未知字段「接受并跳过」；导入后清理残留配置 | 旧格式全量备份（注入已删表/字段）导入 **200 success**；导入后业务数据可读、字段被跳过 |
| 前端减负 | 3 个系统管理 Tab/pane + 全部相关 JS/CSS/菜单入口/单价输入删除 | DOM 回归全绿、无未捕获 JS 异常；事件 93；静态检查 0 error |

## 三、破坏性迁移实测（生产库副本 `pre-v1.68-20261128_1250.db`）

- 预迁移：`companies 4 / projects 10 / kb_items 43 / kb_item_versions 43 / snapshots 14 / users 4 / read_grants 4 / project_grants 0 / llm_usage 43 / audit_logs 161`。
- 首次启动日志：`[v1.68] 已删除表/列: read_grants, project_grants, llm_usage, users.feature_overrides, model_configs.price_input_per_m, model_configs.price_output_per_m` + `已删除表/列` 后服务 health `db_ok`。
- 迁移后：`sqlite_master` 仅剩 16 张业务/系统表，3 张已删表不存在；`users` 无 `feature_overrides`；`model_configs` 无单价列；`app_settings` 仅剩 `recycle_retention_days`；业务数据计数与迁移前一致（companies 4 / projects 10 / kb 43 / snapshots 14 / users 4）。
- 二次启动：无「已删除表/列」日志（幂等），health `db_ok`。
- 旧备份导入：构造含 `read_grants/project_grants/llm_usage` 假表 + `users.feature_overrides` + `model_configs.price_*` 的 v2 全量备份 → `POST /api/backup/import` 返回 200 success，仅提示「1 个模型 Key 无法解密」（跨机密钥，预期）；导入后 `/api/projects` 可读、`/api/admin/users` 无 feature 字段、`/api/models` 无 price 字段。
- 备份/导出留档：`data/backups/manual/pre-v1.68-20261128_1250.db`；`data/backups/manual/v1.68-export/*.csv`（授权 4 / 用量 43 / 单价 2 / 移除配置 1 / 用户覆盖 0）。

## 四、测试明细

- **冒烟 135/135**：删除 30 条（授权 9 + 授权衍生 2 + 用量 16 + 单价 1 + 旧备份 2）；新增 15 条（已删接口 404 ×8、login/me 无 features、无授权用户看不到他人公司、全量备份表集合 ×2、旧格式备份导入 ×3）。保留认证/记住我、备份策略、团队用户、评测 L1 兼容、回收站全链路、KB 分页/搜索/413、审计分页筛选、vendor、备注、文案、V1.66 默认密码等全部原覆盖。
- **DOM 回归**：删除功能权限/授权/用量面板与模型单价用例，新增「系统管理恰好 3 Tab」「无已删 pane」「模型弹窗无单价」「项目菜单无共享只读」「克隆文案」等 v1.68 断言；事件清单断言数量同步为 93。
- **文案守卫**：白名单外 0 条。

## 五、遗留风险与后续

1. **系统管理当前 3 Tab**（回收站未删），与最终目标 2 Tab 的差异由批次 2（v1.69.0）补齐；本批验收标准相应调整为「3 Tab + 84→76 路由」。
2. 生产 3100 仍为 v1.66.0；用户重启后才会执行删表迁移。**重启前备份文件必须在**（`pre-v1.68-20261128_1250.db`）。
3. 4 条只读授权被删除，相关账号失去公司只读访问；历史用量 43 条仅存 CSV/备份。
4. 本批改动未 push。
5. 批次 2 将删除回收站；届时需同时处理旧备份软删字段的导入兼容。
