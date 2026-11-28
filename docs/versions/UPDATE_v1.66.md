# 升级说明 v1.65.1 → v1.66.0

> 生成：2026-11-27｜适用：`D:\prompt-studio`｜无表结构变更

## 一、版本与范围

| 项 | 内容 |
|---|---|
| 版本 | `1.65.1` → **`1.66.0`**（`server.js` `APP_VERSION`、`package.json`、登录页页脚） |
| 路由 | 仍 **84 条**（无新增 / 删除） |
| 数据库 | **无 Schema 变更**；`users.need_change_password` 列保留（不 DROP），仅不再置 1 |
| 依赖 | 无新增 / 无升级 |

## 二、登录页（`public/login.html`）

1. **布局**：单列居中 = 品牌区（卡片外）→ 400px 卡片 → 页脚；背景从纯色改为极弱浅灰径向渐变（`radial-gradient(1400px 900px at 50% 30%, #fff 0%, #f8f9fb 55%, #eef0f4 100%)`），卡片 18px 圆角 + 多层柔和阴影。
2. **品牌**：由「logo 与 AI Workbench 同行 baseline」改为**纵向堆叠**——`logo.png`（40px，移动端 32px，`mix-blend-mode: multiply`）作主标题居中；`AI Workbench` 作**大写品牌标签**副标题（14px / 700 / `text-transform:uppercase` / `letter-spacing:.10em` / `color:#0c479b`，取 logo「迅」字核心像素 (12,71,155)；`opacity:.8`，白底合成色约 (61,108,175)；`font-family` 显式 `"Segoe UI"`，避免 Windows 上被微软雅黑拉丁字形接管），位于 logo 正下方；移动端 12px / `.08em`。
   正文 body 字体栈同步改为 `system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", …`，中文仍回落雅黑。
3. **密码眼睛**：新增 `#toggle-password`，内含 `#eye-open` / `#eye-off` 两个线性 SVG；点击切换 `input.type` 与图标，同步 `aria-label`（显示密码 / 隐藏密码）与 `aria-pressed`；按钮 `type="button"`，不触发提交。
4. **选项行**：`.form-options` Flex 两端对齐；左侧原生 `checkbox`「记住我」（`accent-color` 品牌色），右侧「忘记密码？」文字链接按钮。
5. **忘记密码**：系统无自助重置，点击只在 `#msg` 显示「忘记密码请联系管理员重置」（`.msg.info` 灰色），不发请求、不跳转、不展示默认密码。
6. **记住我**：勾选后账号写入 `localStorage['nr_remember_username']`，下次打开自动回填并勾选（try/catch 降级，隐私模式不影响登录）；**不保存密码**。
7. **移除首登改密面板**：删除 `#pwd-panel`、`.pwd-tip`、`#pwd-*`、`pendingUser` 与 `afterLogin` 改密分支；登录成功（或注册成功）一律直接进首页。

## 三、服务端行为（`server.js`）

- `POST /api/auth/login` 新增可选 `remember`（布尔）：`regenerate` 后设 `req.session.cookie.maxAge`，`true` → **30 天**（2592000s），否则 **2 小时**（7200s，与旧版一致）。
- `publicUser()`、`toAdminUserRow()` **移除** `need_change_password` 字段；`/api/auth/login|register|me` 与 `/api/admin/users` 响应不再包含它。
- 管理员建号：写入 `need_change_password=0`，提示 `账号已创建`（原「首次登录需修改密码」）。
- 管理员重置密码：写入 `0`，提示 `密码已重置为 123456，该账号在线会话已失效`（原「下次登录需修改密码」）。
- 种子超管：`need_change_password=0`，启动日志去掉「首次登录需修改密码」。
- **保留** `/api/auth/change-password`（仍将标记清零，API 兼容）；`need_change_password` 列保留，历史值 1 无消费者、不影响界面。

## 四、升级步骤

1. 建议先「立即备份」（本版无库变更，可跳过；备份策略仍为每日 10:00 / 保留 7 份 / 启动前快照关闭）。
2. 拉取代码后重启 3100：先 `cmd /c "netstat -ano | findstr :3100"` 找 PID → `Stop-Process -Id <PID> -Force` → **用户在本机双击** `autostart/start-newrock-silent.vbs` → 轮询 `/api/health` 期望 `1.66.0`。
3. 浏览器 Ctrl+F5 强刷登录页（静态资源可能被缓存）；确认页脚显示 `AI Workbench v1.66.0`。
4. 用 `admin / newrock123`（或其他默认密码账号）登录，应**直接进入首页**，无任何改密提示。

## 五、验证（本版实测）

- `node scripts/smoke-v1.65.mjs` → **150 / 150**
- `.qa-test\run-dom.ps1` → **146 / 146**
- `node scripts/qa-button-inventory.mjs` → **113**
- `node scripts/qa-wording.mjs` → 白名单外 **0 条**
- headless Edge 截图 + Pillow 量测（1280×900）：卡片 / 按钮中心 639.5（页心 640），副标题中心 639.0（偏 1px，字母右边界视觉补偿）、墨迹宽 121px、核心色 `(12,71,155)` = `#0c479b`；按钮 `(77,107,254)`。

## 六、回滚

- 纯代码回滚：`git revert` 本版提交即可回到 v1.65.1（登录页恢复「同行品牌 + 首登改密」；`remember` 参数被旧后端忽略，无副作用）。
- 无数据库迁移，无需回滚数据；`need_change_password` 列在旧版仍可正常使用（旧版会重新把新建号置 1）。

## 七、注意事项

1. **默认密码不再提醒是产品决定**：所有账号可用默认密码直接登录，不强制也不提示修改；安全前提仍是「仅可信内网、未做 HTTPS」。
2. **「记住我」30 天受 MemoryStore 限制**：会话存进程内存，服务重启后仍需重新登录；该时长只对勾选后新发起的登录生效。
3. 本机 DSH 沙箱会杀掉命令结束时仍存活的子进程，**生产实例必须由用户双击 vbs 启动**；agent 只能用后台作业临时托管。
4. 登录页 `<title>` 仍为「NewRock AI Workbench · 登录」（全站改名不在本轮范围）。
