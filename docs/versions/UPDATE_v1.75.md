# v1.75.0 升级说明（减法批次 8）

> 发布日期：2026-11-28 ｜ 上一版本：v1.74.0 ｜ **无数据库迁移、无表结构变更**；升级前建议仍复制 `data/newrock.db`（含 `-wal/-shm`）。

## 1. 一句话

彻底删除「AI 润色」全链路（前端按钮 / `polishLayer` / `POST /api/ai/polish` / `chatCompletion` / LLM 限流 / `p-limit` 依赖），并下线两个零消费接口（`/api/auth/change-password`、`/api/prompt/assemble`），同步清理本次审计确认的 15 处死代码与陈旧注释。工作台不再调用任何大模型。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| 提示词编辑页 | 卡片右上角的「✨ AI 润色」按钮删除；编辑器仍是双层镜像 + 透明 textarea |
| AI 润色 | `POST /api/ai/polish` 返回 404；前端 `window.polishLayer` 不再存在 |
| 提交记录 Diff | 「当前文本」改由前端 `getCurrentLayers()` 本地取首层正文，不再请求 `/api/prompt/assemble` |
| 改密 | `POST /api/auth/change-password` 返回 404；改密只走「账号管理 → 重置密码」 |
| 模型配置中心 | 保留（保存 / 测试 Key），但已无业务功能消费它；普通用户不再需要配 Key 才能用工作台 |
| 依赖 | `p-limit` 删除（连同 `yocto-queue`），直接依赖 6 → **5** |

## 3. 后端变化（server.js）

- 删除路由：`/api/ai/polish`、`/api/auth/change-password`、`/api/prompt/assemble`（37 → **34** 条）。
- 删除润色链路：`chatCompletion`、`stripCodeFence`、`getActiveModelConfigForUser`、`buildEnvLlmConfig`、`requestContext`（AsyncLocalStorage）+ 每请求中间件、`llmLimit` 与 `p-limit` / `node:async_hooks` import。
- 保留：`requestChatCompletion`、`testModelConnection`、`redactSecrets`、`resolveModelApiKey`、`validateModelBaseUrl`、`DEFAULT_LLM_CONFIG`（`/api/models/test` 仍用）。
- 死代码清理：
  - `ENV_PATH`（未使用常量）、`ensureColumn`（v1.63 遗留、从未调用）；
  - `req.session.role`（只写不读）、GET `/api/snapshots/detail` 的 `req.body` 死分支；
  - `Access-Control-Allow-Origin: *`（cors 时代残留）；
  - 孤儿注释、空章节、重复分隔线，以及 13 处引用已删除功能的陈旧注释。
- `APP_VERSION`、`package.json`、`package-lock.json` 统一 `1.75.0`。

## 4. 前端变化（public/index.html / login.html）

- 删除 `.polish-btn` CSS、`#polish-system` 按钮与空 `.card-header-actions` 容器、整段润色 JS（`polishingLayer` / `polishLayer` / `window.polishLayer`）。
- `getCurrentAssembledPrompt()` 改为本地取 `getCurrentLayers()[0].content`（保留 async 签名，Diff 调用点不变）。
- 删除死 CSS `.btn-text`、死 id（`editor-stats`、`diff-added`、`diff-removed`）、单键映射 `MODEL_PROVIDER_PRESETS`。
- `login.html`：删除单面板遗留的 `panels` / `showPanel` 与 `.panel` CSS；`afterLogin` 去掉未用形参；版本兜底去掉硬编码 `1.66.0`。
- 页面事件处理函数 60 → **59**；`index.html` 4056 → **3994** 行、`login.html` 380 → **364** 行、`server.js` 2240 → **2067** 行。

## 5. 迁移 v1.75

无。启动不会新增 `[v1.75]` 日志；表结构、数据与 v1.74 完全一致（8 表；`users` 7 列）。

## 6. 升级步骤

```powershell
# 1. 备份（双保险，含 -wal/-shm）
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
Copy-Item data\newrock.db "data\backups\manual\manual-pre-v1.75-$stamp.db"
foreach ($s in '-wal','-shm') { if (Test-Path "data\newrock.db$s") { Copy-Item "data\newrock.db$s" "data\backups\manual\manual-pre-v1.75-$stamp.db$s" } }
# 2. 停服（或直接双击 VBS，新进程会自动释放 3100）
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
# 3. 启动
autostart\start-newrock-silent.vbs
# 4. 验证
curl http://127.0.0.1:3100/api/health   # 期望 1.75.0 / db_ok
```

## 7. 回滚

停服 → 用 `data/backups/manual/manual-pre-v1.75-*.db` 覆盖 `data/newrock.db`（删 `-wal` / `-shm`）→ `git checkout 91cb974` → 重启。无 DROP、无迁移，回滚只影响代码。

## 8. 验证结果

见 `QA_REPORT_v1.75.md`：冒烟 **120/120**、DOM **125/125**、事件 **59**、文案白名单外 **0**、`node --check` 与内联脚本 errors 0、依赖 **5**、路由 **34**。
