# v1.79.0 升级说明（精简批次 12）

> 发布日期：2026-12-03 ｜ 上一版本：v1.78.0 ｜ **无数据库迁移**（表仍 7 张、列不变）｜ 无接口/依赖变化 ｜ 功能与数据零变化；仅两处界面文案/顺序调整 ｜ 发布状态：**生产 3100 已运行 v1.79.0**（2026-12-03 08:00 重启）。

## 1. 一句话

按需求把 Tab「📝 提示词编辑」改为「📝 Prompt编辑」，并把「🕒 提交记录」与「📚 知识库管理」的 Tab 顺序互换；同时在不改接口/数据/交互行为的前提下，对 `public/index.html` 做一轮可证明等价的瘦身：**3540 → 3338 行（−202）**，删除死代码、重复样板、只写状态与 15 个零引用 CSS 变量。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| Tab 1 | 文案 `📝 提示词编辑` → **`📝 Prompt编辑`**；卡片标题同步 |
| Tab 顺序 | `编辑 / 知识库管理 / 提交记录` → **`编辑 / 提交记录 / 知识库管理`** |
| 其余交互 | **无变化**：默认仍停在编辑 Tab；选中项目强制回编辑；三 Tab 显隐、动画、快捷键、Esc 分层、五个弹窗全部保持 |
| 内容卡片 DOM | 保持原声明顺序（一次仅显示一张，按 `data-tab` 选择），不制造无意义位移 |
| 接口 | **31 条路由不变**，请求/响应结构不变 |
| 数据 | **无迁移**；表 **7** 张、列不变；从 v1.78 库启动无 `[v1.73]`–`[v1.79]` 迁移日志 |
| 版本 | `1.79.0`（health / banner / package.json / package-lock 一致） |

## 3. 前端精简（public/index.html 3540 → 3338 行）

### 3.1 删除死代码 / 死状态（等价依据）

| 删除项 | 依据 |
|---|---|
| `closeAllSnapshotDownloadMenus` | 无任何调用方；是 `closeAllPortalMenus` 的空别名 |
| `getEditorLayerValues` | 无任何调用方（Diff 使用 `getCurrentLayers`） |
| `currentTab`、`data-active-tab` | 只写不读；CSS/JS/测试均无读取点 |
| `canEditRemark = true` 分支 | 常量 true，false 分支不可达；输出字符串保持不变 |
| `openCreateModal` / `resetCreateModal` / `submitCreateModal` 的 `type='company'` 分支 | 两处调用均传 `'project'`；重命名公司走独立的 `openEditModal('company')`，未改动 |
| `toggleCompanyPin` 的 `/api/health` 版本探测 | 原地升级底线已是 v1.72，v1.63 之前的服务端不在支持范围；正常/失败 Toast 不变，少一次 health 请求 |

### 3.2 收敛单层编辑器遗留泛化

- 删除 `EDITOR_LAYERS = ['SYSTEM']` 与三处单元素 `forEach`，直接取 `val-system` / `mirror-system`。
- `refreshEditorLayoutAfterTabShow` 删除会被 `refreshAllEditorMirrors` 完整重算的前置循环。
- `selectProject` 合并「刷新 → 恢复草稿 → 再刷新 → 再 setTimeout」为「恢复草稿 → 一次刷新」；`switchTab('edit')` 已保留同一个 0ms 布局刷新。
- `switchTab` / `initTabsAndHeader` 的 Tab 显隐重复代码抽为 `applyTabState(tab)`。
- `generateSnapshot` 复用 `getCurrentLayers()`，删除重复的 layers 字面量。

### 3.3 去重复样板

- 新增 `postJson(url, payload)`，替换 **17 处** `safeFetchJson(..., {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(...)})`；知识库导入仍用 `fetchJsonStrict`（需要抛错语义）。
- 删除 **68 行**显式 `window.xxx = xxx` 导出（66 行普通函数导出 + 上述 2 个死 helper 的导出）。依据：页面是普通 `<script>`、无 IIFE/模块包裹，顶层 `function` 声明本身就是 window 属性；现有 DOM 回归长期通过未显式导出的 `w.closeAllPortalMenus()` 已实证。保留 `window.onload` 与 `window.__portalGlobalBound`。
- 删除三处 `#modal-input` 的 `type='text'` 复位与「API Key 密码框」陈旧注释；输入框在 HTML 中本就是 `type="text"`，全文件已无 password 赋值。

### 3.4 清死 CSS / 陈旧文案

- 删除 15 个零引用 CSS 变量（全文件含 inline style/JS 均无 `var()` 引用）：`--readonly-tint`、`--primary-soft`、`--primary-check`、`--success-light`、`--danger-border`、`--danger-light`、`--warning`、`--warning-strong`、`--sidebar-*`（5 个）、`--shadow-card`、`--ui-primary-hover`。
- `.sys-menu-item` 的 `var(--text-primary)`（从未定义）改为 `var(--text-main)`，与当前继承值一致。
- 更新模型配置/公共只读/模板等已删功能的陈旧注释；克隆弹窗去掉已不成立的「公共参考项目同样可以克隆」。
- CSS 声明 **1268 → 1253**（−15），规则数不变，`!important` 仍 **134**。

## 4. 后端 / 数据

- `server.js` 仅改文件头说明与 `APP_VERSION`（1592 → 1593 行）；无路由、无 SQL、无迁移变化。
- 依赖仍 5 个；服务端出站请求仍 0。
- 无表/列变更；v1.78 生产库快照连续启动两遍均只有 `[v5]` / `[v1.63]` / `[v1.72]` 常规完成日志。

## 5. 回归结果

见 `QA_REPORT_v1.79.md`：冒烟 **120/120**、DOM **119/119**、事件 **54**、文案守卫 **0 违规**、升级自检 **14/14 ×2**、路由 **31**、表 **7**、依赖 **5**、`!important` **134**。生产发布后只读核对 **8/8**，DB integrity **ok**，数据量与发布前一致。

## 6. 升级步骤

    # 本版无迁移；本次发布前已通过「立即备份」生成 auto-20261203_075941.db
    # 如需再次留档先手动「立即备份」
    # 停服并重启（内置 EADDRINUSE 自动清理旧 PID）
    netstat -ano | findstr :3100
    Stop-Process -Id <PID> -Force
    autostart\start-newrock-silent.vbs
    # 验证
    curl http://127.0.0.1:3100/api/health   # 1.79.0 / db_ok

## 7. 回滚

本版无数据变更，回滚只需停服 → `git checkout <v1.78 提交>` → 重启；无需还原数据库。

## 8. 本批未做

- 跨选择器 CSS 覆盖层合并与 134 处 `!important` 收敛（需真实浏览器逐状态计算样式基线）。
- 删除提交记录 Diff / 回滚（仍为文档化功能，DOM 回归直接调用）。
- `server.js` 结构性重构（本版只改头部与版本号）。
- 知识库历史数据恢复（另行确认）。
- Git push：本机 schannel 无可用凭据（`SEC_E_NO_CREDENTIALS`），3 个本地提交待推送；生产部署已完成。
