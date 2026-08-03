# 临时邮箱 TempMail

简约大方的在线临时邮箱前端，适配 Cloudflare Pages 部署。

## 功能

- 一键获取临时邮箱地址（有效期 10 分钟）
- 实时刷新收件箱，查看邮件列表（发件人 / 标题 / 时间）
- 查看邮件正文内容
- 查看邮件原始内容（RFC 格式）
- 自动刷新（每 30 秒）、倒计时提示、一键复制

## 技术说明

- 纯静态页面（HTML / CSS / JS），无任何构建步骤
- API 来源：小宇API 临时邮箱接口（`https://api.xiaoyu17love.top/API/lsyx.php`）
- CORS 已开放，前端直接请求

## Cloudflare Pages 部署

1. 将本目录推送到 GitHub/GitLab 仓库
2. 在 Cloudflare Dashboard 新建 Pages 项目，连接到该仓库
3. 构建配置：
   - 构建命令：留空（纯静态）
   - 输出目录：`/`（仓库根目录）
4. 保存并部署，即可获得 `https://<project>.pages.dev` 访问地址

## 本地预览

```bash
python3 -m http.server 8080
```

然后访问 http://localhost:8080

## API 参数

| 参数 | 必填 | 说明 |
| ---- | ---- | ---- |
| apikey | 是 | API 密钥 |
| type | 是 | getemail-获取临时邮箱 / gettext-获取邮件列表 / getysmail-获取原始内容 |
| uuid | 条件 | type=gettext 时必填 |
| id | 条件 | type=getysmail 时必填 |
