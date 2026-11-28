# QA 报告 · v1.72.0（知识库全面简化）

> 2026-11-28｜Windows + Node 24.21 + jsdom 31｜**含破坏性迁移（已先做 SQLite 在线备份并导出 CSV）**

## 一、结论

| 测试 | 结果 |
|---|---|
| `node --check server.js` | 通过 |
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **134 / 134**（原 128：−2 条旧 KB 断言，+8 条 v1.72 断言） |
| 页面回归 `.qa-test\run-dom.ps1`（jsdom） | **144 / 144**（原 142：删 3 条旧 KB 断言，+5 条 v1.72 断言） |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **72**（原 78，删 6 个已移除事件） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0**（「快照」44 行仍全属备份域） |
| 内联脚本 `.qa-test\check-html.mjs` | 2 段，error **0** |
| 迁移实测（3102，生产库副本） | 10 张表；`kb_items` 5 列；计数不变（companies 4 / projects 10 / kb_items 43 / snapshots 14）；43 行回填成功；CSV 43+43；二次启动幂等 |
| 旧备份导入（3103） | 含 `question/answer/structure_mode` 与 `kb_item_versions` 的 v1.70 全量备份 → **200 success**，43 条入库、旧字段/旧表跳过 |
| 规模 | `server.js` 3389 → **3293 行**；`index.html` 4865 → **4556 行**（同口径）；表 11 → **10**；路由 54 → **51**；依赖 10 → **7**；事件 78 → **72** |

## 二、需求覆盖

| 需求 | 实现 | 验证 |
|---|---|---|
| ① 上传只留 .md/.txt，一文件一条、原样保存 | 前端 `accept=".md,.txt"` + `file.text()`；后端 `/api/kb/import` 直写 `kb_items`，无解析无 LLM | DOM：仅 .md/.txt、上传 md 直接入库（标题取文件名）；冒烟：一个文件=一条记录 |
| ② `kb_items` 五列，删 `kb_item_versions`/`structure_mode` | 建表 5 列；迁移 DROP 3 列 + DROP TABLE | 冒烟：list 响应无 question/answer/structure_mode；迁移后 PRAGMA 5 列、10 表 |
| ③ 迁移（CSV → ADD → 回填 → DROP） | `initDb()` 内 `[v1.72]` 块，事务内幂等 | 3102 实测两次；日志四行齐全，二次只打「知识库已简化为纯文本」 |
| ④ 路由 54 → 51 | 删 4 条解析/入库接口 + 增 `/api/kb/import`；list/update/export 改造 | 启动日志「已注册 API 路由: 51 条」；冒烟：4 条旧接口均 404 |
| ④ 单条 ≤64KB → 400 | `KB_IMPORT_MAX_BYTES = 64 * 1024`，import/update 双处校验 | 冒烟：65537 字节 → 400「请拆分后再上传」 |
| ⑤ 后端删除解析代码与依赖 | 删 `extractTextFromDocument`/`parseTxt`/`KB_CHUNK_SIZE`/`KB_MAX_FILE_MB`/`lib/markdownChunker.js`/3 个 import/版本写入与级联 | `npm ls --depth=0` 7 个依赖；全仓库 grep 无 mammoth/xlsx/pdf-parse/markdownChunker 引用 |
| ⑥ 前端删面板/弹窗/冲突检测 | 删右侧面板、`chooseKbImportMode` 弹窗、`#kb-conflict-btn` 与 6 个冲突函数、横幅与相关 CSS | DOM：4 条「无…」断言全绿；`#kb-conflict-btn`/`#kb-banner`/`#kb-text`/`#kb-import-modal` 均不存在 |
| ⑥ 列表 = 标题 + 正文前 160 字 | `kbPreview()` 压平空白后截 160 字，纯文本转义 | DOM：标题 + 预览（长度 ≤160、以 `# 标题A` 开头） |
| ⑥ 编辑弹窗改 title + content | `#kb-edit-title` / `#kb-edit-content`，保存走 `/api/kb/update` | DOM：字段存在且预填、保存后 toast「更新」 |
| ⑦ 测试同步 | smoke 改 KB 播种为 `/api/kb/import`，删 4 条旧断言，加 64KB / 旧备份 / 备份清单断言；dom 删旧断言加 5 条新断言 | 134/134、144/144 |
| ⑧ 四道门禁 + 两处实测 | 见上表 | 全绿 |
| ⑨ 文档 | 新增 `UPDATE_v1.72.md`（7 段）+ 本报告；`UPDATE_v1.71.md`/`QA_REPORT_v1.71.md` 移入 `docs/versions/`；Readme/HANDOVER/API_REFERENCE 同步；版本号 1.72.0 | 根目录只剩 v1.72 两份版本文档 |
| ⑩ 目标 | 表 10、路由 51、事件 72、依赖 7、`server.js` 3293（≤3300）、`index.html` 4556（≤4650） | 全部达成 |

## 三、迁移实测细节（3102，生产库副本）

- 副本来源：`pre-v1.72-2026_11_28_11_32.db`（SQLite 在线备份 API 生成，1,019,904 字节；v1.71 结构：11 表、`kb_items` 43 行、`kb_item_versions` 43 行、`structure_mode` 全为 `qa`）。
- 首次启动日志：
  - `[v1.72] 已导出留档 CSV: kb_items_202611281133.csv（43 行）`
  - `[v1.72] 已导出留档 CSV: kb_item_versions_202611281133.csv（43 行）`
  - `[v1.72] 知识库补充列: kb_items.title, kb_items.content`
  - `[v1.72] 已删除旧列/表: kb_items.question, kb_items.answer, kb_items.structure_mode, 表 kb_item_versions`
  - `[v1.72] 知识库已简化为纯文本`
- 迁移后：10 张表、`kb_items` 5 列（`id, project_id, user_id, title, content` —— 迁移库的 title/content 由 ADD COLUMN 追加在 user_id 之后，列集合与新建库一致，仅物理顺序不同）、索引仍为 3 个。
- 回填抽样：43/43 行有标题（空标题 0 行），43/43 行正文以 `# ` 开头（格式 `# 原问题\n原答案`）。
- 二次启动：只输出 `[v1.72] 知识库已简化为纯文本`，不重复导出 CSV、不重复 DDL（幂等）。

## 四、旧备份兼容（3103）

- 构造：以 `pre-v1.71-20261128_1835.db`（v1.70 结构）导出 15 表全量备份，含 `kb_items(question,answer,user_id,structure_mode)` 43 行、`kb_item_versions` 43 行，以及 modules/eval_runs/audit_logs 等历史表。
- 结果：`POST /api/backup/import` **200 success**；`imported` 计数 `kb_items: 43`，无 `kb_item_versions`；`/api/kb/list` 返回 `{id,title,content}`，43 行、`title`/`content` 均为空串（旧 Q/A 字段被白名单跳过）。

## 五、遗留风险与偏差

1. **旧备份的问答正文不会自动转换**：`question/answer` 属未知字段被跳过，导入后条目只有 id/project_id/user_id。需要旧文本时请用 `data/backups/manual/v1.72-export/*.csv` 手工补录 —— 与「不留兼容层」的既定策略一致。
2. **DROP 不可逆**：回滚只能整库还原 `pre-v1.72-*.db`；因此升级前必须确认备份文件存在。
3. **迁移库与新建库的列顺序不同**（见上）；只影响 `SELECT *` 的可读顺序，不影响任何接口（均显式列名）。
4. **本次会话开工时的基线偏差（均已修正，非产品问题）**：
   - `.qa-test\run-dom.ps1`、`.qa-test\check-html.mjs` 在工作区中**不存在**（文档有引用）；本次按 `dom-e2e.mjs` 的实际依赖重建（3101 隔离服务 + 3301 mock LLM）。
   - `jsdom` 未安装，DOM 回归无法启动；以 `npm i --no-save jsdom` 临时安装（不写入 `package.json`，交付依赖仍为 7 个）。
   - jsdom 31 的 cssstyle 把 `background: transparent` 简写序列化成 `none`，导致 v1.65 断言「编辑器背景透明」失败；已在 `colorAlpha()` 中把 `none` 视作全透明（语义等价），基线恢复 142/142。
5. **生产库当前行数与工作区记忆不一致**：记忆记录 users 2 / model_configs 2，本次在线备份实测 **users 1 / model_configs 1**（companies 4 / projects 10 / kb_items 43 / kb_item_versions 43 / snapshots 14 与记忆一致）；18:35 的 `pre-v1.71` 备份仍是 users 2 / models 2，说明 18:35 之后有 1 个账号与 1 个模型被删除，非本次改动所致。
6. **生产尚未重启**：3100 仍跑 v1.71.0，需用户双击 `autostart\start-newrock-silent.vbs` 后才会执行 v1.72 迁移。
