# 发作记录（Web / PWA）

家庭癫痫**发作串次日记**的静态网页版，功能对齐微信小程序 `wechat-seizure-diary`。数据仅保存在本机浏览器（localStorage + IndexedDB 视频），适合 GitHub Pages、iPhone Safari「添加到主屏幕」。

## 功能概览

- 底部导航：首页 | 记录 | 报告 | 我的
- 首页快捷：发作串次、每日用药、调药记录（无「检测记录」）
- 串次表单：开始/结束时间、三类发作（强直/肌阵挛/其他）、情境多选芯片、视频本地保存、备注
- 每日用药：按当前调药方案早/中/晚打卡，仅记录服用时间
- 报告：按日（串次/总次数/分类型 + 调药竖线标记）、按时刻、关联统计；导出 JSON/CSV
- 我的：患者名、家人同步、演示数据、样例 Markdown 导入、导入导出、家庭成员

## 本地运行

本项目为**零构建**静态站，用任意静态服务器即可（ES modules 不能直接用 `file://` 打开）。

```bash
cd seizure-diary-web
# Python
python3 -m http.server 8080
# 或 Node
npx --yes serve -l 8080 .
```

浏览器打开：http://127.0.0.1:8080/

iPhone 同一局域网可用电脑 IP 访问，Safari → 分享 → **添加到主屏幕**。

## 发布到 GitHub Pages

1. 新建 GitHub 仓库，把本目录内容推到 `main`（推荐把站点文件放在仓库根，或使用 `docs/`）。
2. 仓库 **Settings → Pages**：
   - Source：Deploy from a branch
   - Branch：`main`
   - Folder：`/docs`（若使用下方 `docs/` 副本）或 `/ (root)`（若根目录即站点）
3. 保存后等待一两分钟，访问 `https://<用户名>.github.io/<仓库名>/`
4. 建议在站点根放置空文件 `.nojekyll`（本仓库已包含），避免 Jekyll 处理静态资源。

### 使用本仓库自带的 `docs/`

```bash
# 若你改了源文件，同步到 docs 再提交：
rsync -a --delete --exclude docs --exclude '*.tar.gz' ./ docs/
# 或重新解压/复制整包后推送
```

Pages 选择 **main /docs** 即可。


## 云同步（Supabase · 可选）

未配置时应用**完全离线本地**可用（现有行为），「我的」页显示横幅「未配置云同步」。

### 一次性配置

1. 在 [supabase.com](https://supabase.com) 创建免费项目  
2. SQL Editor 中执行仓库内 `supabase/schema.sql`  
3. Authentication → Providers：开启 Email（密码与/或 Magic Link）  
4. Project Settings → API：复制 **Project URL** 与 **anon public** key  
5. 任选其一写入配置（**不要提交真实 key**）：
   - 复制 `js/config.local.js.example` → `js/config.local.js` 填入（已 gitignore）
   - 或在应用「我的 → 云同步」临时保存到本机 localStorage  

### 使用流程

1. 「我的」填邮箱密码：第一个人点「注册」自动建家庭；家人填邀请码后点「加入家庭」  
2. 同步后邀请码显示在「我的 → 家人同步」，可复制给家人  
3. 推送本机串次 → 其他设备拉取；可开启「串次实时同步」（轮询约 8 秒）  
4. 增量范围：客户端已同步 **auth + 家庭 + clusters + regimens + daily_doses**（LWW + 轮询）；RLS 策略仍需按家庭成员收紧  

### 家人如何同步

- 各自打开网址 →「我的」填邮箱密码和邀请码，点「加入家庭」  

## 隐私说明

- **不要**把真实患者 JSON、CSV、视频或含 PHI 的导出文件提交到 Git 仓库。
- 演示数据与 `sample/diary-sample.js` 仅为样例。
- 所有业务数据默认只在用户设备本地；可选 Supabase 同步。家庭邀请码在 localStorage / 云端，非正式高权限体系。
- `js/config.local.js` 已 gitignore，勿提交 anon key。
- 清空站点数据：浏览器设置中清除该站点的本地存储 / IndexedDB，或在「我的」里点清空。

## 目录结构

```
index.html
css/app.css
js/          # ES modules：storage / importers / pages…
sample/      # 样例 Markdown 导出字符串
icons/       # PWA / Apple Touch 图标
manifest.webmanifest
service-worker.js
docs/        # 可选：GitHub Pages 源
NOTES.md     # 限制与差异说明
```

## 与小程序的关系

字段与存储键名（`ssd_*_v1`）刻意对齐，便于日后同一套 JSON 互通。Web 版无微信登录与云开发；详见 `NOTES.md`。
