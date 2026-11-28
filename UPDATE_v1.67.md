# 升级说明 v1.66.0 → v1.67.0

> 生成：2026-11-28｜适用：`D:\prompt-studio`｜无表结构变更

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.66.0` → **`1.67.0`**（`server.js` `APP_VERSION`、`package.json`） |
| 定位 | 产品做减法：移除「智能体评测」板块，导航收敛为 **三大 Tab** |
| 路由 | 仍 **84 条**（无新增 / 删除；评测接口保留兼容） |
| 数据库 | **无 Schema 变更**；`eval_runs` 表与 `snapshots.eval_pass/eval_score` 保留兼容 |
| 依赖 | 无新增 / 无升级 |

## 二、前端变更（`public/index.html`）

1. **删除评测 Tab 与整张卡片**：多轮对话模拟器、AI 生成测试用例、一键回归、最近评测历史、评测用例导出、「填入对话」按钮全部移除。
2. **删除配套 CSS / JS**：`chat-*` / `gen-q-*` / `eval-*` / `regression` / `test-progress` 样式与聊天、出题、回归、Bad Case 报告、localStorage 用例持久化、`exportEval` 逻辑；`public/index.html` 由 7246 行降为 **6398 行**。
3. **提交记录**：移除「评测状态」列（表头 5 列 → 4 列）；勾选、全选、批量下载不再要求 `eval_pass === 1`，单条「下载 ▾」不再被禁用（所有提交记录均可下载）。
4. **系统管理 → 功能权限**：功能组由 4 个降为 3 个（提示词编辑 / 知识库 / 提交记录），角色矩阵与个人覆盖不再渲染评测项。
5. **Tab 与门禁**：`switchTab`、`applyFeatureGate`、Tab 列表同步为 `edit / kb / snapshot`；Diff 功能改为复用保留下来的 `getCurrentLayers()`。

## 三、服务端变更（`server.js`）

- `FEATURE_DEFS` / `FEATURE_ROUTE_RULES` / `DEFAULT_FEATURE_MATRIX` 移除 `eval` 功能组；旧 `feature_matrix`、`users.feature_overrides` 中的 `eval` 键读入时静默忽略。
- `GET /api/gate/export`：删除「未通过评测则 403」门禁；`.md` / `.txt` 导出头去掉「评测得分」/ `EVAL_SCORE` 字段。
- **兼容保留**：`POST /api/eval/run`、`/api/eval/generate_questions`、`POST|GET /api/eval/runs`、`GET /api/eval/export`、`POST /api/chat/reply` 与 `eval_runs` 表不动；提交仍写死 `eval_pass=1 / eval_score=5.0`，并继续尝试关联同版历史 `eval_run_id`。
- `APP_VERSION` 更新为 `1.67.0`。

## 四、升级步骤

1. 本版无库变更，可按需先「立即备份」（备份策略不变：每日 10:00 / 保留 7 份 / 启动前快照关闭）。
2. 重启 3100：`cmd /c "netstat -ano | findstr :3100"` 找 PID → `Stop-Process -Id <PID> -Force` → **用户在本机双击** `autostart/start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.67.0`。
3. 浏览器 **Ctrl+F5** 强制刷新（`index.html` 本次有大量删除，旧缓存会继续显示评测 Tab）。
4. 登录后确认：顶部只剩「提示词编辑 / 知识库 / 提交记录」三个 Tab；提交记录表格没有「评测状态」列。

## 五、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **150 / 150**（评测后端兼容用例仍全部通过）
- `.qa-test\run-dom.ps1` → **145 / 145**（原 146：移除 5 条评测断言、新增 4 条「评测已移除」断言）
- `node scripts/qa-button-inventory.mjs` → **108**（原 113；移除 5 个内联事件处理函数）
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**（含「快照」44 条，均属备份域/历史文案）
- `node --check server.js` 与 `index.html` 内联脚本语法检查通过

## 六、行为变化与回滚

- **用户可见**：评测入口消失；所有提交记录均可下载（旧版中 `eval_pass !== 1` 的记录会被前端禁用，后端导出 403）。
- **回滚**：`git revert` 本版提交即可恢复评测 UI 与门禁；无数据迁移，`eval_runs` 与快照字段未动。
- v1.67 之后产生的提交不再关联新评测（已无评测运行），历史提交的 `eval_run_id` 仍可读。

## 七、注意事项

1. **评测板块移除是产品决定**，不要恢复评测 Tab / 对话模拟器 / 回归 / 评测导出 UI；后端接口仅为兼容。
2. **不要 DROP** `eval_runs` 表或 `snapshots.eval_pass/eval_score` 列（历史数据与全量备份兼容依赖）。
3. 本机 DSH 沙箱会杀掉命令结束时仍存活的子进程，**生产实例必须由用户双击 vbs 启动**；agent 只能用后台作业临时托管。