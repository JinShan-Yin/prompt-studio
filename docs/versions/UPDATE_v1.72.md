# 升级说明 v1.71.0 → v1.72.0（轻量化批次 5：知识库全面简化）

> 2026-11-28｜适用 `D:\prompt-studio`｜**含破坏性数据迁移（DROP question/answer/structure_mode + DROP kb_item_versions），升级前必须先备份**

## 一、范围（一句话）

知识库从「Q/A 问答对 + 版本表 + 多格式解析」收敛为**纯文本**：一个文件 = 一条记录，原样保存文本，不解析、不调大模型、不切块。

| 项 | 变化 |
|---|---|
| 表 | 11 → **10**（删 `kb_item_versions`） |
| `kb_items` | 6 列（question / answer / structure_mode / user_id …）→ **5 列**（id / project_id / title / content / user_id） |
| 路由 | 54 → **51**（删 4、增 1） |
| 依赖 | 10 → **7**（卸载 mammoth / xlsx / pdf-parse，−29.1MB；`node_modules` 137.8MB → 72.8MB） |
| `server.js` | 3389 → **3293 行**（−96） |
| `public/index.html` | 4865 → **4556 行**（与历史文档同口径） |
| 页面事件 | 78 → **72** |
| 后端冒烟 / 页面回归 | 128 → **134** / 142 → **144** |

## 二、减法清单

**删接口（4 条，现均 404）**

| 接口 | 原用途 |
|---|---|
| `POST /api/kb/parse` | 调用大模型把文本提取成 Q/A 问答对 |
| `POST /api/kb/parse-markdown` | 本地 Markdown 标题切块（`lib/markdownChunker.js`） |
| `POST /api/kb/extract-text` | .doc/.docx/.xls/.xlsx/.pdf → 纯文本 |
| `POST /api/kb/save` | Q/A 问答对批量入库（写 `kb_item_versions`） |

**新增接口（1 条）**：`POST /api/kb/import` `{project_id, file_name, text}` —— 项目可写 + 目录校验 + 非空 + 单条正文 ≤64KB；标题取文件名（去扩展名，≤120 字）。
超限返回 **400** `{code:'KB_ITEM_TOO_LARGE', error:'单条内容超过 64KB 上限，请拆分后再上传'}`。

**改接口（4 条）**

- `GET /api/kb/list`：搜索只匹配 `title` / `content`；返回 `{id,title,content}`（分页、`total` 不变）。
- `POST /api/kb/update` `{id,title,content}`：标题与正文均不可为空；正文同样受 64KB 约束；不再写版本记录。
- `GET /api/kb/export`：`.md` 用 `## 标题 + 正文`，`.txt` 用 `【n】标题 + 正文`，仍带 BOM。
- `POST /api/kb/delete`：保留，单行物理删除（无级联）。
- `GET /api/auth/config`：不再返回 `kb_max_file_mb`（解析上限已不存在）。

**删后端代码**：`extractTextFromDocument()`、`parseTxt()`、`KB_CHUNK_SIZE`、`KB_MAX_FILE_MB`、`lib/markdownChunker.js`（整文件 333 行）、`structure_mode` 分支、`kb_item_versions` 写入与三处级联删除、mammoth / xlsx / pdf-parse / markdownChunker 四个 import。

**删前端代码**：右侧「txt 解析入库」面板（`#kb-text` / `解析文本` / `#save-kb-btn` / `updateKbRightPanel`）、导入模式弹窗与 `chooseKbImportMode` / `openKbImportModal` / `closeKbImportModal`、**「⚠️ 冲突检测」按钮 `#kb-conflict-btn` 与 `detectKbConflicts` / `findKbConflicts` / `normalizeKbQuestion` / `showKbConflictBanner` / `hideKbConflictBanner` / `showKbConflictModal` / 冲突横幅及全部相关 CSS**、`fetchAllKbItems` / `fileToBase64` / `kbMaxFileMb` / `loadClientConfig`、知识库列表的 marked + DOMPurify 渲染（`.kb-md-*` 25 行 CSS 一并删除）。

**前端改造**：隐藏 `<input type="file" accept=".md,.txt" multiple>` → `file.text()`（jsdom 缺该方法时回退 `FileReader`）→ `/api/kb/import`；列表显示「标题 + 正文前 160 字预览」；编辑弹窗字段改为 `#kb-edit-title` + `#kb-edit-content`；分页 / 搜索 / 批删 / 导出菜单**保留**。

## 三、数据库变化（v1.72 迁移，事务内幂等，接在 v1.71 之后）

1. 检测到旧结构（`question` / `answer` / `structure_mode` 列，或 `kb_item_versions` 表）时，先把 `kb_items`、`kb_item_versions` 全量导出 CSV 到 `data/backups/manual/v1.72-export/`（本次实测 43 + 43 行）。
2. `ALTER TABLE kb_items ADD COLUMN title TEXT DEFAULT ''` / `content TEXT DEFAULT ''`。
3. 回填：`title = substr(trim(question),1,80)`（无 question 取 answer）；`content = '# ' || question || char(10) || answer`（无 question 取 answer）。
4. `DROP COLUMN question / answer / structure_mode` → `DROP TABLE kb_item_versions`。
5. 日志：`[v1.72] 已导出留档 CSV: …` → `[v1.72] 知识库补充列: …` → `[v1.72] 已删除旧列/表: …` → **`[v1.72] 知识库已简化为纯文本`**（二次启动只打最后一行，幂等）。

迁移后 10 张表：`app_settings / companies / company_pins / kb_items / model_configs / project_pins / projects / snapshots / teams / users`。
备份清单同步收窄：业务备份 6 → **5 张**（`model_configs / companies / projects / kb_items / snapshots`），全量 11 → **10 张**。

## 四、升级步骤

1. 确认备份存在：`data/backups/manual/pre-v1.72-2026_11_28_11_32.db`（SQLite 在线备份，1,019,904 字节，v1.71 结构）。CSV 留档在首次启动时自动写入。
2. 重启 3100：`netstat -ano | findstr :3100` 找 PID → `Stop-Process -Id <PID> -Force` → **用户双击** `autostart\start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.72.0`。
3. 浏览器 **Ctrl+F5**（前端有改动：导入按钮、编辑弹窗、列表样式）。

## 五、验证（本版实测）

`node --check server.js` 通过；冒烟 **134/134**；DOM **144/144**；事件 **72**；文案白名单外 **0**；内联脚本 0 error。
迁移实测（生产库副本 → 3102，跑两次）：10 张表、`kb_items` 5 列、112 行业务数据不变（companies 4 / projects 10 / kb_items 43 / snapshots 14）、43 行全部回填成功（0 行空标题、43 行 `# ` 开头）、CSV 43 + 43 行、二次启动幂等。
旧备份兼容（3103）：含 `question/answer/structure_mode` 与 `kb_item_versions` 的 v1.70 全量备份 → 导入 **200 success**，43 条 kb_items 入库、旧字段与旧表跳过（详见 `QA_REPORT_v1.72.md`）。

## 六、不做清单（本版明确不做）

- **不恢复** pdf / doc / docx / xls / xlsx 解析，**不做任何兼容层**（旧格式文件一律按「仅支持 .md / .txt」拒绝）。
- 不改提交记录、模型中心、账号体系；不新增其它接口。
- 不做知识库分块 / 向量 / 检索，不加 Markdown 渲染（列表只显示纯文本预览）。
- 不做会话持久化、HTTPS、品牌改名。

## 七、回滚

停服 → 用 `pre-v1.72-2026_11_28_11_32.db` 覆盖 `data/newrock.db`（删除 `-wal` / `-shm`）→ `git checkout 65f40e6` → 重启。**DROP 不可逆，问答对原文只能从备份库或 `v1.72-export/*.csv` 恢复。**

---

## 附：留档

| 文件 | 说明 |
|---|---|
| `pre-v1.72-2026_11_28_11_32.db` | 迁移前一致性副本（v1.71 结构，11 表，kb_items/kb_item_versions 各 43 行） |
| `v1.72-export/kb_items_*.csv` | 43 行（含 question / answer / structure_mode） |
| `v1.72-export/kb_item_versions_*.csv` | 43 行版本记录 |
