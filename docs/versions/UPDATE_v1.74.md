# v1.74.0 升级说明（减法批次 7）

> 发布日期：2026-11-28 ｜ 上一版本：v1.73.0 ｜ 迁移不可逆（删除 `users.trial_count`），升级前请先复制 `data/newrock.db`。

## 1. 一句话

彻底删除「公共 Key 免费试用」与公共 Key 兜底：LLM 路由只保留**本人私有 Key / 超管 `.env` 兜底**两条路；普通用户无私有 Key 直接 403。同步删除 `users.trial_count`、`TRIAL_EXHAUSTED`、前端试用状态条，并清理 8 处已核查死代码。

## 2. 行为变化（可见）

| 位置 | 变化 |
|---|---|
| 模型配置中心 | 删除蓝色「公共 Key 免费试用剩余 N/3 次」状态条；`refreshModelTrialBar` / `#model-trial-bar` / `#model-trial-text` 全部下线 |
| AI 润色 | 普通用户未配置私有 Key → `403`「请先在「模型配置中心」配置自己的 API Key」；不再自动借用超管模型或系统 Key |
| 超管 | 仍可使用自己的模型；无私有 Key 时继续用 `.env` 的 `DEEPSEEK_API_KEY` 兜底 |
| 账号信息 | `GET /api/auth/me` 只返回 `{id,username,role}`，不再有 `trial_count/trial_limit` |
| 错误码 | `403 TRIAL_EXHAUSTED` 删除；前端「额度耗尽 → 自动弹模型中心」逻辑删除 |

## 3. 后端变化（server.js）

- 删除 `TRIAL_LIMIT`、`getActiveAdminModel`、`consumeTrialOrThrow`、`rollbackTrial`。
- `chatCompletion(config, messages)` 删除 `purpose` 形参；只保留：
  1. 本人激活模型 + 可解密 Key；
  2. 超管无私有 Key → `.env` 兜底。
  普通用户无私有 Key → `httpError(403, '请先在「模型配置中心」配置自己的 API Key')`。
- 删除 public / public-env 分支、`usingTrial`、试用计数回滚、日志 `trial+1` 及相关注释。
- `publicUser()` 只保留 `id/username/role`；建表 `users`、超管种子、建号 INSERT 去掉 `trial_count`。
- 死代码清理：
  - `refreshAdminUserId`、`ADMIN_USER_ID` 初始化块；
  - `deleteCompanyCascade`；
  - `assertProjectWritableByRow`（含 2 处调用）；
  - `requestChatCompletion` 的 options 分支（只留 `timeoutMs`），删除未用的 `startedAt` 与 `try/catch{throw}`；
  - `canReadCompany`（`/api/companies/pin` 内联为 `canAccessOwner`）；
  - `decorateProjectsForUser`（`/api/projects` 内联）；
  - `LAYER_ORDER` + 多层 `assemblePrompt` 简化（取首层 content）；
  - 白名单 `/api/auth/register`；
  - logout 未使用的 `const user`；
  - 文件/包描述去掉「多租户」。
- 版本：`APP_VERSION`、`package.json`、`package-lock.json` 统一 `1.74.0`。

## 4. 前端变化（public/index.html）

- 删除 `#model-trial-bar`（原 1086–1090）与 CSS `.model-quick-link`（原 389/390、564 分组）。
- 删除 `refreshModelTrialBar()`（原 3417–3441）与 3 处调用（打开模型中心 / 设为当前 / 删除模型）。
- 删除 `maybeHandleTrialExhausted()`（原 3497–3508）与润色调用。
- 删除 `.btn-success/.btn-warning` hover 分组（仅留 `.btn-secondary`）。
- 删除 `#model-quick-key-btn` 死查找与 `model.display_name` 回退。
- 事件处理函数仍 **60 个**；`index.html` 4110 → **4056 行**。

## 5. 迁移 v1.74（启动时自动执行）

1. 探测 `users` 是否存在 `trial_count` 列；不存在则**整段跳过**（幂等，二次启动零 `[v1.74]`）。
2. `wal_checkpoint(TRUNCATE)` → 复制 `data/backups/manual/pre-v1.74-<stamp>.db`（含非空 `-wal`）。
3. 事务内 `ALTER TABLE users DROP COLUMN trial_count;`。
4. 日志：`[v1.74] 迁移前数据库副本` / `[v1.74] 已删除列: users.trial_count` / `[v1.74] 数据库升级完成（移除公共 Key 免费试用）`。
5. 失败只 `console.error('[v1.74] 数据库升级失败…')`，服务继续运行，数据不变。

## 6. 升级步骤

```powershell
# 1. 停服
netstat -ano | findstr :3100
Stop-Process -Id <PID> -Force
# 2. 手工备份（双保险）
Copy-Item data\newrock.db data\newrock.db.pre-v1.74
# 3. 启动
npm start
# 4. 验证
curl http://127.0.0.1:3100/api/health      # 期望 1.74.0 / db_ok
```

## 7. 回滚

停服 → 用 `data/backups/manual/pre-v1.74-*.db` 覆盖 `data/newrock.db`（删 `-wal` / `-shm`）→ `git checkout <v1.73 提交>` → 重启。`DROP COLUMN` 不可逆，只能靠备份回退。

## 8. 验证结果

见 `QA_REPORT_v1.74.md`：冒烟 **121/121**、DOM **125/125**、事件 **60**、隔离库迁移两遍 **29/29** 且第二次零 `[v1.74]`；生产迁移 8 表 / `users` 7 列 / health `1.74.0`。
