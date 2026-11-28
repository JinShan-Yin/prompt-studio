# QA 报告 · v1.66.0（登录页重构 + 移除默认密码提醒）

> 生成：2026-11-27｜更新：2026-11-28（副标题改为 14px/700 大写品牌标签、logo 同色 `#0c479b`、`opacity:.8`，四项测试复跑通过）｜环境：Windows + Node 24 + Edge headless（像素验收）

## 一、结论

| 测试 | 结果 |
|---|---|
| 后端冒烟 `node scripts/smoke-v1.65.mjs` | **150 / 150 通过**（临时目录 `data/tmp/smoke165-*`） |
| 页面全按钮回归 `.qa-test\run-dom.ps1`（jsdom + 3101 + mock LLM） | **146 / 146 通过** |
| 事件清单 `node scripts/qa-button-inventory.mjs` | **113**（只扫 `index.html`，未变） |
| 文案守卫 `node scripts/qa-wording.mjs` | 白名单外 **0 条** |
| API 路由 | **84 条**（启动日志；无新增/删除） |
| 生产健康 | `/api/health` = `1.66.0` / `db_ok` / `mode=lan`（用户双击 vbs 启动的持久实例） |
| 最终复跑 | **2026-11-28 00:27** 全量执行：冒烟 150/150、DOM 146/146、事件 113、文案 0；之后按产品要求两次调整副标题（14px/700 大写 + `#0c479b`，再叠加 `opacity:.8`）并每次复跑，四项始终全绿；生产 `/api/auth/config.version=1.66.0`，`/login.html` 含 `#toggle-password` / `.login-brand-sub` / `#remember-me` / `#forgot-password` 且无 `#pwd-panel` |

本版新增断言：冒烟 +8（remember Cookie 时效 ×2、字段移除 ×2、建号/重置文案 ×2、默认密码直登 ×2）；DOM 登录页段整体重写（新增 18 条、移除 11 条旧断言，总数 139 → 146）。

## 二、功能覆盖

### 2.1 登录页（`public/login.html`）

| 需求 | 实现 | 验证方式 |
|---|---|---|
| logo 居中作主标题 | `header.login-brand`（flex column / center），`img` 40px（移动端 32px） | DOM 断言 + 截图量测：logo 中心 639.5 vs 页心 640 |
| 副标题「AI WORKBENCH」（大写品牌标签，logo 同色，80% 不透明度，正下方） | `.login-brand-sub` 14px/700/`uppercase`/`#0c479b`/`letter-spacing .10em`/`opacity:.8`，字体显式 `"Segoe UI"`（body 字体栈也把 system-ui/Segoe UI 排在雅黑之前） | DOM 断言 CSS 规则 + 像素核心色 `(60,107,174)`（白底合成）、墨迹宽 121px；logo 底 262 → 副标题顶 275 |
| 极简居中卡片 + 柔和悬浮阴影 + 极弱径向渐变 | `.login-card` 400px/18px/多层阴影；body 径向渐变 | 截图：卡片 441–838（398px，含 1px 边框）、卡片中心 639.5；阴影下方像素 `(231,232,235)` 明显暗于背景 `(248,249,251)`；背景角落 `(241–248)` vs 中心 `(251)` |
| 密码眼睛 SVG + type 切换 | `#toggle-password` + `#eye-open/#eye-off`，`toggleAttribute('hidden')` | DOM：两次点击 `password → text → password`，`aria-pressed` / `aria-label` / 图标可见性全部断言 |
| 记住我（原生 checkbox） | `.remember` + `accent-color` | DOM：勾选登录后 `localStorage` 写入；新 JSDOM 预置 localStorage 后回填 + 勾选 |
| 忘记密码？文字链接 | `.link-forgot` 按钮样式文字链 | DOM：点击后 `#msg` 含「联系管理员」且为 `.info` |
| 无「默认密码 / 修改密码」提示 | 删除 `#pwd-panel` 与 `.pwd-tip` | DOM：页面可见文本（排除 `<script>`）不含这两词；`#pwd-panel` 不存在 |
| 注册入口 / 页脚 | 沿用 v1.65.1 行为 | DOM：按 `register_enabled` 断言显示状态、注册/返回切换、页脚含 `1.66.0` |

### 2.2 默认密码零提醒（前后端）

- 前端：登录成功直接 `enterApp()`，无首登改密分支（DOM 断言「无 `#pwd-panel` + msg=登录成功 + `/me` 200」）。
- 后端：`login`/`register`/`me`/`admin/users` 响应无 `need_change_password`（冒烟断言）；建号提示「账号已创建」、重置提示不含「修改密码」（冒烟断言）；重置后用 `123456` 直接登录并访问 `/api/auth/me` 成功（冒烟断言）。

### 2.3 记住我（会话时长）

- 未勾选：`Set-Cookie` 的 `Expires` ≈ now + 2h（容差 10 分钟）——冒烟通过。
- 勾选：`Expires` ≈ now + 30 天（容差 1 天），且该会话可直接访问 `/api/auth/me`——冒烟通过。
- 说明：express-session 只下发 `Expires`，不下发 `Max-Age`，因此断言解析 `Expires`。

## 三、像素量测（1280×900，`.qa-test/login-v166-final.png`）

| 指标 | 期望 | 实测 |
|---|---|---|
| 页面中心 x | 640 | 640.0 |
| 卡片中心 / 宽度 | 640 / 400 | **639.5**（偏 0.5px）/ 398px（去掉 1px 边框） |
| logo 中心 x | 640 | **639.5** |
| 副标题中心 x | 640 | **639.0**（偏 1px，字母右边界视觉补偿） |
| 副标题核心色 | `#0c479b` @ `opacity:.8` → ≈(61,108,175) | **(60,107,174)**（白底合成） |
| 副标题墨迹宽 / 字高 | — / ≈10px | 121px / 10px（14px 大写） |
| logo 底 → 副标题顶 | ≈10px（CSS gap） | 13px（含字形内边距） |
| 按钮 | 宽 338 / 高 46 / `#4d6bfe` | 338 × 46 / **(77,107,254)** |
| 背景渐变 | 极弱 | 角落 (248,249,251) / (241,243,246)，中心 (251,252,253)；最大差 10 |
| 卡片阴影 | 柔和可见 | 卡片下方 14px 处 (231,232,235)，背景 (248,249,251) |

截图命令（Edge 的 mojo 命名管道需要完整权限，沙箱内会 `FATAL platform_channel`）：

```powershell
msedge.exe --headless=new --disable-gpu --hide-scrollbars --window-size=1280,900 `
  --user-data-dir=.qa-test\edge-v166e --screenshot=.qa-test\login-v166-final.png `
  http://127.0.0.1:3100/login.html
```

> 移动端：`--window-size=390,844` 会被 Chromium 最小窗口宽度（约 500px）放大后裁剪，首图右侧被截断，不作为验收依据；响应式规则（≤520px：卡片 100%、logo 32px、副标题 12px / `.08em`）由 DOM/CSS 断言覆盖，建议在真机或可设置视口的浏览器人工抽查。

## 四、复跑方式

```powershell
cd D:\prompt-studio
node scripts/smoke-v1.65.mjs                        # 期望 RESULT pass=150 fail=0
powershell -NoProfile -ExecutionPolicy Bypass -File .qa-test\run-dom.ps1   # 期望 RESULT pass=146 fail=0
node scripts/qa-button-inventory.mjs                # 期望 113
node scripts/qa-wording.mjs                         # 期望 白名单外 0 条
```

## 五、遗留与限制

1. 生产 3100 的持久进程**只能由用户双击** `autostart/start-newrock-silent.vbs` 启动：本机 DSH 沙箱会在命令结束时杀掉 agent 拉起的子进程（wscript / Start-Process / ShellExecute 均实测被杀）。
2. 移动端 390px 精确视口截图受 Chromium 最小窗口宽度限制；建议真机抽查一次。
3. `<title>` 仍为「NewRock AI Workbench · 登录」；全站品牌改名不在本轮。
4. 「记住我」30 天受 MemoryStore 限制，服务重启后失效。
