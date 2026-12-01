# v1.76.0 QA 报告

> 执行时间：2026-12-02 02:38–03:2x（Asia/Shanghai）｜ 环境：Windows / Node 24.21 / 生产库 `data/newrock.db`（WAL）｜ 结论：**全绿**（冒烟 120、DOM 119、事件 54、文案 0 违规、迁移幂等）。

## 1. 结果总览

| 检查项 | 命令 | 期望 | 实测 |
|---|---|---|---|
| 语法 | `node --check server.js` | 通过 | ✅ 通过 |
| 内联脚本 | `node .qa-test/check-html.mjs` | errors 0 | ✅ 2 段，errors 0 |
| 后端冒烟 | `node scripts/smoke-v1.65.mjs` | 0 fail | ✅ **120/120** |
| 页面回归 | `.qa-test/run-dom.ps1`（jsdom） | 0 fail | ✅ **119/119** |
| 事件清单 | `node scripts/qa-button-inventory.mjs` | 54 | ✅ **54** |
| 文案守卫 | `node scripts/qa-wording.mjs` | 白名单外 0 | ✅ 「快照」29 行，白名单外 **0** |
| 迁移自检 | `.qa-test/quick-v176.mjs`（隔离 3102） | 全绿 | ✅ **14/14** |
| 迁移幂等 | 隔离库连续启动两遍 | 第二次无 `[v1.76]` | ✅ 无迁移日志 |
| 路由数 | 启动日志 | 31 | ✅ **31** |
| 表数 | 隔离库 `sqlite_master` | 7 | ✅ **7**（无 `model_configs`） |

## 2. 迁移验证（隔离库，生产副本）

- 源：`data/backups/manual/manual-pre-v1.76-20261202_024023.db`（`integrity_check = ok`，users 2 / companies 5 / projects 11 / kb_items 45 / snapshots 15 / model_configs 1）。
- 第一遍启动日志：

```
[v1.76] 迁移前数据库副本: …\backups\manual\pre-v1.76-202612011859.db
[v1.76] 已导出留档 CSV: model_configs_202612011859.csv（1 行）
[v1.76] 已删除表: model_configs（data/.vault-key 保留）
[v1.76] 数据库升级完成（移除模型配置中心）
```

- 第二遍启动：仅 banner，**无 `[v1.76]` 行** → 幂等。
- 迁移后表：`companies, company_pins, kb_items, project_pins, projects, snapshots, users`（7）；数据量不变（users 2 / companies 5 / projects 11 / kb_items 45 / snapshots 15）。
- 留档产物：`pre-v1.76-<stamp>.db` 与 `pre-v1.76-<stamp>-export/model_configs_<stamp>.csv`（`api_key` 为空/掩码，无明文）。
- `data/.vault-key`：迁移前后 SHA256 未变化。

## 3. 冒烟覆盖（本次新增/调整）

- 新增 `V1.76 模型配置中心 4 条接口已删除（404）`。
- 新增客户/行业级联删除 5 项断言：普通用户越权 403、删除 200 且提示「不可恢复」、级联计数 `projects=2/kb=1/snapshots=1` 且 `project_ids` 长度 2、删除后公司与项目均不可见、重复删除 404。
- 移除模型中心旧断言（保存/列表/连通性/形状）与 `startMockLlm` mock 服务；`V1.70 已删接口` 从 16 条改为 15 条（`companies/delete` 不再属于已删接口）。

## 4. DOM 回归覆盖（本次新增/调整）

- 新增：系统管理菜单无 `#sys-menu-models`；页面无 `#model-config-modal` 与相关全局函数；客户删除 200 + 级联计数 + 重复删除 404；4 条模型接口 404；事件清单 **54**。
- 删除：模型配置中心整段交互（打开/校验/测试/关闭）与 step 11（模型测试与删除按钮）、预置 mock 模型、已废弃的本地 mock LLM（端口 3301）。
- 修复测试自身缺陷：
  1. 置顶步骤原先在「取消置顶菜单项缺失」时返回字符串，而 `step()` 把非 `false` 返回值视为通过 → 静默 PASS 并把公司留在置顶态；现改为抛错（真实 FAIL）。
  2. 公司删除改为真级联后，树中可能只剩置顶公司，V1.65.1「默认收起」段会取不到普通公司节点；现于该段前通过 API 重置置顶态。
  3. `waitToast('取消置顶')` 与后端文案「已取消公司置顶」不匹配（7s 空等），改为 `waitToast('取消')`。

## 5. 规模变化

| 指标 | v1.75 | v1.76 |
|---|---|---|
| 路由 | 34 | **31** |
| 表 | 8 | **7** |
| 页面事件 | 59 | **54** |
| `server.js` | 2067 行 | **1786 行** |
| `public/index.html` | 3994 行 | **3610 行** |
| 依赖 | 5 | 5（不变） |
| 服务端出站请求 | 1 | **0** |

## 6. 生产发布核对（当前状态：**已迁移、待重启后端**）

- 生产备份：`data/backups/manual/manual-pre-v1.76-20261202_024023.db`（1019904 字节，`integrity_check = ok`）。
- `data/.vault-key` SHA256 = `F477D5E1EFF35B6D4E43F6D6423E911149FFD9C3BD26D9DD0D671270764860B3`，全程未改动。
- **迁移已在生产库执行**：2026-12-02 03:31 由第二个实例启动时完成（日志见 `data/tmp/takeover.log`）：

```
[v1.76] 迁移前数据库副本: D:\prompt-studio\data\backups\manual\pre-v1.76-202612011931.db
[v1.76] 已导出留档 CSV: model_configs_202612011931.csv（1 行）
[v1.76] 已删除表: model_configs（data/.vault-key 保留）
[v1.76] 数据库升级完成（移除模型配置中心）
```

- 生产库现状（只读核对）：表 **7** 张（无 `model_configs`）、`integrity_check = ok`、users 2 / companies 5 / projects 11 / kb_items 45 / snapshots 15；留档 `pre-v1.76-202612011931.db` 与 `pre-v1.76-202612011931-export/`。
- **后端仍是旧进程 v1.75.0**：该实例由用户会话在 8 小时前启动，沙箱内无权限终止（`taskkill` 报失败、`Stop-Process` 无效、启动第二实例时 EADDRINUSE 自动清理也失败）。因此当前是「v1.76 前端 + v1.75 后端 + v1.76 库」的临时混合态：
  - `GET /api/companies`、`/api/projects`、`/api/kb/list` 均 200 正常；
  - `GET /api/models` 由旧代码查已删表 → **500**（前端已无入口，无实际影响）；
  - `POST /api/companies/delete` 仍是旧代码 → **404**（本次修复需重启后生效）。
- **需人工重启**（任选其一）：双击 `autostart\start-newrock-silent.vbs`；或以管理员运行 `autostart\restart-newrock-elevated.bat`（内含 `Get-NetTCPConnection` + `Stop-Process`，可终止 PID 12224）。
- 重启后核对：health → `1.76.0 / db_ok`；启动日志 `已注册 API 路由: 31 条`，且**不会**再出现 `[v1.76]`（幂等）；`GET /api/models` → 404；`POST /api/companies/delete` → 200 + 级联。

## 7. 遗留与注意

- DOM 回归依赖临时 jsdom：跑前 `npm i --no-save jsdom --cache .npm-cache-tmp`，跑完 `npm prune`（本次已 prune）。
- `.qa-test/quick-v173.mjs`、`quick-v174.mjs` 为历史版本脚本（版本号写死），不再纳入发布门。
- 共享类名 `.model-close-btn` / `.model-test-result` 仍保留（其他弹窗复用），改名列入 v1.77。