# QA 报告 · v1.71.0（清理遗留列与死表）

> 2026-11-28｜Windows + Node 24.21 + jsdom｜**含破坏性迁移（已先备份并导出 CSV）**

## 一、结论

| 测试 | 结果 |
|---|---|
| `node --check server.js` | 通过 |
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **128 / 128**（原 126：+「全量备份不含 4 张死表」+「旧备份死表被跳过」） |
| 页面回归 `.qa-test\run-dom.ps1` | **142 / 142** |
| 事件清单 | **78** |
| 文案守卫 | 白名单外 **0**（含「快照」44 行均属备份域） |
| 内联脚本 | 1 段，error **0** |
| 迁移实测（3102） | 7 列 + 4 表消失；11 张表；计数 2/4/10/43/43/14/2 不变；二次启动幂等 |
| 旧备份导入（3103） | 注入旧表旧字段的全量备份 → **200 success**，旧表按未知表跳过 |
| 规模 | `server.js` 3514 → **3389 行**；表 15 → **11**；路由 **54**；依赖 **10** |

## 二、需求覆盖

| 需求 | 实现 | 验证 |
|---|---|---|
| 删 `need_change_password` | 建表/种子/注册/建号/改密/重置/列表 7 处 + `DROP COLUMN` | 冒烟：登录/me/重置均无该字段；迁移后 `PRAGMA` 无该列 |
| 删 `snapshots.eval_*` 3 列 | 建表、兼容补列块、提交、列表、详情、克隆 + `DROP COLUMN` | 冒烟：提交与列表响应无 `eval_*`；迁移后 7 列 |
| 删 `modules`/`module_versions` | 建表、`V5_BUSINESS_TABLES`、`BACKUP_TABLES` + `DROP TABLE` | 迁移后 `sqlite_master` 0 残留；备份不含 |
| 删 `eval_runs`/`prompt_templates` | 建表、7 个 `ensureColumn`、索引、V5/备份清单、`migratePromptTemplatesV160`（112 行）、账号删除联动 | 备份 6 表；旧备份含这两表时 200 跳过 |
| 文档减法 | 根目录 29 → **5** 个 md；24 个历史文件移入 `docs/versions/`；HANDOVER 294 → **194** 行；Readme 605 → **437** 行 | `git status` 只剩新增/重命名 |

## 三、迁移实测细节

- 副本：`pre-v1.71-20261128_1835.db`（1,019,904 字节，v1.70 结构）复制到 `.qa-test/data-v171`，端口 3102 启动两次。
- 首次日志：`[v1.71] 已删除遗留列/表: users.need_change_password, snapshots.eval_pass, snapshots.eval_score, snapshots.eval_run_id, snapshots.kb_versions_json, snapshots.p0_validation_log, snapshots.exported_at, 表 module_versions, 表 modules, 表 eval_runs, 表 prompt_templates`。
- 二次启动：只有「完成」行，无重复删除（幂等）。
- 迁移后：`users` 10 列、`snapshots` 7 列；索引仅剩 `idx_kb_items_project` / `idx_snapshots_project` / `idx_company_pins_user`；快照正文与 layers 完好。

## 四、旧备份兼容

- 构造：以 `pre-v1.71` 库导出全量（15 表）为基底，保留旧列 `need_change_password` / `eval_*` / `kb_versions_json` / `p0_validation_log` / `exported_at` 与四张旧表。
- 结果：`POST /api/backup/import` **200**，`imported` 不含四张旧表；`/api/admin/users`、`/api/snapshots/list` 响应无遗留字段；业务数据可读。

## 五、遗留风险

1. DROP 不可逆：回滚必须用 `pre-v1.71-*.db`；`eval_runs` 的 1 行历史评测仅存 CSV。
2. `prompt_templates` 的 v1.60 扁平化迁移已删除：极老（<v1.60）库升级时该表会直接被 DROP，数据不再转换（该表 0 消费，可接受）。
3. 未 push；生产需用户双击 vbs 重启后才会执行 v1.71 迁移。
