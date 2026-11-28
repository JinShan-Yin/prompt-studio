# 升级说明 v1.70.0 → v1.71.0（轻量化批次 4：清理遗留列与死表）

> 2026-11-28｜适用 `D:\prompt-studio`｜**含破坏性数据迁移（DROP 7 列 + 4 表），升级前必须先备份**

## 一、范围（一句话）

把前三轮减法留下的兼容残渣清干净：**4 张零消费死表 + 7 个遗留列**，代码、备份清单、文档同步收窄。不改任何接口，不改任何 UI。

| 项 | 变化 |
|---|---|
| 表 | 15 → **11** |
| `snapshots` | 10 → **7 列** |
| `BACKUP_TABLES` | 8 → **6 表** |
| 路由 | **54**（不变） |
| 依赖 | **10**（不变） |
| `server.js` | 3514 → **3389 行**（−125） |
| `public/index.html` | **4865 行**（不变） |

## 二、减法清单

**删列（7）**

| 表.列 | 原用途 | 依据 |
|---|---|---|
| `users.need_change_password` | 首登改密标记（v1.66 起不返回、不判断） | 7 处引用全删 |
| `snapshots.eval_pass` / `eval_score` | 写死 1 / 5.0 的评测占位 | 0 消费 |
| `snapshots.eval_run_id` | 关联历史评测 | v1.70 起不再写入 |
| `snapshots.kb_versions_json` | 知识库版本快照 | 生产 14 行全为 `NULL` |
| `snapshots.p0_validation_log` | P0 校验日志 | create 从不写，0 行非空 |
| `snapshots.exported_at` | 导出时间 | 从不写，0 行非空 |

**删表（4）**

| 表 | 行数 | 依据 |
|---|---|---|
| `modules` / `module_versions` | 0 / 0 | 全仓库零 INSERT / 零 SELECT |
| `eval_runs` | 1 | 评测接口已于 v1.70 删除 |
| `prompt_templates` | 0 | 模板接口已于 v1.70 删除；连带删除 `migratePromptTemplatesV160()`（112 行） |

**其他删除**：`scripts/legacy/smoke-v1.62|63|64.mjs`、`CURRENT_STATUS.md`、`PROJECT_CONTEXT.md`；版本文档归档到 `docs/versions/`（v1.60 需求 ~ v1.70 UPDATE/QA，24 个文件），根目录 md **29 → 5**。
**账号删除联动**：`/api/admin/users/delete` 的统计/移交/清理不再遍历 `prompt_templates`。

## 三、数据库变化（v1.71 迁移，事务内幂等）

顺序：`DROP INDEX idx_eval_runs_project` → `ALTER TABLE … DROP COLUMN` ×7（先查 `pragma_index_list`，被索引引用则跳过并警告）→ `DROP TABLE` `module_versions` / `modules` / `eval_runs` / `prompt_templates`。

启动日志（仅首次）：`[v1.71] 已删除遗留列/表: …` + `[v1.71] 数据库升级完成（清理遗留列与死表）`；二次启动只打「完成」。

**迁移后 11 张表**：`app_settings / companies / company_pins / kb_item_versions / kb_items / model_configs / project_pins / projects / snapshots / teams / users`。

## 四、升级步骤

1. 确认备份存在：`data/backups/manual/pre-v1.71-20261128_1835.db`（+ `-raw/`）+ `v1.71-export/` 5 个 CSV。
2. 重启 3100：`netstat -ano | findstr :3100` 找 PID → `Stop-Process -Id <PID> -Force` → **用户双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.71.0`。
3. 浏览器 **Ctrl+F5**（本次无前端改动，刷新只为了确认版本）。

## 五、验证（本版实测）

`node --check` 通过；冒烟 **128/128**；DOM **142/142**；事件 **78**；文案白名单外 **0**；内联脚本 0 error。
迁移实测（生产库副本，端口 3102）：7 列 + 4 表消失、11 张表、业务计数不变（2/4/10/43/43/14/2）、二次启动幂等、health 1.71.0。
旧备份兼容（端口 3103）：注入 `modules`/`module_versions`/`prompt_templates`/`eval_runs` 与 `need_change_password`/`eval_*` 字段的全量备份 → 导入 **200 success**、旧表旧字段跳过、业务数据可读。

## 六、不做清单（本版明确不做）

- 不新增接口、不改前端、不动知识库（知识库简化顺延到 **v1.72**）。
- 不恢复任何已删功能（评测 / 对话 / 模板 / 语境 / 审计 / 回收站 / 权限体系）。
- 不做会话持久化、HTTPS、品牌改名。

## 七、回滚

停服 → 用 `pre-v1.71-20261128_1835.db` 覆盖 `data/newrock.db`（删除 `-wal` / `-shm`）→ `git checkout` 回 `7cd1800` → 重启。**DROP 不可逆，必须用备份 + CSV 恢复。**

---

## 附：留档

| 文件 | 说明 |
|---|---|
| `pre-v1.71-20261128_1835.db` + `-raw/` | 迁移前一致性快照 + 文件级副本（含 -wal/-shm） |
| `v1.71-export/users_need_change_password_*.csv` | 2 行（admin 值为 1） |
| `v1.71-export/snapshots_eval_fields_*.csv` | 14 行 |
| `v1.71-export/modules_*.csv` / `module_versions_*.csv` | 0 / 0 行 |
| `v1.71-export/eval_runs_*.csv` | 1 行 |
