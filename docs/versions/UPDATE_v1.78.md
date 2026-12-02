# v1.78.0 升级说明（前端整洁批次 11）

> 发布日期：2026-12-03 ｜ 上一版本：v1.77.0 ｜ **无数据库迁移**（表仍 7 张、列不变）｜ 无接口/依赖变化 ｜ 功能与数据零变化；仅父级置顶文案微调。

## 1. 一句话

在不改变任何功能、接口与数据的前提下收敛前端：3 个历史遗留的共享类名去掉 `model` 前缀，按层叠规则删除 171 条永远不会生效的 CSS 死声明（41 条规则被清空），并把 139 行的 `openCreateModal` 拆成 7 个单一职责助手。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| 界面 / 交互 | 除父级置顶文案外**无变化**（三 Tab、菜单 4 项、五个弹窗、快捷键与 Esc 分层全部保持） |
| 父级置顶 | 菜单改为「置顶 / 取消置顶」，Toast 与接口回执改为「已置顶 / 已取消置顶」，**不再出现「全部内容」** |
| 接口 | **31 条路由不变**，请求/响应结构不变 |
| 数据 | **无迁移**；表 **7** 张、列不变；从 v1.77 库启动无 `[v1.78]` 日志 |
| 版本 | `1.78.0`（health / banner / package.json 三处一致） |

## 3. 前端变化（public/index.html 3576 → 3540 行）

### 3.1 共享类名去 `model` 化

| 旧类名 | 新类名 | 出现处 |
|---|---|---|
| `.model-close-btn` | `.modal-close-btn` | 4 个弹窗关闭按钮 + CSS 3 处（含组合选择器） |
| `.model-test-result` | `.form-hint` | 知识条编辑错误提示（HTML + JS + CSS） |
| `.model-form-row` | `.form-row` | 账号弹窗表单行（HTML + CSS） |

- 全文件 `model-*` 遗留类名已清零；DOM 回归脚本中的 4 处选择器同步更新。
- 未改名的共享类 `model` 前缀不存在了，后续新增弹窗可直接复用 `.modal-close-btn` / `.form-hint` / `.form-row`。

### 3.2 CSS 死声明等价收敛

- 判定规则：**同一选择器**后出现的**同名属性**声明在层叠中必然胜出（`!important` 另行比较重要性）；因此被其后同名声明覆盖的声明，对任何元素、任何交互状态都不可能是最终胜出值。
- 结果：删除 **171 条**死声明，**41 条**规则被完全清空并移除；`!important` **144 → 134**。
- 校验：PostCSS 解析前后均通过（规则 408→367、声明 1439→1268）；变换前后「选择器 → 属性 → 最终值/重要性」映射逐项一致（0 diff），重复检查后剩余死声明 0。
- 跨选择器的覆盖层（如 V3.0 FINAL / ULTIMATE 对基础样式的重写）**保持原样**，不做跨位置合并，避免依赖采样状态的计算样式回归。

### 3.3 `openCreateModal` 拆分

原 139 行单函数拆为 7 个助手，`openCreateModal` 本体 16 行：

| 函数 | 行数 | 职责 |
|---|---|---|
| `getCreateModalEls` | 16 | 统一获取单例弹窗 DOM 引用 |
| `syncCreateParentMode` | 12 | 同步「新建客户/行业」模式的显示/禁用/按钮/placeholder |
| `setCreateParentMode` | 5 | 切换模式并同步 |
| `resetCreateModal` | 18 | 重置标题、消息、输入框、客户选择区 |
| `initCreateProjectCompany` | 14 | 填充客户下拉；无客户时自动进入新建模式 |
| `submitCreateModal` | 72 | 公司 / 项目 / 父级+项目 / 仅父级 四条提交分支与校验 |
| `openCreateModal` | 16 | 串起上述步骤并绑定 `modalCallback` |

四条提交路径的 toast 文案、校验顺序、`createSubmitting` 防重、`modalCallback` 时序均保持不变。

### 3.4 父级置顶文案

- 客户/行业（父级）的置顶菜单：`置顶（全部内容）` / `取消置顶（全部内容）` → **`置顶` / `取消置顶`**。
- Toast 与 `POST /api/companies/pin` 的 `message`：`已按公司置顶全部内容` / `已取消公司置顶` → **`已置顶` / `已取消置顶`**。
- 项目级置顶文案不变；置顶区父级行尾的「（全部项目）」保留（它准确说明该父级下全部项目，不是被投诉的「全部内容」）。

## 4. 后端 / 数据

- `server.js` **1592 行不变**，仅 `APP_VERSION` 改为 `1.78.0`；无新增/删除路由（31 条）。
- 无迁移代码、无表/列变化；升级自 v1.77 库连续启动两遍均无 `[v1.73]`–`[v1.77]` 迁移日志，数据量回读一致。
- 依赖仍为 5 个（bcryptjs / better-sqlite3 / dotenv / express / express-session）。

## 5. 回归结果

见 `QA_REPORT_v1.78.md`：冒烟 **120/120**、DOM **119/119**、事件 **54**、文案白名单外 **0**、隔离库升级自检 **14/14 ×2**、路由 **31**、表 **7**、PostCSS 等价校验 **0 diff**。

## 6. 升级步骤

```powershell
# 建议先手动备份（本版无迁移，不强制）
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
Copy-Item data\newrock.db "data\backups\manual\manual-pre-v1.78-$stamp.db"
# 停服并重启（内置 EADDRINUSE 自动清理旧 PID）
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
autostart\start-newrock-silent.vbs
# 验证
curl http://127.0.0.1:3100/api/health   # 1.78.0 / db_ok
```

## 7. 回滚

本版无数据变更，回滚只需停服 → `git checkout 1913c18`（v1.77.0）→ 重启；无需还原数据库。

## 8. 本批未做

- 跨选择器的 CSS 覆盖层合并（需逐状态计算样式/像素基线，留待有真实浏览器比对条件时再做）。
- 其余 134 处 `!important` 的清理（多数用于覆盖 `renderTree` 生成的内联样式，删除需逐条验证）。
- 保留 `type='company'` 独立建公司的入口（当前无调用方，但属行为面，未在本批删除）。
