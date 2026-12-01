# v1.76.0 升级说明（减法批次 9）

> 发布日期：2026-12-02 ｜ 上一版本：v1.75.0 ｜ **含数据库迁移：`DROP TABLE model_configs`**；升级前必须复制 `data/newrock.db`（含 `-wal/-shm`），`data/.vault-key` 全程保留、不删除。

## 1. 一句话

删除零消费的「模型配置中心」（4 条接口 + `model_configs` 表 + AES/vault 加密代码 + 前端弹窗），并修复长期存在的缺陷：左侧树一级菜单（客户/行业）无法删除、点击后提示「接口不存在」。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| 系统管理菜单 | 「模型配置中心」入口删除；剩余 4 项：账号管理 / 立即备份 / 快捷键面板 / 退出登录 |
| 模型弹窗 | 整块删除（模型列表、Key 输入、温度、测试连通性、保存）；`window.openModelConfigModal`、`collectModelFormData`、`saveModelConfig` 等全局函数不再存在 |
| 接口 | `GET /api/models`、`POST /api/models/{save,delete,test}` 全部 404 |
| 客户/行业删除 | **恢复可用**：右键「🗑️ 删除」→ 200 + 级联删除其下项目、知识库、提交记录与置顶，提示「已删除（不可恢复）」；重复删除 404、越权 403 |
| 删除确认框 | 删除客户时明确提示「其下 N 个项目及知识库/提交记录将一并删除，且不可恢复」 |
| 依赖与网络 | 依赖仍为 5 个；服务端**出站 HTTP 请求 1 → 0**，不再读取 `.env` 的 `DEEPSEEK_API_KEY` |

## 3. 后端变化（server.js）

- 删除路由 4 条：`/api/models`、`/api/models/save`、`/api/models/delete`、`/api/models/test`（34 → 30）。
- 恢复路由 1 条：`POST /api/companies/delete`（30 → **31**）。
- 删除代码：`KEY_NAME`、`VAULT_KEY_PATH`/`getVaultKey`/`encryptSecret`/`decryptSecret`/`maskKeyForDisplay`、`DEFAULT_LLM_CONFIG`、SSRF 校验块（`ENV_KEY_ALLOWED_HOSTS`/`parseModelBaseUrl`/`validateModelBaseUrl`/`resolveModelApiKey`）、`redactSecrets`/`requestChatCompletion`/`testModelConnection`/`getActiveModelConfig`/`toPublicModel`。
- 建表语句移除 `model_configs`；移除「缺列就补」ALTER 块、`V5_BUSINESS_TABLES` 中的该表、历史明文 Key 加密迁移（不删会在新库每次启动打印失败日志）。
- 启动日志去掉「LLM Key 是否已配置」「活跃模型」两行；`APP_VERSION` 与 `package.json` 统一 `1.76.0`。
- 新增 `deleteCompanyCascade(companyId)`：事务内逐个项目调用既有 `deleteProjectCascade`，再清 `company_pins` 与 `companies` 行，返回 `{projects,kb,snapshots,project_ids}`；权限复用 `requireCompanyAccess`（403 / 404 语义不变）。

## 4. 前端变化（public/index.html）

- 删除 `.model-modal-mask`/`.model-box`/`.model-body`/`.model-section-title`/`.model-list`/`.model-empty`/`.model-item*`/`.model-form`/`.model-check-line`/`.model-actions`/`.model-footer` CSS，并从共享选择器摘掉 `#model-config-modal`、`.model-box`、`.model-empty`。
- 删除 `#model-config-modal` 整块 HTML（52 行）与 312 行模型中心 JS。
- **保留**被其他弹窗复用的共享类：`.model-close-btn`（账号/知识库/Diff/快捷键）、`.model-test-result`（`#kb-edit-error`）、`.model-form-row`（新建账号）；改名留待 v1.77。
- `deleteItem()`：按类型生成确认文案（公司显示级联项目数）；成功后若当前打开的项目属于被删公司，按 `project_ids` 清空右侧编辑器（原先只判断公司 id，会留下失效项目选中态）。
- 页面事件处理函数 59 → **54**；`index.html` 3994 → **3610** 行、`server.js` 2067 → **1786** 行。

## 5. 迁移 v1.76（有 DROP）

```
[v1.76] 迁移前数据库副本: data/backups/manual/pre-v1.76-<stamp>.db
[v1.76] 已导出留档 CSV: model_configs_<stamp>.csv（1 行）
[v1.76] 已删除表: model_configs（data/.vault-key 保留）
[v1.76] 数据库升级完成（移除模型配置中心）
```

- 触发条件：`sqlite_master` 中存在 `model_configs`；幂等（第二次启动无 `[v1.76]` 日志），失败仅记录日志、不阻断启动。
- 留档：`data/backups/manual/pre-v1.76-<stamp>.db`（含 `-wal`）与 `pre-v1.76-<stamp>-export/model_configs_<stamp>.csv`（`api_key` 只写掩码，不落明文）。
- 表数 8 → **7**：`companies` `projects` `kb_items` `snapshots` `users` `project_pins` `company_pins`。
- v1.73 / v1.74 历史迁移块冻结不动（其后执行 v1.76，旧库仍会先导出再删表）。
- 本机 2026-12-02 03:31 已在生产库完成迁移（`pre-v1.76-202612011931.db` 留档）；再次启动只会跳过，**不会**重复打印 `[v1.76]`。

## 6. 升级步骤

```powershell
# 1. 备份（双保险，含 -wal/-shm；.vault-key 只读不动）
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
Copy-Item data\newrock.db "data\backups\manual\manual-pre-v1.76-$stamp.db"
foreach ($s in '-wal','-shm') { if (Test-Path "data\newrock.db$s") { Copy-Item "data\newrock.db$s" "data\backups\manual\manual-pre-v1.76-$stamp.db$s" } }
# 2. 停服（或直接双击 VBS，新进程会自动释放 3100）
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
# 3. 启动
autostart\start-newrock-silent.vbs
# 4. 验证
curl http://127.0.0.1:3100/api/health   # 期望 1.76.0 / db_ok
```

## 7. 回滚

停服 → 用 `data/backups/manual/manual-pre-v1.76-*.db` 覆盖 `data/newrock.db`（删 `-wal` / `-shm`）→ `git checkout 79767e5` → 重启。`.vault-key` 不动，旧备份里的 `enc:v1:` Key 仍可解密。

## 8. 验证结果

见 `QA_REPORT_v1.76.md`：冒烟 **120/120**、DOM 回归全绿、事件 **54**、文案白名单外 **0**、`node --check` 与内联脚本 errors 0、隔离库迁移两遍幂等、路由 **31**、表 **7**。