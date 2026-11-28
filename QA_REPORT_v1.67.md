# QA 报告 · v1.67.0（移除评测板块 → 三大 Tab）

> 生成：2026-11-28｜环境：Windows + Node 24 + jsdom（3101 + mock LLM）｜无表结构变更

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **150 / 150 通过**（评测兼容用例仍覆盖；临时目录 `data/tmp/smoke165-*`） |
| 页面全按钮回归 `.qa-test\run-dom.ps1`（jsdom + 3101 + mock LLM） | **145 / 145 通过** |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **108**（原 113；删 5 个评测相关内联事件） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条**（「快照」44 条均属备份域） |
| API 路由 | **84 条**（启动日志；无新增/删除） |
| 语法检查 | `node --check server.js` 通过；`index.html` 内联脚本 `new Function` 解析通过 |
| 变更规模 | `public/index.html` 7246 → 6398 行；`server.js` 约 5.3k → 5265 行；`package.json` 1.67.0 |

最终复跑：**2026-11-28 10:32** 全量执行：冒烟 150/150、DOM 145/145、事件 108、文案 0，四项全绿。

## 二、变更覆盖与验证

| 需求 | 实现 | 验证方式 |
|---|---|---|
| 删除评测 Tab / 卡片 | `index.html` 删除 Tab 按钮、`data-tab="eval"` 卡片、相关 CSS/JS | DOM 断言：无 `data-tab=eval` 按钮与卡片；三 Tab 文案正确；页面无未捕获 JS 异常 |
| 删除「评测状态」列 | 提交记录表头 5 → 4 列；行渲染去掉状态单元格 | DOM：提交记录列表/预览/备注编辑全部通过；`#snapshot-tbody` 不含「评测」 |
| 勾选/下载不再按评测过滤 | 全选、行勾选、下载 disabled 逻辑移除 | DOM：提交记录下载菜单、批量下载、批量删除用例通过 |
| 功能权限 3 组 | 服务端 `FEATURE_DEFS` 与前端矩阵/个人编辑同步移除评测 | DOM：功能权限面板加载、保存角色默认权限、个人功能权限保存通过 |
| 导出放行 | 删除 403 门禁与导出头评测分 | 冒烟「导出仍放行（未加门禁拦截）」通过 |
| 后端兼容层 | `/api/eval/*`、`/api/chat/reply`、`eval_runs` 保留 | 冒烟 5 条评测兼容用例（落库/L1/历史/关联/提交状态）全部通过 |

## 三、测试明细

- **冒烟 150/150**：新增 0、删除 0；评测接口用例保留用于验证兼容层，导出用例改为不再依赖成败状态。
- **DOM 145/145**：原 146；删除评测段 5 条断言（AI 出题、回归历史、多轮对话、清空对话、清除用例），新增 4 条（无评测 Tab、无评测卡片、仅三大 Tab、提交记录无评测列）。
- **事件清单 108**：移除 `clearChat`、`generateAdversarialQuestions`、`runRegressionTest`、`clearTestCases`、`sendChatMessage` 等内联事件；`toggleExportMenu` 保留（仅知识库导出）。
- **文案守卫**：`index.html` 与 `server.js` 中用户可见「快照」仍为 44 行，白名单外 0 条。
- **兼容性**：`getCurrentLayers` 从删除的聊天模块移至 Diff 工具区，Diff/回滚功能 DOM 用例通过。

## 四、遗留风险与后续

1. 本次为纯删除，未做真实浏览器像素级抽查；Ctrl+F5 后建议人工确认三 Tab 布局、提交记录表格列宽与批量下载菜单。
2. 评测兼容接口已无 UI 调用方，后续版本可评估彻底下线（需同步 `smoke-v1.65.mjs`、`API_REFERENCE.md` 与备份兼容说明）。
3. 生产实例当前仍是 v1.66.0，需用户按 `UPDATE_v1.67.md` 重启后才会显示新 UI。