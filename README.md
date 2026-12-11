# Sticker Studio · 贴纸上架助手

为独立贴纸卖家做的免费小工具。上传一张图或输入一句话，浏览器端自动去背景，
导出 **2800×2800 透明 PNG**（Redbubble 贴纸规范），并自动生成上架用的
**标题、15 个标签、商品描述**，一键下载全部上架材料。

参赛：AWS Amplify “Amplify Your Ideas” hackathon，类别 **#commercial-potential**。
截止：2027 年 1 月 15 日 23:59 PST（北京时间 1 月 16 日 15:59）。

## 功能

| 功能 | 说明 |
| --- | --- |
| 上传图片 | 拖放或选择 JPG / PNG / WebP |
| AI 一键去背景 | `@imgly/background-removal`，ONNX 模型在浏览器本地跑，不上传图片 |
| 手动去底色 | 点预览图取色 + 容差滑杆，边缘连通洪水填充（只清背景，不伤主体） |
| 输入一句话 | 生成文字贴纸（粗圆体 + 白色描边，经典贴纸造型），可调颜色和底色形状 |
| 上架文案 | 按 Redbubble 规范自动生成英文标题、15 个标签、描述，中英文输入都支持，可再编辑 |
| 一键下载 | ZIP 内含 2800×2800 透明 PNG + `listing.txt`（标题/标签/描述） |

## 隐私与成本

- **图片不上传服务器**：去背景、渲染、导出全部在浏览器本地完成。
- **运行成本 $0**：纯静态站，无后端，不用 Lambda / Bedrock 等计费服务；不调用任何付费 API。
  如需 AI 生图，用户自带 API key（本版本未接入生图，文字贴纸本地渲染）。
- **Amplify 免费层**：静态托管，免费层约 1000 构建分钟/月、5 GB 存储、15 GB 流出/月
  （首 12 个月）。本站无构建步骤，构建分钟消耗为 0。

## 本地运行

```bash
# 任意静态服务器即可，例如：
python3 -m http.server 8000
# 打开 http://localhost:8000
```

直接双击打开 `index.html` 也能用，但 AI 去背景的 CDN 模块在 `file://` 下可能被浏览器拦截，
建议用本地服务器。

## 部署到 Amplify（免费层）

### 方法 A：控制台拖放部署（最快，不用 Git）
1. 打开 AWS Amplify 控制台 → **Host web app** → **Deploy without Git provider**。
2. 把本目录的 `index.html`、`app.js`、`styles.css`、`amplify.yml` 打包成 ZIP 上传。
3. 得到公开 URL（如 `https://main.xxxxx.amplifyapp.com`），评审期间保持在线。

### 方法 B：连接 GitHub 仓库
1. 新建公开 GitHub 仓库，把本目录文件上传（网页上传即可）。
2. Amplify 控制台 → **Host web app** → 选 GitHub → 选仓库和分支。
3. 构建设置用仓库里的 `amplify.yml`（无构建命令，直接发布根目录）。

> 注意：不要动账号里那 $120 额度，那是三台 Lightsail 服务器半年的钱。
> 部署前确认 Amplify 用量在免费层内；一旦接近上限就停下。

## Agent Toolkit 证明（Amplify skill）

已安装：AWS Agent Toolkit 的 `aws-amplify` skill（v3），来源官方仓库
`aws/agent-toolkit-for-aws`，装在 agent 的 custom-skills 目录
（`~/workspace/custom-skills/aws-amplify/`，含 SKILL.md 与 references/）。
安装方式：`git clone` 官方仓库后手动复制（`npx skills add` 曾被系统风控拦截，
后改手动安装，用户知情同意）。

用 skill 的部署指引复核过本应用：
- 部署前清单：部署 ZIP 只含 5 个静态文件，无 `.env`、无密钥、无大文件
- 纯静态站，无构建步骤，构建分钟消耗 0，免费层内
- 公开 URL 为 HTTPS，应用名 `sticker-studio` 符合命名规则
- 上线后实测：首页与 app.js 均返回 HTTP 200
- 无后端，skill 的后端/数据库规则不适用

说明：应用主体是直接写的，skill 用于部署验证，不是代码生成；skill 的 Gen 3
CLI 流程（`aws amplifygen3` + `amplify.jsonc`）不适用本项目，本项目走控制台
手动部署 + `amplify.yml`。

## 上架文案的依据

标题、标签、描述的生成规则来自阿里 2026-12-10 第一批 6 张猫咪贴纸的真实上架文案
（Redbubble 店铺 `lixue-007`，标题如 “Cute Orange Tabby Cat Waving Hello Kawaii Sticker”，
每款 15 个标签）。实测要点已写入工具提示：Redbubble 默认分成 **10.0%**（不是 20%）。

## 文件结构

```
index.html      应用页面（中文界面，英文上架文案）
styles.css      样式
app.js          全部逻辑（去背景 / 文字贴纸 / 文案生成 / 导出）
amplify.yml     Amplify 构建配置（无构建步骤）
README.md       本文件
```

## 提交清单（对照官方要求）

- [x] Agent Toolkit 证明（见上）— aws-amplify skill v3 已安装并用于部署验证
- [x] Amplify 部署 + 公开 URL（评审期间在线）— https://main.d1c6uezgpwvuj9.amplifyapp.com
- [x] GitHub 公开仓库 + README（本文件）— https://github.com/lixue-007/amplify-sticker-studio
- [ ] 演示视频（< 3 分钟）
- [ ] 文章（500+ 词）— 草稿见 article.md，待发布到 Builder Center
- [ ] 类别标签：#commercial-potential
- [ ] Builder Center 注册 + 项目提交（2027-01-15 截止）

## License

MIT License — 详见仓库根目录 `LICENSE` 文件。
