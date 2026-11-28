# QA 报告 · v1.70.0（轻量化批次 3：删除审计日志 + 模型中心只留 DeepSeek + 接口/依赖/资源清理）

> 生成：2026-11-28｜环境：Windows + Node 24.21 + jsdom（3101 + mock LLM）｜**含破坏性数据迁移（已先备份并导出审计 CSV）**

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **127 / 127 通过**（原 130：删审计 11 条 + 评测 4 条 + 对话 1 条 + 公司删除 7 条 + 备注审计 1 条，新增 16 条已删接口 404 + 4 条模型 DeepSeek 约束 + 旧备份 `audit_logs` 跳过 + 提交无 `eval_run_id` + 账号级联公司） |
| 页面全按钮回归 `.qa-test\run-dom.ps1`（jsdom + 3101 + mock LLM） | **142 / 142 通过**（原 145：删审计面板 8 条，新增 5 条模型中心精简 + 1 条菜单无审计 + 1 条 16 接口 404） |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **78**（原 84；删审计面板 5 个 + `quickSaveMyKey` 1 个） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条**（「快照」44 条均属备份域） |
| API 路由（启动日志） | `70` → **`54` 条**（删 16 条，无新增） |
| 语法检查 | `node --check server.js` 通过；`index.html` 内联脚本解析 **0 error**（`.qa-test/check-html.mjs`） |
| 变更规模 | `server.js` 4192 → **3238 行**（−954）；`public/index.html` 5491 → **4865 行**（−626） |
| 破坏性迁移 | 生产库副本实测：`audit_logs` 表 + 3 索引消失、业务/模型计数不变、二次启动幂等、health `1.70.0` |
| 旧备份兼容 | 注入 `audit_logs` / `llm_usage` / `read_grants` 假表 + `deleted_*` / `feature_overrides` / `price_*` 字段的全量备份导入 200 success，`audit_logs` 被跳过 |
| 安装体积 | `npm install` 移除 62 个包，`node_modules` 137.8MB；`logo.png` 133,843 → 14,017 字节 |

最终复跑：**2026-11-28 17:4x** 四项全绿（冒烟 127/127、DOM 142/142、事件 78、文案 0）。

## 二、需求覆盖与验证

| 需求 | 实现 | 验证 |
|---|---|---|
| 模型中心只保留 DeepSeek | 前端删厂商下拉 / Base URL / 显示名称 / 快速添加；后端 `provider` 仅接受 `deepseek`，`base_url` / `display_name` 可省略 | 冒烟：非 deepseek → 400「仅支持 DeepSeek 模型」、缺省 provider 保存成功、列表 provider=deepseek、`/models/test` 省略 model_name 成功；DOM：弹窗无 5 个已删控件、厂商固定文案、payload 仅 3 键 |
| 彻底删除审计日志 | 删 `inferAuditLevel` / `logAction` / 38 处调用 / 路由 / 表 / 3 索引 / 备份清单 / 前端菜单+弹窗+CSS+JS | 冒烟：`GET /api/admin/audit-logs` 404、全量备份无 `audit_logs`；DOM：菜单无入口、无 `#audit-log-modal`；迁移实测表与索引消失 |
| 删 15 条遗留接口 | 路由整体移除（54 条） | 冒烟 16 条断言 + DOM 17 个方法入口全部 404 且 error=「接口不存在」 |
| 删死代码 | 评测 L1/L2 / 中文数字 / 哈希 / 上下文提取解析 / 对话 5 常量 4 函数 / `setRequestProjectId` / `KNOWN_LLM_HOSTS` / `archiver` 导入 | `node --check` 通过；grep 无残留引用（除迁移与历史表名） |
| 删依赖 | `cheerio` / `typescript` / `@types/node` / `archiver` | `npm install` 成功，`better-sqlite3` 冒烟与 3101/3102 均正常 |
| 压缩 logo / 删 vbs.ico | 1200×342 PNG8 带透明 14KB；`vbs.ico` 删除 | 尺寸 3.508→3.508 比例不变，DOM 登录页断言全绿 |
| 历史冒烟归档 | `scripts/legacy/smoke-v1.62/63/64.mjs` | 无引用；`scripts/smoke-v1.65.mjs` 仍可运行 |

## 三、破坏性迁移实测（生产库副本 `pre-v1.70-20261128_1730.db`，1,019,904 字节）

- 预迁移：`users 4 / companies 4 / projects 10 / kb_items 43 / snapshots 14 / model_configs 2 / audit_logs 164`（Info 131 / Warn 5 / Danger 28）；审计索引 `idx_audit_logs_created|user|action` + `sqlite_autoindex_audit_logs_1`。
- 首次启动（端口 3102）：health `version=1.70.0 / db_ok`；日志 `[v1.70] 已删除审计日志表 audit_logs` + `[v1.70] 数据库升级完成（移除审计日志）`；路由 **54** 条。
- 迁移后：`sqlite_master` 中 `%audit%` 对象 **0 个**；业务/模型计数与迁移前一致（4/4/10/43/14/2）；保留表 15 张（含 `eval_runs` / `prompt_templates` / `modules` / `module_versions`）。
- 二次启动：无「已删除审计日志表」日志（幂等），health `1.70.0`，审计对象仍 0。
- 留档：`data/backups/manual/pre-v1.70-20261128_1730.db`（+ `-raw/` 含 -wal/-shm）、`data/backups/manual/v1.70-export/audit_logs_20261128_1730.csv`（164 行 / 20,145 字节 / UTF-8 BOM）、`logo-original-20261128.png`。

## 四、旧备份兼容实测（含 audit_logs 的旧全量备份）

- 构造：以当前全量备份为基底，注入 `read_grants` / `project_grants` / `llm_usage` / `audit_logs` 四张已删表；`users.feature_overrides`、`model_configs.price_input_per_m|price_output_per_m`、四个业务表的 `deleted_at/deleted_by/deleted_batch`。
- 结果：`POST /api/backup/import` **200 success**；响应 `imported` 不含 `audit_logs`；`users` 无 `feature_overrides`、`models` 无 `price_*`、`projects` 无 `deleted_*`；业务数据可读。
- 说明：未知表仅写 `console.warn('[backup] 忽略旧备份中的已删除数据表: …')`，不改回抛错。

## 五、测试明细

- **冒烟 127/127**：删「V1.65 审计分页/筛选」11 条、「评测落库/L1/历史」4 条、「评测关联 eval_run_id」2 条、「对话 mock LLM」1 条、「公司级联删除」7 条、「备注写审计」1 条；新增 V1.70 已删接口 404（16 条，含 `eval/runs` GET+POST 合并 1 条）、模型 DeepSeek 约束 5 条、提交响应无 `eval_run_id` 1 条、旧备份 `audit_logs` 跳过 1 条、全量备份不含 `audit_logs` 1 条、账号彻底删除级联公司 1 条。
- **DOM 回归 142/142**：删审计面板段 8 条；新增「菜单无审计入口」「菜单含 5 项」「模型弹窗无 5 个已删控件」「厂商固定 DeepSeek」「payload 仅 3 键」「16 条遗留接口 404（17 个方法入口）」；保留登录页 / 三 Tab / 系统管理 2 Tab / 删除不可恢复 / 公共参考只读 / vendor / 退出等全部覆盖；末尾 78 个事件处理函数全部已定义、无未捕获 JS 异常。
- **文案守卫**：白名单外 0 条。
- **模型链路**：mock LLM（3301/随机端口）验证 `/api/models/test` 省略 model_name 成功、连接失败仍 200 JSON、`/api/ai/polish` 返回正文。

## 六、遗留风险与后续

1. **审计日志不可恢复**：生产执行 v1.70 迁移前必须确认备份与 CSV 仍在（`pre-v1.70-*.db` + `v1.70-export/`）。
2. 生产 3100 当前 v1.69.0；用户重启后才会 DROP `audit_logs` 并加载新代码。
3. 模型中心移除第三方厂商 UI 后，若未来需要接私有网关，只能通过服务端 `base_url` 覆盖（SSRF 校验 + `.env Key` 白名单）或改代码。
4. `archiver` 随 `export_zip` 一并删除；若恢复项目 Zip 导出需重新引入依赖。
5. 本批改动未 push。
