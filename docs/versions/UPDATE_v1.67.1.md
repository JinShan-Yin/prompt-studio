# 升级说明 v1.67.0 → v1.67.1

> 生成：2026-11-28｜适用：`D:\prompt-studio`｜纯前端 CSS 小修，无接口 / 表结构 / 依赖变更

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.67.0` → **`1.67.1`**（`server.js` `APP_VERSION`、`package.json`） |
| 定位 | 修复 v1.67.0 删「评测状态」列后遗留的提交记录表格列宽问题 |
| 路由 | 仍 **84 条**（无新增 / 删除） |
| 数据库 | **无 Schema 变更** |
| 依赖 | 无新增 / 无升级 |

## 二、问题

v1.67.0 提交记录表格由 5 列降为 4 列（勾选 / 版本备注 / 生成时间 / 操作），但 `table.snapshot-table` 仍保留 5 列时代的列宽规则：

- 生成时间列 `170px`、操作列 `130px; text-align:center`，两条 `nth-child(5)`（230px）规则已无对应单元格但仍占位；
- 生成时间未左移，操作列过窄，右侧「预览 / 下载 ▾ / 复制」三按钮被压、贴边甚至遮挡。

## 三、修复（`public/index.html` 5 行 CSS）

| 列 | 修改前 | 修改后 |
|---|---|---|
| 第 3 列 生成时间 | `170px; text-align:left` | `148px; text-align:left; padding-left:12px; white-space:nowrap` |
| 第 4 列 操作（表头 + 单元格） | `130px; text-align:center` | `190px; text-align:right; padding-right:16px`（表头 `padding-right:22px`） |
| `nth-child(5)` 两条规则 | `230px` | 删除 |

位移恒为 (148+190)−(170+130)=**38px ≈ 1cm**；`table-layout: fixed` 下与容器宽度无关，不引入横向滚动。

## 四、升级步骤

1. 本版无库变更、无后端逻辑变更；**只需浏览器 Ctrl+F5 强制刷新**即可生效（`index.html` 是静态文件）。
2. `APP_VERSION` / `package.json` 已升到 `1.67.1`；如需 `/api/health` 同步版本号，按老流程重启 3100（netstat 找 PID → `Stop-Process` → **用户双击** `autostart\start-newrock-silent.vbs`）。
3. 验收：提交记录表格「生成时间」列左移约 1cm；右侧三按钮完整、无横向滚动条。

## 五、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **150 / 150**
- `.qa-test\run-dom.ps1` → **145 / 145**
- `node scripts/qa-button-inventory.mjs` → **108**
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**
- 真实 Edge headless（CDP，1366×900，全新 QA 库）：实测列宽 40 / 630 / 148 / 190，表格容器 `scrollWidth == clientWidth`（无横向滚动），三按钮右边界均落在操作列 16px 安全边距内。
