# v1.79.0 QA 报告（精简批次 12）

> 执行日期：2026-12-03 ｜ 环境：Windows / Node 24.21 / 隔离端口 3101、3103 ｜ 生产 3100 **未触碰** ｜ 代码状态：本地通过，未 push。

## 1. 变更验证范围

| 需求 | 验收点 | 结果 |
|---|---|---|
| Tab 文案 | 「📝 Prompt编辑」出现在 Tab 与卡片标题；页面不再出现「提示词编辑」 | 通过 |
| Tab 顺序 | DOM 顺序为 `edit → snapshot → kb`；点击/显隐/动画正常 | 通过（DOM 断言） |
| 等价精简 | 接口 31、表 7、依赖 5、`!important` 134 不变；主流程回归全绿 | 通过 |

## 2. 静态检查

| 检查 | 命令 | 结果 |
|---|---|---|
| 服务端语法 | `node --check server.js` | exit 0 |
| 内联脚本语法 | `node .qa-test/check-html.mjs` | 2 段，errors **0** |
| 文案守卫 | `node scripts/qa-wording.mjs` | 快照 28 行 / 父级 9 行，白名单外 **0 / 0** |
| 事件清单 | `node scripts/qa-button-inventory.mjs` | **54** 个，全部已定义 |
| 死标识 grep | 见 §5 | 全部归零 |

## 3. 功能回归

| 套件 | 命令 | 结果 |
|---|---|---|
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` | **120/120**（版本断言读 package.json，自动识别 1.79.0） |
| 页面 DOM | `.qa-test\run-dom.ps1` | **119/119**（首次因 `.qa-test/data` 残留固定测试账号失败 1 项；删除隔离测试库后重跑全绿，与代码无关） |
| 升级自检 | 隔离 3103 + v1.78 生产库快照 | `quick-v179` **14/14 ×2** |
| 启动日志 | 隔离 3103 | 路由 **31**；仅 `[v5]` / `[v1.63]` / `[v1.72]`，无 v1.73–v1.79 迁移 |

DOM 覆盖：三 Tab 切换与顺序、创建项目/客户四种路径、知识库搜索/导入/编辑/删除、提交记录预览/复制/下载/Diff/回滚/备注/删除、项目与公司置顶、克隆、账号、备份、快捷键、Esc 分层、无未捕获 JS 异常。

## 4. 精简等价比对

| 指标 | v1.78 | v1.79 | 说明 |
|---|---:|---:|---|
| `public/index.html` 行数 | 3540 | **3338** | −202 |
| CSS 声明数 | 1268 | **1253** | −15（零引用变量） |
| CSS 变量定义 | 42 | **27** | 无未定义/未引用 |
| `!important` | 134 | **134** | 未动覆盖层 |
| 显式 `window.xxx = xxx` | 68 | **0** | 顶层函数仍可直接调用 |
| `server.js` 行数 | 1592 | **1593** | 仅头部说明/版本 |

## 5. 死标识与引用复核

以下 grep 均为 **0**：

`closeAllSnapshotDownloadMenus`、`getEditorLayerValues`、`EDITOR_LAYERS`、`currentTab`、`data-active-tab`、`canEditRemark`、`var(--text-primary)`、`--readonly-tint`、`--shadow-card`、`--sidebar-bg`、`--ui-primary-hover`。

保留项：
- `window.onload = fetchData`、`window.__portalGlobalBound`。
- `type === 'company'` 仅剩左侧菜单与 `openEditModal` 两处真实分支；创建弹窗内已无该分支。

## 6. 数据与接口

- 未执行任何生产库写入；升级自检使用 `.qa-test/data-v179` 的 v1.78 库副本（已清理）。
- 路由 31、表 7、依赖 5；无迁移、无接口契约变化。
- `.vault-key` 未读写。

## 7. 未做 / 已知

- 未部署 3100、未 push。
- 未做真实浏览器像素比对；本批无布局类 CSS 改动，仅变量清理与文案/顺序调整。
- DOM 回归首次失败是测试库残留（固定账号已存在），运行器未自动清库；本次已删除 `.qa-test/data` 后重跑。
