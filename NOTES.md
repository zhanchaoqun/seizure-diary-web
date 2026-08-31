# 限制与差异（Web vs 微信小程序）

## 已对齐

- 发作类型仅三种：强直（全身抖）、肌阵挛（伸手）、其他
- 串次表单字段顺序与芯片选项（吃饭/睡醒/运动/场景/诱因/前后症状等）
- localStorage 键与结构：`ssd_clusters_v1` 等
- Markdown / JSON / CSV 导入导出逻辑（自小程序 utils 移植）
- 报告：按日、按时刻、关联；调药日期竖线标记
- 家庭成员本机模型（创建 / 密码加入 / 管理员）
- 访问门禁：站点密码 = 现有 Supabase 账号；本机记住设备。无家庭/邀请码/注册界面。忘记密码走邮件恢复。

## 云同步（可选 · Supabase）

- 未配置 URL/anon key 时完全离线可用，页面横幅「未配置云同步」
- 配置后：邮箱注册/登录/魔术链接 → 创建或加入云家庭 → 串次推送/拉取 → 轮询式「实时」同步（约 8s）
- 用药 / 调药表已在 `supabase/schema.sql` 建好；客户端 sync 已接入（clusters / regimens / daily_doses）。剩余注意点：LWW 合并 + 轮询实时
- **勿**把 `config.local.js` 或真实 anon key 提交到公开仓库

## 已知限制

1. **无微信登录 / 无云开发默认后端**：跨手机同步需自建 Supabase（见 README）或导出 JSON。
2. **本机家庭仍可用**：加入密码在浏览器 localStorage；云家庭用 invite_code + RLS。
3. **视频**：小程序存 USER_DATA_PATH；Web 存 **IndexedDB**。JSON 导出只含元数据，不含二进制。清除站点数据会丢视频。
4. **PWA 离线**：Service Worker 缓存壳与脚本；云同步需网络。
5. **iOS 限制**：Safari「添加到主屏幕」后，存储相对独立；卸载图标或清缓存可能导致数据丢失，请定期导出备份。
6. **无「检测记录」入口**：与当前小程序产品范围一致。
7. **图表**：使用 Canvas 自绘，未引入 Chart.js（可按需再加 CDN）。
8. 访问密码：进入前校验设备会话或 Supabase 会话；「退出本机」清除会话。

## 安全与隐私

- 勿提交真实患者数据到公开仓库。
- 家庭邀请码与 Supabase anon key 均勿当作高权限凭证；anon key 依赖 RLS。
