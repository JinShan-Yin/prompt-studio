# NewRock AI Workbench · 移交记录（给新窗口）

> 生成时间：2026-11-28 17:5x（Asia/Shanghai，v1.70.0 更新）
> 工作区：`D:\prompt-studio`
> 交接对象：下一个接管本项目的 Agent 窗口
> 原则：**先读本文件 + `Readme.md` + DSH 工作区记忆；再动代码。**

---

## 0. 一句话现状

项目是 **NewRock AI Workbench v1.70.0**（轻量化批次 3 完成，生产 3100 已重启到 v1.69.0，待用户再重启执行 v1.70 DROP 迁移），单机 Node.js + Express 5 + SQLite，生产服务跑在 `http://127.0.0.1:3100`（LAN 模式）。V1.68.0 删除功能权限 / 项目只读授权 / 用量看板（8 路由、3 表、3 列）；V1.69.0 删除回收站，删除改为物理删除 + 级联（6 路由、12 软删列、4 索引、保留期与清理定时器），系统管理收敛为 2 Tab；V1.70.0 删除审计日志（1 路由 + `audit_logs` 表 + 3 索引 + 38 处写日志调用）与 15 条遗留接口，模型配置中心只保留 DeepSeek，删 4 个依赖、压缩 logo、归档历史冒烟。冒烟 **127/127** + 页面全按钮回归 **142/142**（事件处理函数 78 个）；路由 **54 条**。备份策略不变（每日 10:00 / 保留 7 份 / 启动前快照关闭）。

> **进程管理（2026-11-27 实测，务必看 §1-1）**：本机 DSH 沙箱会杀掉命令结束时仍存活的子进程——agent 用 `wscript` / `Start-Process` / `ShellExecute` 拉起的 node 都会在工具调用返回后被终止（曾在同一命令内 health 正常、下一次调用即掉线）。因此 **持久生产进程只能由用户在本机双击 `autostart/start-newrock-silent.vbs` 启动**；agent 可用后台作业临时托管（会话结束即停）。

---

## 1. 接手前必须知道的 6 件事

1. **生产服务不要随意重启**：3100 若以**管理员权限**运行，普通 shell 的 `taskkill` 会报「拒绝访问」；UAC 提权重启（`autostart\restart-newrock-elevated.bat` 或管理员 PowerShell 跑 `restart-newrock.ps1`）可用，但**提权 PowerShell 退出后其子进程可能被连带终止**（2026-11-26 20:27 实测如此），所以重启后必须复核 `/api/health`，掉线就重新拉起。**重启的正确顺序**（2026-11-26 21:46 实测）：只双击 `autostart\start-newrock-silent.vbs` **不会**替换已在跑的实例——旧进程占着 3100，新进程静默退出且 `logs/service.log` 不出现新 banner（曾因此「以为重启了」却仍是旧版本 70 分钟）。可靠做法：① `cmd /c "netstat -ano | findstr :3100"` 找监听 PID → `Stop-Process -Id <PID> -Force`；② 由**用户在本机双击** `autostart\start-newrock-silent.vbs`（或 `wscript.exe autostart\start-newrock-silent.vbs`，见下条限制）；③ 轮询 `/api/health` 确认版本变化。**2026-11-27 新限制**：agent 通过工具调用拉起的任何子进程（`wscript` / `Start-Process` / `ShellExecute` / `.NET Process.Start`）都会在命令返回后被沙箱终止，进程内 health 正常、下一次调用即掉线；因此 agent 只能起「后台作业」临时托管（会话结束即停），持久实例必须由用户双击启动。前端静态改动 Ctrl+F5；`server.js` 改动必须重启。日志写入 `logs/service.log` / `logs/restart-elevated.log`。
2. **生产库是 `data/newrock.db`**，禁止用于测试。V1.63.1 起**启动前快照默认关闭**；如需在结构迁移前备份，先手动「立即备份」，或临时设 `BACKUP_STARTUP_ENABLED=true`。
3. **QA 必须隔离**：端口 3101 + `NEWROCK_DATA_DIR=.qa-test/data`；测试结束停进程并清理。生产库当前为 4 用户、2 模型配置、2 公司、3 项目、43 知识条目、3 提交（未被本轮测试触碰）。
4. **Git**：本轮改动以 `git status -sb` 为准；提交前确认。**不要提交** `.env`、`data/`、`logs/`、`.session-headers.jsonl`、`.qa-test/`。
5. **浏览器自动化**：受限沙箱下 Edge 因命名管道/mojo 被拒而无法启动，常规回归用 jsdom DOM 级回归（见 §6）；`danger-full-access` 策略下 headless Edge 可用（v1.67.1 列宽像素实测即用 CDP）。
6. **评测已移除、门禁兼容**：`/api/snapshots/create` 仍写死 `eval_pass=1 / eval_score=5.0` 兼容历史数据；`/api/gate/export` 自 v1.67.0 起**移除评测校验**，一律放行且导出头不含评测分；评测板块前端已删除，后端接口仅兼容（见 §3.9）。

> 数据状态（2026-11-26 03:00）：生产已有真实业务数据（见上一行）；V1.64 改动前备份：`data/backups/manual/pre-v1.64-20261126_0245.db`（含 -wal/-shm）。

---

## 2. 版本与运行信息

| 项 | 值 |
|---|---|
| 版本 | `1.70.0`（package.json / 启动日志 / `/api/health`） |
| 入口 | `server.js`（3238 行，v1.70 删除 −954 行） |
| 前端 | `public/index.html`（4865 行，单文件原生 HTML/CSS/JS） |
| 数据库 | `data/newrock.db`（SQLite + WAL） |
| 主密钥 / 会话密钥 | `data/.vault-key` / `data/.session-secret` |
| 路由数 | **54 条** `/api` |
| 生产 URL | http://127.0.0.1:3100 |
| 冒烟 | `node scripts/smoke-v1.65.mjs`（**127 项**，临时目录，零依赖） |
| 页面回归 | `.qa-test\run-dom.ps1`（jsdom，**142 项**；依赖已装在 `.qa-test`，仓库依赖未变） |
| 事件清单 | `node scripts/qa-button-inventory.mjs`（**78** 个页面事件处理函数） |
| 文案守卫 | `node scripts/qa-wording.mjs`（白名单外不得出现「快照」） |

启动：

```powershell
cd D:\prompt-studio
npm start        # = node server.js
curl.exe -s http://127.0.0.1:3100/api/health
# 期望 version=1.70.0 / db_ok / mode=lan
```

> 不要改这两个「3000」：`EVAL_KB_MAX=3000`、关闭超时 `3000`。

---

## 3. V1.63 改了什么

### 3.1 顶部与编辑页（产品要求）

- 顶部 6 个入口合并为 1 个「系统管理」齿轮菜单：用户与权限 / 备份 / 审计日志（黑匣子）/ 快捷键面板 / 模型配置中心 / 退出登录；按角色显示条目。
- 删除「功能导航」下拉、顶部「导出/导入备份 JSON」快捷图标；备份能力保留在系统管理「备份与运维」tab。
- 删除「应用模板」「恢复初始模板」、模板应用弹窗与相关 JS/CSS；后端 `/api/templates*` 保留兼容。
- 新建项目弹窗：placeholder 统一「请输入项目名称（留空 = 仅创建公司或行业）」；「创建客户或行业」改为与「新增项目」相同的圆+ SVG 按钮。

### 3.2 后端功能

- **评测落库**：`POST/GET /api/eval/runs`，服务端重算 L1，记录用例/通过/L1 失败/平均分/提示词哈希；每项目保留 300 条；提交仅补 `eval_run_id` 关联，不改 1/5.0、不拦截导出。
- **只读授权**：新表 `read_grants`（客户级/项目级 × 用户/团队/所有团队），旧 `project_grants` 幂等迁入；`/api/projects/grants` 扩展并兼容旧入参。
- **回收站**：4 张业务表加 `deleted_at/deleted_by/deleted_batch`；`/api/recycle/{list,restore,purge}`；30 天保留期 + 启动/每日串行清理。
- **知识库**：`/api/kb/list` 分页 + 服务端搜索；`KB_MAX_FILE_MB`（默认 20）；413 JSON。
- **用量看板**：`llm_usage` 表 + `/api/admin/usage/summary`；模型配置新增输入/输出单价。
- **所有权移交**：`/api/projects/transfer` + candidates。
- **父级公司整体置顶**：`/api/companies/pin` + `company_pins`（每人一套）；置顶区以公司名义展示公司及旗下全部项目，普通树不重复；只读授权用户可置顶可见公司。
- **用户治理**：`/api/admin/users/role`；`/api/admin/users/delete` 支持 `force + data_mode`。
- **修复**：L1 中文数字误判、团管空团队越权、assign-team 隐式降级、删除孤儿数据、上传 413、AI 润色缺少 `stripCodeFence`、成本舍入、同路径 GET/POST 路由冲突。

### 3.3 数据迁移（幂等）

`eval_runs` 7 列；`companies/projects/kb_items/snapshots` 各 3 个软删列；`read_grants`、`llm_usage` 新表；`model_configs` 2 个单价列；6 个索引；`recycle_retention_days=30`。V1.63.1 无结构变更；启动前快照默认关闭，迁移前请手动备份或临时开启。

### 3.4 V1.63.1 备份策略

- 自动备份：**每日 10:00**（`BACKUP_AUTO_HOUR`）在线备份一次，保留 **7 份**（`BACKUP_AUTO_KEEP`）；删除了旧版「每次启动 60 秒后首次备份」。
- 启动前快照：**默认完全关闭**（`BACKUP_STARTUP_ENABLED=false`），启动时清理历史启动快照；临时开启时保留 3 份，只复制非空 WAL，不复制 `-shm`。
- 漏备份兜底：最近 auto 不存在或超过 24h，启动 5 分钟后补备一次，随后回到每日 10:00。
- 清理：`POST /api/admin/backups/prune`（超管，审计 Danger）；删 .db 同步删 `-wal/-shm`，启动自动清理孤儿边车。
- 备份面板显示总量/策略/下次自动时间，并新增「清理旧备份」按钮。

---

### 3.5 V1.64 运维与数据治理

- **回收站批量清理**：`POST /api/recycle/purge-batch`（单次上限 200，串行，逐条校验归属；上级级联后子记录计 skipped）；面板支持当前页全选、「彻底删除所选」、「按批次」。
- **保留期可视化**：`GET|POST /api/admin/recycle/settings`（读管理可见，写仅超管），7/15/30/60/90 天；改后下次自动清理生效；`POST /api/admin/recycle/prune` 立即清理过期（超管，Danger 审计）。
- **回收站列表**：新增 `batch/type_counts/total_all/next_purge_at/last_purge_at`。
- **用量 CSV**：`GET /api/admin/usage/export` 按日期×模型×用途×用户聚合，UTF-8 BOM + 合计行；权限同 summary。
- **用量阈值告警**：`GET|POST /api/admin/usage/settings`（日 token / 日成本，0=关闭，写仅超管）；summary 返回 `thresholds/alerts/today`；超阈值仅黄条提示，不阻断。
- **无结构变更**：只写 `app_settings`（`recycle_retention_days`、`usage_alert_daily_tokens`、`usage_alert_daily_cost`）；路由 78 → 83。
- 新增审计动作：`recycle_purge_batch`、`recycle_retention_update`、`recycle_prune`、`usage_export`、`usage_alert_update`。

### 3.6 V1.65 运维可用性与体验修复

- **审计日志分页/筛选**：`GET /api/admin/audit-logs` 支持 `page/page_size(=limit)/level/action/user_id/q/from/to`，返回 `total/has_more/summary{info,warn,danger}`；`from/to` 非法或倒置 → 400 `INVALID_RANGE`；`limit` 上限 1000 → 200；`audit_logs` 新增 3 个索引（此前无索引）；面板加日期/用户/关键词/每页条数/翻页，仅超管。
- **用量逐条明细导出**：`GET /api/admin/usage/export?mode=detail`，14 列（含项目/耗时/成本）+ 合计行 + BOM + CSV 注入防护；`max_rows` 默认 5 万，超限 400 `TOO_MANY_ROWS`（不静默截断）；`mode` 缺省或 `aggregate` 时聚合输出不变；抽出 `getModelPriceMap()` 复用。
- **提交记录备注可编辑**：`POST /api/snapshots/update-remark` `{id,remark}`（≤200 字，空串清除）；`requireSnapshotAccess` + `requireProjectWritable` 双层校验；审计 `snapshot_remark_update`（代管自动 Warn）；列表备注单元格点击即改，只读项目不渲染入口。
- **只读编辑器修复**：原只读样式给上层 textarea 加不透明底，把 mirror 文字整个盖住（正文不可见）；改为 10% 半透明 `--readonly-tint: rgba(15,23,42,0.10)` + 虚线边框，正文可见可复制。
- **首登慢修复**：`index.html` 去掉两条解析阻塞的 bootcdn 脚本，改用 `/vendor/marked.min.js`（9.1.6）与 `/vendor/purify.min.js`（3.0.6）；`AUTH_PUBLIC_STATIC_RE` 增加 `vendor/`；访问日志加 ISO 时间戳。
- **文案口径**：删除成功提示改为「已删除」，确认框改为「移入回收站（30 天内可恢复）」；用户可见文案统一「提交记录」；服务端 message/错误同步；新增 `scripts/qa-wording.mjs` 守卫（备份域「启动前快照」保留）。
- **数据库**：仅 3 个索引，无表/列变更，无新增 `app_settings`；路由 83 → 84。

### 3.7 V1.65.1 登录页改版 + 首页树默认收起（纯前端）

- **登录页**（`public/login.html` 重写）：品牌移到卡片之外：`logo.png`（44px）与「AI Workbench」同一行，`align-items: baseline` 使文字底部与 logo 内文字底部齐平，整组 `justify-content: center`（`mix-blend-mode: multiply` 去掉 logo 白底；文字 `#0c479b` 取 logo「时」字同色，字号 18px/700 按 logo 大写字母高度 0.2944H 换算；品牌文案去掉「NewRock」，公司名由 logo 承载）；**删除「登录 / 注册」胶囊标签组与灰底框**（`.tabs/.tab` 已不存在）；卡片只留 `#msg` + 表单，输入框改浅灰填充 + 占位符 + `.sr-only` label；注册改为底部文字链接 `#register-entry/#register-link`（自助注册关闭时隐藏并显示管理员提示），注册面板加 `#back-to-login`；页脚 `.brand-foot → .login-foot`（显示版本与访问模式）。**登录鉴权/校验/首登改密逻辑零改动。**
- **首页项目树**（`public/index.html`）：新增会话级 `expandedCompanyIds: Set`（内存、不落 localStorage），删除 `fetchData()` 里强制的 `open: true`；`renderTree` 四处读取点统一读 Set；`toggleCompany` 维护 Set；`fetchData` 清理已删公司 id；`selectProject` 自动展开父公司（新建/克隆后能看到高亮项）；新增 `window.fetchData` 暴露（回归用）。**折叠项仍渲染进 DOM，仅 `display:none`。**
- **测试**：`scripts/smoke-v1.65.mjs` 版本断言改为读 `package.json`（避免升版即失败）；DOM 回归新增 16 条断言（登录页 9 + 新建项目自动展开 1 + 树折叠/保持/搜索 6），总数 123 → **139**。
- **无 API / 无库变更**，路由仍 84；`/api/health` 版本 `1.65.0 → 1.65.1`。

---

### 3.8 V1.66.0 登录页重构 + 移除默认密码提醒

- **登录页**（`public/login.html` 重写）：品牌区仍在卡片外，改为**纵向堆叠**——`logo.png`（40px，`mix-blend-mode: multiply`）作主标题居中，`AI WORKBENCH` 作**大写品牌标签**副标题（14px/700/`letter-spacing:.10em`/`#0c479b` 取 logo「迅」字核心像素 (12,71,155)、`opacity:.8`，`font-family` 显式 `"Segoe UI"`；移动端 12px / `.08em`）；body 字体栈改为 `system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", …`（避免 Windows 上拉丁字形被雅黑接管）；背景 `radial-gradient(1400px 900px at 50% 30%, #fff → #f8f9fb → #eef0f4)`；卡片 400px / 18px 圆角 / 多层柔和阴影。
- **密码眼睛**：按钮 `#toggle-password` 内含 `#eye-open` / `#eye-off` 两个线性 SVG（stroke 1.6），点击切 `input.type` 并 `toggleAttribute('hidden')`（不用 `svg.hidden` 属性，SVGElement 无该 IDL）；同步 `aria-label`（显示/隐藏密码）与 `aria-pressed`。
- **选项行**：`.form-options` Flex `space-between`；「记住我」原生 checkbox + `accent-color`；「忘记密码？」`button.link-forgot`（无自助重置，只 `setMsg('忘记密码请联系管理员重置','info')`）。
- **记住我**：`localStorage.nr_remember_username` 回填账号并自动勾选（try/catch 降级）；登录请求带 `remember`；后端在 `regenerate` 后设 `req.session.cookie.maxAge = 30 天`（未勾选 2 小时）。**不保存密码**；MemoryStore 下服务重启仍要重登。
- **移除默认密码提醒**：删除 `#pwd-panel` / `.pwd-tip` / `#pwd-*` / `afterLogin` 改密分支；`server.js` 的 `publicUser()` 与 `toAdminUserRow()` 不再返回 `need_change_password`；建号 / 重置密码写 0，提示语改为「账号已创建」「密码已重置为 123456，该账号在线会话已失效」；种子日志去掉「首次登录需修改密码」。**列保留、不 DROP；`/api/auth/change-password` 保留兼容。**
- **测试**：冒烟 142 → **150**（新增 remember Cookie 时效、字段移除、建号/重置文案、默认密码直登）；DOM 139 → **146**（登录页段整体重写：新增 18 条、移除 11 条旧断言——直进、眼睛两态、忘记密码、品牌纵排、副标题规格、阴影、记住我回填）。
- **版本**：`1.65.1 → 1.66.0`；**无表结构变更、无新依赖、路由仍 84 条**。

---

### 3.9 V1.67.0 移除评测板块（三 Tab）

- **产品面**：删除「⚖️ 智能体评测」Tab 与整张卡片（多轮对话模拟器、AI 生成测试用例、一键回归、评测历史、评测导出、「填入对话」）；导航收敛为「提示词编辑 / 知识库 / 提交记录」三 Tab，`switchTab` / 功能门禁 / 系统管理「功能权限」同步收敛。
- **提交记录**：列表移除「评测状态」列；勾选与批量下载不再受 `eval_pass` 限制（所有记录可下载）。
- **后端**：`/api/eval/*`、`/api/chat/reply`、`eval_runs` 表保留兼容但无 UI 调用方；`/api/gate/export` 删除评测门禁与导出头评测分；提交仍写死 `1 / 5.0`；功能组 4 → 3（矩阵/个人覆盖中的 `eval` 键静默忽略）。
- **测试**：冒烟仍 **150/150**（兼容接口仍覆盖）；DOM 146 → **145**（删 5 条评测断言、新增 4 条「已移除」断言）；事件处理函数 113 → **108**；`public/index.html` 7246 → 6398 行。
- **版本**：`1.66.0 → 1.67.0`；**无表结构变更、无新依赖、路由仍 84 条**。

---

### 3.10 V1.67.1 提交记录列宽修复

- **问题**：v1.67.0 删「评测状态」列后，`table.snapshot-table` 仍留 5 列时代 CSS：生成时间 `170px` 未左移、操作列 `130px/居中` 过窄、两条 `nth-child(5)`（230px）无对应单元格 → 右侧「预览 / 下载 ▾ / 复制」被压贴边。
- **修复**（`public/index.html` 5 行 CSS）：生成时间 `170px` → `148px; text-align:left; padding-left:12px; white-space:nowrap`；操作列 `130px/center` → `190px/right; padding-right:16px`（表头 22px）；删两条 `nth-child(5)`。位移 (148+190)−(170+130)=**38px≈1cm**，`table-layout:fixed` 下与容器宽无关。
- **验证**：四道测试不变（冒烟 150/150、DOM 145/145、事件 108、文案 0）；Edge headless + CDP 实测 1366×900 下列宽 **40/630/148/190**、容器 `scrollWidth==clientWidth`（无横向滚动）、三按钮右边界均在 16px 安全边距内。`danger-full-access` 策略下 headless Edge 可正常启动（此前受限沙箱 mojo 被拒）。
- **版本**：`1.67.0 → 1.67.1`；纯 CSS，**无接口/表结构/依赖变更**。

### 3.11 V1.68.0 轻量化批次 1：删除功能权限 / 只读授权 / 用量看板

- **产品面**：系统管理 6 Tab → **3 Tab**（用户与团队 / 备份与运维 / ♻️ 回收站）；「功能权限」「项目只读授权」「📊 用量看板」三面板及全部配套 JS/CSS 删除；项目/公司菜单「共享只读…」入口、克隆弹窗共享只读文案、模型配置单价输入全部移除。回收站保留（批次 2 再删，届时 2 Tab）。
- **接口**（84 → **76** 条，8 条已删，现均 404）：`/api/admin/features`、`/api/admin/features/matrix`、`/api/admin/users/features`、`/api/projects/grants`、`/api/projects/grants/save`、`/api/admin/usage/summary|export|settings`。
- **后端删除**：功能矩阵/门禁中间件/个人覆盖；`hasReadGrant/isReadOnlyGrantee` 与授权清理；`recordLlmUsage`、用量聚合/导出/告警、模型单价与成本估算。`canReadProject` 收敛为「所有者 / 公共参考」；`auth/me` 与用户列表不再返回 features/overrides。
- **数据迁移（破坏性，已先备份）**：删表 `read_grants`(4 行) / `project_grants`(0) / `llm_usage`(43)；删列 `users.feature_overrides`（0 非空）、`model_configs.price_input_per_m|price_output_per_m`；清 `app_settings.feature_matrix`/`usage_alert_*`。启动时事务内幂等执行，二次启动无动作。备份：`data/backups/manual/pre-v1.68-20261128_1250.db` + `data/backups/manual/v1.68-export/*.csv`。
- **备份兼容**：`FULL_BACKUP_TABLES` 移除 3 表；旧备份未知表/未知字段「接受并跳过」；导入后清理残留配置。生产库副本实测旧格式全量备份导入 200 success。
- **测试**：冒烟 150 → **135/135**（删 30 条已删功能断言、新增 15 条 v1.68 断言）；DOM 145 → **150/150**；事件处理函数 108 → **93**；文案 0；`server.js` 5267 → 4547 行、`index.html` 6404 → 5708 行。
- **版本**：`1.67.1 → 1.68.0`；**无新依赖**。

### 3.12 V1.69.0 轻量化批次 2：彻底删除回收站（软删 → 物理删除 + 级联）

- **产品面**：系统管理 **3 Tab → 2 Tab**（用户与团队 / 备份与运维）；「♻️ 回收站」Tab、pane、恢复/保留期/批量彻底删除全部 JS/CSS 删除；项目/公司/知识条目/提交记录删除确认框与成功提示改为「不可恢复」；事件处理函数 93 → **84**。
- **接口**（76 → **70** 条，6 条已删，现均 404）：`GET /api/recycle/list`、`POST /api/recycle/restore`、`POST /api/recycle/purge`、`POST /api/recycle/purge-batch`、`GET|POST /api/admin/recycle/settings`、`POST /api/admin/recycle/prune`。
- **后端**：`softDelete*` 全部改为物理删除 + 级联（公司 → 项目 → 知识库（含 `kb_item_versions`）/提交记录 + `project_pins`/`company_pins`）；删除即不可见、重复删除 404、无孤儿数据（生产库副本实测 orphan 全 0）。删除 `recycleRetentionDays/countRecycleByType/restoreRecycleEntity/purgeRecycleEntity/purgeExpiredRecycle/listRecycleItems` 等辅助与启动/每日清理定时器；`isRowDeleted` 与全部 `COALESCE(deleted_at,'')=''` 过滤简化移除。
- **数据迁移（破坏性，已先备份）**：启动事务内幂等：先按 提交记录 → 知识库 → 项目 → 公司 级联顺序物理清理历史软删行（防删列后数据复活），再删 12 个软删列（`companies/projects/kb_items/snapshots` × `deleted_at/deleted_by/deleted_batch`）+ 4 个 `*_deleted` 索引 + `app_settings.recycle_retention_days`。备份：`data/backups/manual/pre-v1.69-20261128_1345.db`（一致性快照）+ `pre-v1.69-20261128_1345-raw/`（含 -wal/-shm）+ `data/backups/manual/v1.69-export/`（回收站 4 表 CSV 均 0 行 + 保留期配置）。生产库副本实测：12 列/4 索引消失、app_settings 清空、业务计数不变（4 公司 / 10 项目 / 43 KB / 14 提交 / 4 用户）、二次启动无重复删除动作。
- **备份兼容**：旧备份行仍含 `deleted_at/deleted_by/deleted_batch` → 依赖导入白名单「忽略未知字段」即可通过；冒烟新增旧备份软删字段注入导入断言。
- **测试**：冒烟 135 → **130/130**（删回收站断言，新增 7 条已删接口 404、物理删除/级联/重复删除 404 与旧备份软删字段兼容）；DOM 150 → **145/145**（系统管理 2 Tab、删除即不可恢复、无回收站入口、6 接口 404）；事件 93 → **84**；文案 0；`server.js` 4547 → **4192 行**、`index.html` 5708 → **5491 行**。
- **版本**：`1.68.0 → 1.69.0`；**无新依赖**。

### 3.13 V1.70.0 轻量化批次 3：删除审计日志 + 模型中心只留 DeepSeek + 接口/依赖/资源清理

- **产品面**：系统管理菜单删除「审计日志（黑匣子）」；模型配置中心只有 DeepSeek（删厂商下拉 / Base URL / 显示名称 / ⚡快速添加）；备份弹窗文案去掉审计。事件处理函数 84 → **78**。
- **接口**（70 → **54** 条，16 条已删，现均 404）：`GET /api/admin/audit-logs`、`POST /api/admin/users/assign-team`、`GET|POST|POST /api/context/{get,save,extract}`、`GET /api/projects/export_zip`、`POST /api/companies/delete`、`POST /api/eval/run`、`POST|GET /api/eval/runs`、`POST /api/eval/generate_questions`、`GET /api/eval/export`、`POST /api/chat/reply`、`GET|POST×3 /api/templates{,...}`。
- **模型中心**：后端 `provider` 仅接受 `deepseek`（其余 400「仅支持 DeepSeek 模型」）；`base_url` / `display_name` 可省略（缺省官方端点 / `DeepSeek`），显式传入仍走 `validateModelBaseUrl`（SSRF 校验保留，QA/mock 私有网关可用）；`/api/models/test` 的 `base_url` / `model_name` 可省略、`provider` 忽略；前端 `MODEL_PROVIDER_PRESETS` 只留 deepseek，payload 精简为 `{model_name, temperature, api_key?, is_active?, id?}`，列表 meta 只显示「模型名 · Key」。
- **审计清除**：删 `inferAuditLevel` / `logAction` / 38 处调用 / 路由 / 建表与 v5 补列回填 / 3 索引 / `FULL_BACKUP_TABLES` 条目；请求上下文不再采集 `ip`（`req.ip` 登录限流保留）；前端删菜单项、弹窗 HTML、`.audit-*` CSS、面板 JS（含 `window.*`）。
- **数据迁移（破坏性，已先备份 + 导出 CSV）**：启动事务内幂等 `DROP INDEX idx_audit_logs_{created,user,action}` → `DROP TABLE audit_logs`，日志 `[v1.70] 已删除审计日志表 audit_logs`；生产库副本实测审计对象 0、业务/模型计数不变（users 4 / companies 4 / projects 10 / kb_items 43 / snapshots 14 / model_configs 2）、二次启动无动作。备份：`data/backups/manual/pre-v1.70-20261128_1730.db` + `-raw/`（含 -wal/-shm）+ `data/backups/manual/v1.70-export/audit_logs_20261128_1730.csv`（164 行）。
- **依赖与资源**：删 `cheerio` / `typescript` / `@types/node` / `archiver`（删 `export_zip` 后零引用），`npm install` 移除 62 个包；`public/logo.png` 6402×1827/133,843 字节 → 1200×342/14,017 字节（PNG8 带透明，均值色差 0.275/255）；删 `public/vbs.ico`（108,148 字节）；`scripts/smoke-v1.62/63/64.mjs` 移入 `scripts/legacy/`。
- **兼容**：历史表 `eval_runs` / `prompt_templates` / `modules` / `module_versions` 与 `snapshots.eval_pass/eval_score/eval_run_id` 列保留（备份范围不变）；旧全量备份含 `audit_logs` 表时由「未知表接受并跳过」处理（实测导入 200 success）。
- **测试**：冒烟 130 → **127/127**；DOM 145 → **142/142**；事件 84 → **78**；文案 0；`server.js` 4192 → **3238 行**、`index.html` 5491 → **4865 行**。
- **版本**：`1.69.0 → 1.70.0`；`node_modules` 137.8MB。

---

## 4. 代码地图

```
server.js                    后端：路由、DB/迁移、权限、加密、备份、LLM（评测/对话/模板/语境接口 v1.70 已删）
public/index.html            前端全部 UI/JS
public/login.html            登录/注册（v1.66 极简卡片：logo 主标题、眼睛、记住我、忘记密码）
lib/markdownChunker.js       Markdown 切片
public/vendor/               marked 9.1.6 / DOMPurify 3.0.6 本地库（v1.65 起唯一加载源）
scripts/smoke-v1.65.mjs      后端 127 项冒烟（v1.70 更新）
scripts/qa-button-inventory.mjs  页面事件清单（78 个）
scripts/qa-wording.mjs       文案守卫（用户可见文案不得出现「快照」）
scripts/legacy/              v1.70 归档的历史冒烟（smoke-v1.62/63/64，无代码引用）
.qa-test/                    QA 产物（已忽略）：dom-e2e.mjs / run-dom.ps1 / e2e.mjs / run-e2e.ps1
autostart/                   Windows/Linux 自启脚本
data/                        数据库、密钥、备份（不要提交）
logs/                        运行日志
Readme.md                    权威文档
UPDATE_v1.66.md              V1.66 升级说明（登录页重构 + 移除默认密码提醒）
QA_REPORT_v1.66.md           V1.66 回归记录（150 冒烟 / 146 DOM / 像素量测）
UPDATE_v1.67.md              V1.67 升级说明（移除评测板块，收敛三 Tab）
QA_REPORT_v1.67.md           V1.67 回归记录（150 冒烟 / 145 DOM / 108 事件）
UPDATE_v1.67.1.md            V1.67.1 升级说明（提交记录列宽修复）
QA_REPORT_v1.67.1.md         V1.67.1 回归记录（CSS 修复 + 真实浏览器列宽实测）
UPDATE_v1.68.md              V1.68 升级说明（删除功能权限/只读授权/用量看板 + 破坏性迁移与备份）
QA_REPORT_v1.68.md           V1.68 回归记录（135 冒烟 / DOM / 93 事件 / 迁移实测）
UPDATE_v1.69.md              V1.69 升级说明（删除回收站：物理删除 + 级联 + 破坏性迁移与备份）
QA_REPORT_v1.69.md           V1.69 回归记录（130 冒烟 / 145 DOM / 84 事件 / 迁移与孤儿实测）
UPDATE_v1.70.md              V1.70 升级说明（删审计日志 + 模型中心 DeepSeek 化 + 16 接口/依赖/资源清理）
QA_REPORT_v1.70.md           V1.70 回归记录（127 冒烟 / 142 DOM / 78 事件 / 迁移与旧备份实测）
UPDATE_v1.65.md              V1.65 升级说明（登录页/项目树为 V1.65.1，见 UPDATE_v1.65.1.md）
QA_REPORT_v1.65.md           V1.65 回归记录
UPDATE_v1.65.1.md            V1.65.1 升级说明（登录页改版 + 首页树默认收起）
QA_REPORT_v1.65.1.md         V1.65.1 回归记录
UPDATE_v1.64.md              V1.64 升级说明
QA_REPORT_v1.64.md           V1.64 回归记录
UPDATE_v1.63.md              V1.63 升级说明
QA_REPORT_v1.63.md           V1.63 回归记录
API_REFERENCE.md             API 精简参考（以 server.js 实际路由为准）
```

关键表（v1.70 起 15 张）：`users / teams / companies / projects / kb_items / kb_item_versions / snapshots / eval_runs / model_configs / prompt_templates / app_settings / project_pins / company_pins / modules / module_versions`（`read_grants` / `project_grants` / `llm_usage` 于 v1.68 删除，`audit_logs` 于 v1.70 删除）。

---

## 5. 开发红线

### 5.1 前端双层编辑器
- 编辑器 = 底层 `div#mirror-*` + 上层透明 `textarea#val-*`；**严禁 contenteditable**。
- 两层 CSS 一致；mirror 的 scroll/padding 跟随 textarea；切 Tab/切项目后刷新 mirror。
- 程序赋值必须原生 setter + `input` 事件。

### 5.2 SQLite
- 批量删除必须串行，严禁 `Promise.all`。
- 表结构迁移幂等、先备份；v1.68 起可在事务内 `ALTER TABLE ... DROP COLUMN`（SQLite≥3.35），但必须幂等 + 事务 + 迁移前备份；旧备份字段由导入白名单跳过。
- V1.69 起无软删除：删除项目/公司必须物理级联清理 `kb_item_versions` / `kb_items` / `snapshots` / `project_pins` / `company_pins`，避免孤儿数据；删除即不可恢复，禁止恢复回收站相关 UI/接口。
- V1.70 起无审计日志：删除 `audit_logs` 表后禁止再写 `logAction` / 新建审计表 / 恢复审计面板；备份清单不得包含该表。历史表 `eval_runs` / `prompt_templates` / `modules` / `module_versions` 只保留结构与备份，不再新增写入路径。

### 5.3 权限与数据
- 业务 SQL 必须带 `user_id` 或角色过滤；越权 403、不存在 404、已删除 404。
- 功能权限体系已删除（v1.68）：不再有按角色/用户关闭功能的门禁；权限只由所有者/角色/公共参考决定。
- 数据变更前备份真实库；不提交 `.env`、`data/`、`logs/`。

### 5.4 网络
- 默认只监听回环；`LAN_ACCESS=true` 才 `0.0.0.0`；Host/Origin 白名单只认字面回环/私有 IP。
- 局域网是 HTTP 明文，只用于可信内网；本轮**未做 HTTPS**。

---

## 6. 测试 / 回归

### 6.1 后端冒烟（首选，不碰生产库）

```powershell
node scripts/smoke-v1.65.mjs
# 期望 RESULT pass=127 fail=0（临时目录 data/tmp/smoke165-*）
```

### 6.2 页面全按钮回归（DOM 级）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .qa-test\run-dom.ps1
# 期望 RESULT pass=142 fail=0
```

- 环境：3101 + `.qa-test/data` 全新库；`.qa-test` 内 mock LLM 3301；jsdom 执行真实页面脚本。
- 覆盖：登录（默认密码直进 / 眼睛切换 / 记住我回填 / 忘记密码提示 / 品牌纵排 / 注册入口）、三个 Tab（评测已移除）、侧边栏全部菜单、系统管理两面板（用户与团队 / 备份与运维）、备份策略与清理、模型配置（无单价 + v1.70 只剩 DeepSeek：无厂商下拉 / Base URL / 显示名称 / 快速添加，payload 仅 3 键）、删除即物理删除（确认框「不可恢复」、树立即消失、无回收站入口）、6 条回收站接口 404、16 条 v1.70 已删接口 404（17 个方法入口）、提交记录备注编辑、公共参考项目只读编辑器、本地 vendor 加载、退出；末尾校验清单内 **78** 个事件处理函数全部已定义。
- 文案守卫：`node scripts/qa-wording.mjs` 期望「白名单外 0 条」。
- **真实浏览器 E2E**：受限沙箱下本机系统策略拒绝 Edge 的命名管道/IPC（mojo 0x5）；`danger-full-access` 下 Edge headless / CDP 可正常启动（v1.66 登录页、v1.67.1 列宽像素实测均用此方式）。常规回归仍跑 jsdom；窗口最小宽度约 500px，390px 视口截图会被裁剪。

### 6.3 隔离 QA（人工）

- 端口 3101 + 独立 `NEWROCK_DATA_DIR`；不直接复制正在写入的 `-wal`。
- 手工验收建议：用真实 Key 跑一次 AI 润色 → 提交 → 下载/导出，确认提交记录有数据；评测接口仅兼容，无需验证 UI（用量看板 v1.68 已删）。

---

## 7. 已知限制 / 注意事项

1. **评测板块已移除（v1.67.0）**：提交仍写死 1/5.0，导出放行且不再校验评测；v1.70 起 `/api/eval/*`、`/api/chat/reply` 接口也已删除（表 `eval_runs` 与 `snapshots.eval_pass/eval_score` 列保留只读兼容）。真实发布门禁未排期。
2. **模板库已整体移除（v1.70）**：`/api/templates*` 接口删除，`prompt_templates` 表保留在备份范围；不要擅自恢复 UI/接口。
3. **语境接口已删除（v1.70）**：`/api/context/*` 删除；内部 `readProjectContext` / `applyContextReplace` 仍用于提交与导出，不要恢复语境 UI。
3.1 **审计日志已彻底移除（v1.70）**：`audit_logs` 表 DROP、`logAction` 删除、面板/接口/菜单全部移除；不要再写日志或恢复面板。
4. **未做 HTTPS**。
5. **真实浏览器自动化受本机 IPC 限制**（见 §6.2）。
6. **全量备份模型 Key 依赖 `data/.vault-key`**：跨机恢复必须一并复制。
7. **会话是 MemoryStore**：重启需重新登录；禁用/踢下线用 `session_version` 立即失效。
8. **角色变更后目标账号需重新登录**（会话版本 +1）。
9. **删除账号**：无数据直接删；有数据必须走强制删除二选一。
10. **回滚注意**：v1.69 起删除为物理删除、无软删数据；从 v1.69 回滚到旧版前必须用备份恢复，否则已删数据无法找回。
12. **启动前快照默认关闭（产品决定）**：升级/迁移前请先「立即备份」或临时设 `BACKUP_STARTUP_ENABLED=true`；关闭状态下启动会清理 `data/backups/startup/` 历史快照。
13. **删除不可恢复（v1.69.0 产品决定）**：回收站已彻底移除；公司/项目/知识条目/提交记录删除即物理删除并级联清理 KB/提交记录/置顶，无撤销入口。操作前建议先备份或导出。
14. **旧备份软删字段**：旧备份行中的 `deleted_at/deleted_by/deleted_batch` 由导入白名单忽略（接受并跳过），不会报未知字段。
16. **知识库大文档仍不自动分块**（v1.65 未做）：LLM 模式 `parseTxt` 按 500 字切块后全量并发，超长文档占满模型队列、长时间挂起且失败块静默丢弃；`parse-markdown` 一次收全文并同步计算，超大文档短时阻塞事件循环；右侧「解析文本」仍固定走 LLM。大文档先人工拆分。
19. **文案口径守卫**：用户可见文案不得再出现「快照」，改「提交记录」；备份域「启动前快照」保留。改完文案先跑 `node scripts/qa-wording.mjs`。
20. **默认密码不再提醒（v1.66.0 产品决定）**：所有账号用默认密码可直接登录，不强制也不提示改密；`need_change_password` 列保留但写入 0、接口不再返回（历史值 1 无消费者）。安全前提仍是「仅可信内网、未做 HTTPS」。
21. **「记住我」30 天受 MemoryStore 限制**：会话存进程内存，服务重启后失效；且只对勾选后新发起的登录生效，不保存密码（仅 `localStorage` 存账号）。
22. **评测板块已移除（v1.67.0 产品决定）**：不要恢复评测 Tab / 对话模拟器 / 一键回归 / 评测导出 UI；v1.70 起后端 `/api/eval/*`、`/api/chat/reply` 也已删除，仅 `eval_runs` 表保留在备份范围。
23. **功能权限 / 项目只读授权 / 用量看板已彻底移除（v1.68.0 产品决定）**：不要恢复 UI/接口/表结构；4 条只读授权删除后相关账号失去原只读访问，历史 43 条用量仅存 CSV 与备份。
24. **v1.68 破坏性迁移回滚**：必须用 `data/backups/manual/pre-v1.68-20261128_1250.db` 恢复 `data/newrock.db`（删 `-wal/-shm`），再 `git checkout` 回 v1.67.1，否则删表删列不可逆。
25. **v1.69 破坏性迁移回滚**：必须用 `data/backups/manual/pre-v1.69-20261128_1345.db` 恢复 `data/newrock.db`（删 `-wal/-shm`），再 `git checkout` 回 v1.68.0；迁移已物理清理软删行并删 12 列，删列不可逆。
26. **v1.70 破坏性迁移回滚**：必须用 `data/backups/manual/pre-v1.70-20261128_1730.db` 恢复 `data/newrock.db`（删 `-wal/-shm`），再 `git checkout` 回 v1.69.0（`2f5589f`）；`audit_logs` 已 DROP，历史审计仅存 `data/backups/manual/v1.70-export/audit_logs_20261128_1730.csv` 与备份。
27. **模型中心只剩 DeepSeek（v1.70 产品决定）**：前端不再支持第三方厂商 / 自定义 Base URL；服务端仍接受 `base_url` 覆盖（SSRF 校验 + `.env Key` 白名单），供测试与私有网关使用。

---

## 8. 后续批次（轻量化批次 3 已完成 v1.70.0）

- **批次 2 · v1.69.0（已完成，2026-11-28）**：回收站彻底删（软删 → 物理删除 + 级联），删 6 条 `/api/recycle/*`、12 个软删列 + 4 索引 + `recycle_retention_days` + 定时清理；系统管理 2 Tab；旧备份软删字段「忽略未知字段」导入（见 §3.12）。**未 push**。
- **批次 3 · v1.70.0（已完成，2026-11-28）**：删审计日志（表 + 3 索引 + 38 处写日志 + 路由 + 面板）、删 15 条遗留接口 + 死代码、模型中心只留 DeepSeek、删 4 个依赖、压缩 logo、归档历史冒烟；路由 54 条（见 §3.13）。**未 push**。
- 其他候选：知识库大文档自动分块、可选 HTTPS、模板/变量 UI 恢复（按产品决定继续不做）。
- 真实发布门禁、可选 HTTPS、模板/变量 UI 恢复：**按产品决定继续不做**。

---

## 9. 新窗口接管步骤

1. 读：本文件 → `Readme.md` → `UPDATE_v1.70.md` → `QA_REPORT_v1.70.md` → `HANDOFF_v1.70_轻量化交接.md` → DSH 工作区记忆。
2. 查状态：
   ```powershell
   git status -sb
   git log --oneline -10
   curl.exe -s http://127.0.0.1:3100/api/health
   ```
3. 不改生产：纯前端改动刷新即可；`server.js` 改动需管理员重启 3100。
4. 改代码前先跑 `node scripts/smoke-v1.65.mjs`（期望 127/127）；涉及 UI 再跑 `.qa-test\run-dom.ps1`（期望 142/142）；改文案跑 `scripts/qa-wording.mjs`。
5. 提交只 add 代码/文档；不要提交 `.env`、`data/`、`logs/`、`.session-headers.jsonl`、`.qa-test/`。

---

## 10. 协作偏好

- 中文、结果优先、少铺垫；能直接判断就给判断和方案。
- 不要为「确认」反复打断；重大数据变更/不可逆操作前先备份。
- UI 细节修改后要截图/量化验证，不要只说「已改」。
- 产品方向：界面持续做减法；未被明确要求的旧入口不要恢复。

---

## 11. 提交清单

V1.64.0 已提交（`94c7806`）；V1.65.0 已推送（`04ff8d1`）；V1.65.1 已推送（`b49c138` + `2a50644`）；V1.66.0 已提交、尚未 push（`928085e` + `f534ffc` + 哈希记录 docs）。

**V1.67.0 已提交、尚未 push**（等确认）：`73ef50f`（feat：移除评测板块，三 Tab）+ `dc07013`（docs：Readme/HANDOVER/API_REFERENCE/UPDATE_v1.67/QA_REPORT_v1.67）+ `00aac8d`（docs 哈希记录）。

**V1.67.1 已提交、尚未 push**：`2c6b801`（feat：提交记录列宽修复）+ `fc0840b`（docs：Readme/HANDOVER/UPDATE_v1.67.1/QA_REPORT_v1.67.1）。

**V1.68.0 已提交、尚未 push**：`dacb33a`（feat：删除功能权限/只读授权/用量看板，删 8 路由与 3 表 3 列）+ `6ef786b`（docs：Readme/HANDOVER/API_REFERENCE/UPDATE_v1.68/QA_REPORT_v1.68）+ `8e05e3f`（docs 哈希记录）。

**V1.69.0 已提交、尚未 push**：`2cda99c`（feat：删除回收站（物理删除+级联），删 6 路由与 12 软删列）+ `69caf69`（docs：Readme/HANDOVER/API_REFERENCE/UPDATE_v1.69/QA_REPORT_v1.69）+ `2f5589f`（docs 哈希记录）。

**V1.70.0 已提交、尚未 push**：`6a81911`（feat：删除审计日志与 15 条遗留接口，模型中心只留 DeepSeek）+ `f6bfdd5`（docs：Readme/HANDOVER/API_REFERENCE/UPDATE_v1.70/QA_REPORT_v1.70）+ 本次哈希记录提交。

实际提交信息：

```
feat(v1.70): 删除审计日志与 15 条遗留接口，模型中心只留 DeepSeek
docs(v1.70): 文档同步并新增升级说明与 QA 报告
feat(v1.69): 删除回收站（物理删除+级联），删 6 路由与 12 软删列
docs(v1.69): 文档同步并新增升级说明与 QA 报告
feat(v1.68): 删除功能权限/只读授权/用量看板，删 8 路由与 3 表 3 列
docs(v1.68): 文档同步并新增升级说明与 QA 报告
feat(v1.67.1): 提交记录列宽修复，生成时间左移 38px、操作列加宽至 190px
docs(v1.67.1): 升级说明、QA 报告与文档同步
feat(v1.67): 移除评测板块，导航收敛为三大 Tab
docs(v1.67): 文档同步并新增升级说明与 QA 报告
```

历史提交：

```
feat(v1.66): 登录页重构 + 移除默认密码改密提醒
docs(v1.66): 文档同步并新增升级说明与 QA 报告
feat(v1.64): 回收站批量清理/保留期配置/立即清理，用量 CSV 导出与阈值告警
test(v1.64): 115 项冒烟 + 105 项 DOM 回归 + 109 个事件处理函数
docs(v1.64): README/UPDATE/QA/HANDOVER/API_REFERENCE
feat(v1.63.1): 每日 10:00 备份、保留 7 份、关闭启动前快照、清理接口
feat(v1.63): 顶部系统管理合并 / 模板入口移除 / 评测落库 / 授权升级 / 回收站 / 用量看板
```