# QA 报告 · v1.67.1（提交记录列宽修复）

> 生成：2026-11-28｜环境：Windows + Node 24 + jsdom（3101 + mock LLM）+ Edge headless CDP 像素实测｜无表结构变更

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **150 / 150 通过** |
| 页面全按钮回归 `.qa-test\run-dom.ps1` | **145 / 145 通过** |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **108** |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条** |
| 真实浏览器布局实测（Edge headless CDP） | 列宽 **40 / 630 / 148 / 190**；无横向滚动；三按钮完整；无未捕获 JS 异常 |
| API 路由 | **84 条**（无变更） |

## 二、布局实测数据（1366×900，全新 QA 库 + 3 条提交记录）

- 表格容器：`clientWidth = scrollWidth = 1008` → **无横向滚动**；页面 `documentElement.scrollWidth = 1366 = viewport`。
- 表头列宽：40 / 630 / 148 / 190（`table-layout: fixed` 与容器宽度解耦）。
- 操作列：`190px`，内容区 `166px`；三按钮 `[预览 55.81][下载 ▾ 51.34][复制 36]` + 4px 间距 = 151.15px，右边界 1301 ≤ 内容区右边界 1301（`padding-right:16px` 生效）。
- 长备注（54 字）行：备注列省略号截断，操作列按钮位置与短备注行完全一致 → **备注长度不影响按钮布局**。
- 生成时间文本 `2026/11/28 12:43:34` 在 148px - 12px 左内边距下完整显示，无截断。
- 截图：`.qa-test/snapshot-width-v1671.png`（不入库）。

## 三、备注

- 本机在 **danger-full-access** 策略下 Edge headless 可正常启动（此前受限沙箱下 mojo 管道被拒）；测量脚本 `.qa-test/measure-snapshot.mjs`（不入库）。
- 回归基线未变化：v1.67.1 只改 CSS，四道测试与 v1.67.0 数字一致。
