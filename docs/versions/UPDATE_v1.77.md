# v1.77.0 升级说明（精简批次 10）

> 发布日期：2026-12-02 ｜ 上一版本：v1.76.0 ｜ **含数据库迁移：删除 3 个冗余列（表数不变，仍 7 张）**；升级前会先校验并自动落盘 `pre-v1.77-*.db`，`.vault-key` 不动。

## 1. 一句话

功能零变化的前提下收敛代码：删掉 180 行已空转的旧迁移、合并重复的备份/CSV 导出片段、统一权限与级联助手，并删除 3 个与既有数据完全重复的列。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| 界面 / 交互 | **无变化**（三 Tab、菜单 4 项、五个弹窗、快捷键与 Esc 分层全部保持） |
| 接口 | **31 条路由不变**；`GET /api/snapshots/detail` 的 `layers` 字段照旧返回（单层 `SYSTEM`） |
| 数据 | 表数 **7** 不变；`snapshots` 少 `module_versions_json`/`user_id`，`kb_items` 少 `user_id` |
| 版本 | `1.77.0`（health / banner / package.json 三处一致） |

## 3. 后端变化（server.js 1786 → 1592 行）

- **迁移链瘦身**：删除 v1.68 / v1.69 / v1.70 / v1.71 四段（180 行）纯「删旧表/旧列」迁移——对 >= v1.72 的库全是空转；保留建表基线、V5.0 初始化、v1.72、v1.73、v1.74、v1.76、v1.77。
- **去重**：新增 `backupDbBeforeMigration(database, fileTag, logTag)` 与 `exportTableCsv(...)`，替换 v1.72/v1.73/v1.74/v1.76 的 3 处备份与 2 处 CSV 样板（含 `api_key` 掩码）。
- **删冗余抽象**：`requireProjectWritable`（≡ `requireProjectAccess`）、`getSessionUser`（≡ `currentSessionUser`）、`deleteSnapshotCascade`/`deleteKbItemCascade`（各 1 处调用）、`assemblePrompt`（3 行，1 处调用）。
- **数据模型**：`snapshots.module_versions_json`、`snapshots.user_id`、`kb_items.user_id` 删除；`kb_items`/`snapshots` 不再写 `user_id`，归属统一由所属项目判定。
- 新增 `SNAPSHOT_HAS_LAYERS` 运行时探测：若迁移因旧数据异常被跳过，代码自动回退到旧结构读写，零数据风险。

## 4. 前端变化（public/index.html 3610 → 3576 行）

- 历史快照回滚：删除 L0/L1/L3 合并分支与内联编辑器写入（约 -34 行），统一调用 `setEditorLayerValues`。
- `setEditorLayerValues` 去掉单元素 `forEach`，直接写 `val-system`。
- `login.html` 删除无引用的 `#login-panel` id。

## 5. 迁移 v1.77

```
[v1.77] 迁移前数据库副本: data/backups/manual/pre-v1.77-<stamp>.db
[v1.77] 已删除冗余列: snapshots.module_versions_json, snapshots.user_id, kb_items.user_id
[v1.77] 数据库升级完成（精简快照/知识库冗余列）
```

- 触发条件：上述 3 列任一存在。幂等：第二次启动无 `[v1.77]` 日志。
- **安全护栏**：删除前校验 `layers` 是否与正文一一对应、`user_id` 是否与项目所有者一致、是否存在孤儿记录；任一异常则打印 `[v1.77] 跳过冗余列精简（…）` 并**不删列**，服务继续运行。
- 表数不变（**7** 张，仅删 3 列）；业务数据量不变（users 2 / projects 11 / kb_items 45 / snapshots 15；companies 4，较 v1.76 备份少 1 个空公司，见 QA 报告说明）。

## 6. 升级步骤

```powershell
# 1. 备份（也可依赖迁移内自动落盘）
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
Copy-Item data\newrock.db "data\backups\manual\manual-pre-v1.77-$stamp.db"
# 2. 停服并重启（内置 EADDRINUSE 自动清理旧 PID）
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
autostart\start-newrock-silent.vbs
# 3. 验证
curl http://127.0.0.1:3100/api/health   # 1.77.0 / db_ok
```

## 7. 回滚

停服 → 用 `data/backups/manual/manual-pre-v1.77-*.db`（或迁移自动生成的 `pre-v1.77-*.db`）覆盖 `data/newrock.db`（删 `-wal`/`-shm`）→ `git checkout c53adb8` → 重启。

## 8. 验证结果

见 `QA_REPORT_v1.77.md`：冒烟 **120/120**、DOM **119/119**、事件 **54**、文案白名单外 **0**、隔离库迁移 **13/13** 且两遍幂等、路由 **31**、表 **7**（列数 -3）。