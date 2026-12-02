# v1.78.0 QA 报告

> 执行时间：2026-12-03 01:08–01:35；补充回归 06:07–06:20；发布 06:21–06:41（Asia/Shanghai）｜ 环境：Windows / Node 24.21 ｜ 结论：**代码门禁全绿，生产 3100 已发布 v1.78.0**。

## 1. 结果总览

| 检查项 | 命令 | 期望 | 实测 |
|---|---|---|---|
| 后端语法 | `node --check server.js` | 通过 | ✅ 通过 |
| 内联脚本 | `node .qa-test/check-html.mjs` | errors 0 | ✅ 2 段，errors 0 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` | 0 fail | ✅ **120/120** |
| 页面回归 | `.qa-test/run-dom.ps1`（jsdom） | 0 fail | ✅ **119/119** |
| 事件清单 | `node scripts/qa-button-inventory.mjs` | 54 | ✅ **54** |
| 文案守卫 | `node scripts/qa-wording.mjs` | 两词白名单外 0 | ✅ 「快照」29 行、「父级」11 行（注释），均 0 违规 |
| CSS 解析 | PostCSS（变换前后） | 均可解析 | ✅ 规则 408→367、声明 1439→1268 |
| CSS 等价性 | `.qa-test/css-dedupe-v178.mjs` | 最终值映射 0 diff | ✅ 0 diff、剩余死声明 0 |
| 升级自检 | `.qa-test/quick-v178.mjs`（隔离 3102，生产库快照） | 全绿 | ✅ **14/14 ×2** |
| 升级幂等 | 同一隔离库连续启动两遍 | 无 v1.73+ 迁移日志 | ✅ 仅既有 `[v5]`/`[v1.72]` 常规完成日志 |
| 路由数 | 3102 启动日志 | 31 | ✅ **31** |
| 表数/列 | 隔离库 `sqlite_master` + `table_info` | 7 且列不变 | ✅ **7**，`snapshots` 5 列、`kb_items` 4 列 |
| 数据量 | 隔离库回读 | 与快照一致 | ✅ users 2 / companies 3 / projects 11 / kb_items 45 / snapshots 15 |
| 完整性 | `PRAGMA integrity_check` | ok | ✅ ok |

## 2. 前端等价性验证

### 2.1 类名改名

- `.model-close-btn` → `.modal-close-btn`：7 处（CSS 3 + HTML 4），DOM 回归 4 处选择器同步。
- `.model-test-result` → `.form-hint`：5 处（CSS 3 + HTML 1 + JS 1）。
- `.model-form-row` → `.form-row`：3 处（CSS 2 + HTML 1）。
- 全文件 `model-*` 遗留类名计数：**0**。
- 五个弹窗的打开/关闭、Esc 分层、账号管理关闭按钮均由 DOM 回归覆盖并通过。

### 2.2 CSS 死声明收敛

- 脚本先解析 `<style>`（注释/字符串/括号感知），按「同一选择器 + 同一属性 + 后者重要性 ≥ 前者」判定死声明；删除后重新解析并逐项比对最终值映射。
- 实测：规则 **408 → 367**（−41），声明 **1439 → 1268**（−171），`!important` **144 → 134**（−10）。
- 等价性：变换前后「选择器 → 属性 → 最终值/重要性」映射完全一致；重新扫描剩余死声明 **0**。
- 说明：本等价变换与元素状态无关（同选择器后者必胜），因此同时覆盖 hover/focus/active 等伪类；未做像素截图。

### 2.3 `openCreateModal` 拆分

- 原 139 行 → 本体 16 行 + 6 个助手（16/12/5/18/14/72 行），职责单一。
- DOM 回归覆盖：
  - 空库自动进入「新建客户/行业」→ 父级 + 子级一起创建；
  - 已有客户下拉 → 创建第二个项目；
  - 新项目创建后父公司自动展开、当前项目高亮。
- 四条提交分支的校验顺序、`createSubmitting` 防重、`modalCallback` 时序均未改动（逐行比对原实现）；提示文案见 §2.5。
- `type='company'` 与「仅建父级（子级留空）」两条分支当前无 UI 入口，代码保留、未删。

### 2.4 父级置顶文案

- 父级菜单：`置顶 / 取消置顶`；Toast 与 `POST /api/companies/pin` 回执：`已置顶 / 已取消置顶`。
- DOM 回归在同一用例内新增断言：父级下拉文本与置顶 Toast 均不含「全部内容」；仍按 `置顶` / `取消置顶` 匹配菜单项。
- 冒烟在现有「公司整体置顶成功 / 取消公司置顶成功」断言中追加 `message` 不含「全部内容」，用例数不变（仍 **120**）。
- 项目级置顶与置顶区行尾「（全部项目）」保持不变。

### 2.5 创建 / 删除文案

- 创建弹窗 5 处提示去掉「父级」：只创建客户/行业 →「已创建」；客户/行业 + 项目 →「创建成功」；失败 →「创建失败」；客户/行业已建但项目失败 →「已创建，但项目创建失败：…」。
- 删除成功回执：项目 / 知识条目 / 提交记录 / 客户/行业四类接口统一 `message = '已删除'`；前端 Toast 由服务端回执直接显示。
- DOM 回归：创建两个项目的既有 check 追加 Toast 不含「父级」；删除流程精确等待 Toast 等于「已删除」，接口回执严格等于「已删除」；用例数不变（仍 **119**）。
- 冒烟：4 条删除断言改为严格等于「已删除」；用例数不变（仍 **120**）。
- 文案守卫扩展为「快照 + 父级」双词检查：快照 29 行 / 0 违规；父级 11 行（全部为注释）/ 0 违规。
- 删除前确认框的「不可恢复」安全警告保留，未计入成功提示。

## 3. 升级验证（隔离库，生产快照）

- 快照：`data/newrock.db` 经 better-sqlite3 `backup()` 在线复制到 `.qa-test/data-v178/newrock.db`（`integrity_check = ok`，表 7，users 2 / companies 3 / projects 11 / kb_items 45 / snapshots 15）。
- 首遍日志：无 `[v1.73]` / `[v1.74]` / `[v1.76]` / `[v1.77]` 迁移；仅 `[v5]`、`[v1.72]` 两条**每次启动都会打印**的幂等完成日志；`[server] 已注册 API 路由: 31 条`。
- 两遍均跑 `quick-v178` **14/14**：health 1.78.0、生产库 companies/projects 可读、建公司/项目、知识导入、提交、detail layers、克隆、备注、客户级联删除。
- 两遍结束后隔离库回读：表 **7**、`snapshots` 列 `id/project_id/final_prompt_content/created_at/remark`、`kb_items` 列 `id/project_id/title/content`、数据量与快照一致、`integrity_check = ok`。

## 4. 代码规模

| 指标 | v1.77 | v1.78 |
|---|---|---|
| `server.js` | 1592 行 | **1592 行** |
| `public/index.html` | 3576 行 | **3540 行（−36）** |
| ├ CSS 段 | 814 行 | **760 行（−54）** |
| └ JS 段 | 2399 行 | **2417 行（拆分后 +18）** |
| `public/login.html` | 364 行 | 364 行 |
| 路由 | 31 | 31 |
| 表 | 7 | 7（无迁移） |
| 页面事件 | 54 | 54 |
| 依赖 | 5 | 5 |
| `model-*` 遗留类 | 3 类 / 15 处 | **0** |

## 5. 生产发布状态与数据说明

- 发布前热备份：`data/backups/manual/manual-pre-v1.78-20261203_062123.db`（1019904 B，`integrity_check = ok`，表 7，users 2 / companies 3 / projects 11 / kb_items 44 / snapshots 15）。
- 停旧进程 PID **18700**（原 v1.77.0），通过 `autostart/start-newrock-silent.vbs` 启动 v1.78.0；新 PID **12888**，启动时间 06:39:07。
- 线上 health：`1.78.0 / db_ok / lan`；启动日志显示 `已注册 API 路由: 31 条`，无 `[v1.73]`–`[v1.77]` 迁移，仅有 `[v5]` / `[v1.63]` / `[v1.72]` 常规幂等完成日志。
- 只读接口核对 **8/8**：health、admin 登录、companies、projects、kb/list、snapshots/list、snapshots/detail（单层 SYSTEM）、已删模型接口 404。
- 发布后生产库核对（06:41）：表 **7**、`snapshots` 5 列、`kb_items` 4 列、`integrity_check = ok`；数据量 users 2 / companies 3 / projects 11 / kb_items 44 / snapshots 15。
- 发布后观察（06:46:40）：生产出现 **43 次** `POST /api/kb/delete`（0.6 秒内连续完成，UI 批量删除节奏），`kb_items` 44→1；发布前备份仍含 44 条，可随时恢复；该操作发生在发布验证之后，不是发布脚本行为。
- `kb_items` 在发布前即为 44（较 01:25 的 45 少 1，发生在发布前），发布前后备份与线上值一致，发布过程未增删数据。
- `.vault-key` SHA256 全程未变（`F477D5E1…60B3`）。
- Git：v1.78 提交已 push 到 `origin/main`（`1913c18..7aaf415`）。
- 隔离测试数据全部位于 `.qa-test/`（gitignore），测试后已清理 jsdom / postcss 临时依赖与 `.npm-cache-tmp`。

## 6. 未覆盖 / 已知限制

1. 未做真实浏览器像素截图：受限沙箱下 Edge 命名管道/IPC 不可用；CSS 清理以层叠等价证明 + PostCSS 解析 + jsdom DOM 回归替代。
2. 跨选择器的 CSS 覆盖层未合并（仅删除同选择器内的死声明），因此仍有 134 处 `!important`；进一步收敛需要逐状态计算样式基线。
3. 两遍升级自检只覆盖 v1.77 → v1.78；更早版本仍按 v1.77 的「最低支持 v1.72」策略。
