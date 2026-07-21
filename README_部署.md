# 量化选股 Pro — Vercel 一键部署指南

把 PWA 部署到 Vercel 后，你会得到一个 `https://xxx.vercel.app` 地址，**手机/电脑浏览器打开即用，永不休眠，浏览器通知可用**，彻底告别沙箱「工作空间已停止」问题。

---

## 你需要准备什么

- 一个 Vercel 账号（用 GitHub / GitLab / 邮箱免费注册即可，<https://vercel.com>）
- 不需要服务器、不需要付费（免费额度完全够个人用）

---

## 方案 A：网页拖拽上传（推荐，零命令行，2 分钟上线）

1. **打开** <https://vercel.com>，登录后点右上角 **「Add New...」→ 「Project」**
2. 在「Import Git Repository」页面，**直接看页面底部**，找到 **「Deploy without Git」** 或拖拽区域 —— 不同版本 UI 略有差异：
   - 新版：页面顶部有 **「Deploy」** 按钮，下方有 **「Browse all templates」**，旁边有个上传图标
   - 通用做法：进入 <https://vercel.com/new> 后，把本目录的文件**整体拖到页面中央**的虚线框里
3. 拖入后，Vercel 会自动识别为静态站点，**Project Name** 填 `quant-stock-app`（或任意名）
4. 点 **「Deploy」**，等 10-30 秒
5. 部署成功后，你会看到 **「Congratulations!」** 页面，点击那个 `xxx.vercel.app` 链接 —— **就是你的线上 App 地址**

> 如果网页拖拽入口找不到，用方案 B 更稳。

---

## 方案 B：Vercel CLI 部署（适合后续每次更新代码）

### 1. 安装 Vercel CLI

```bash
npm i -g vercel
```

### 2. 登录

在本目录（含 `vercel.json` 的目录）下执行：

```bash
vercel login
```

按提示选 GitHub/邮箱登录，浏览器会跳转确认。

### 3. 首次部署（预览环境）

```bash
vercel
```

- 问 `Set up and deploy?` → **Y**
- 问 `Which scope?` → 选你的账号
- 问 `Link to existing project?` → **N**
- 问 `What's your project's name?` → `quant-stock-app`（回车默认即可）
- 问 `In which directory is your code located?` → 回车默认 `./`
- 检测到 `vercel.json` 后会自动应用配置
- 等几十秒，输出一个 `https://quant-stock-app-xxx.vercel.app` 预览地址

### 4. 正式上线（生产环境）

```bash
vercel --prod
```

这次会输出正式地址 `https://quant-stock-app.vercel.app`（或带随机后缀），**这个地址就是你的固定 App 入口**。

### 5. 以后每次更新代码

```bash
vercel --prod
```

一条命令重新部署，几秒后线上即更新。

---

## 方案 C：连 GitHub 自动部署（改代码自动上线）

1. 把本目录推到一个 GitHub repo（public/private 都行）
2. <https://vercel.com/new> → 选这个 repo → **Deploy**
3. 以后 `git push` 到 main 分支，Vercel 自动重新部署

```bash
git init
git add .
git commit -m "量化选股 Pro PWA"
git remote add origin https://github.com/你的用户名/quant-app.git
git push -u origin main
```

---

## 部署后必做：开启浏览器通知（金叉提醒）

部署到 https 后，**浏览器通知 API 才真正可用**（localhost 之外需要 https）：

1. 用手机/电脑浏览器打开你的 `xxx.vercel.app` 地址
2. 进入 App → 底部 **「设置」** 标签
3. 找到 **「金叉信号提醒」** 分组 → 点 **「金叉提醒」** 开关
4. 浏览器弹窗问「允许通知」→ **允许**
5. 完成。之后交易时段每 60 秒自动扫描，一旦发现新金叉 → 推送通知 + 应用内提示 + 振动

### iOS 用户额外步骤

iOS Safari 对 PWA 通知支持有限，需 **iOS 16.4+** 并：
1. 用 Safari 打开地址 → 分享按钮 → **「添加到主屏幕」**
2. 从主屏幕图标启动 PWA（不是 Safari 内打开）
3. 在 PWA 内开启通知权限

---

## 常见问题

**Q: 部署后打开是白屏？**
A: 按 F12 看 Console，多半是某个文件路径不对。Vercel 大小写敏感，确认 `index.html` 里引用的 `app.js` / `style.css` / `data.js` 文件名大小写完全一致（当前已对齐）。

**Q: 通知收不到？**
A: 检查 ①地址是 `https://` 开头 ②浏览器通知权限是「允许」③**页面要保持打开或最小化**（无后端 Push，依赖页面活动）④设置里「金叉提醒」开关是开启状态。

**Q: 数据多久更新一次？**
A: 交易时段（工作日 9:25-11:30、13:00-15:00）每 60 秒自动刷新 MACD 扫描；非交易时段用最后一次收盘数据，可手动点「立即扫描」。

**Q: 免费额度够用吗？**
A: 个人用完全够。Vercel 免费版：100GB/月带宽、无限部署、自动 https。

---

## 文件清单

部署需要的核心文件（已在同目录）：

| 文件 | 作用 |
|------|------|
| `index.html` | 入口页面 |
| `app.js` | 主逻辑（扫描/MACD/提醒/K线） |
| `style.css` | 样式 |
| `data.js` | 股票池数据 |
| `manifest.json` | PWA 配置 |
| `vercel.json` | Vercel 部署配置（缓存/头/重写） |
| `.vercelignore` | 排除研究脚本不上线 |

---

> ⚠️ 本系统基于公开市场数据整理，仅供研究参考，不构成投资建议。投资有风险，决策需谨慎。
