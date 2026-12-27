# 发布学期清单

日常修改和测试只用合成示例。以下步骤仅供获准发布学期清单的维护者使用。

## 生成单文件

原始 Excel 和转换后的 JSON 放在被 Git 忽略的 `data/`。每个学期单独命名。先检查是否含个人选课记录、学号、联系方式、私有链接或无关备注。

```sh
python -m pip install pandas xlrd openpyxl
python scripts/import-catalog.py data/课程清单.xls --capacity data/容量汇总.xlsx --term 2026-2027-2 --out data/2026-2027-2.json
node scripts/build-standalone.mjs --catalog data/2026-2027-2.json
```

可选参数 `--capacity` 指向按栏目分类的汇总表。只用教学班号匹配容量，核对课程编号与已选人数，多时段重复行不重复计数。容量冲突、人数不符或学期不符时停止导入。没有容量时，按课程分类和通知单类别分组，至少有 10 个不同教学班才用容量中位数，样本不足时生成模拟余量。省略汇总表时全部使用模拟生成。

本地打开 `.local/hnu-选课模拟器-2026-2027-2.html`，核对学期、课堂数、时段和选退课。构建只替换数据，页面逻辑与 `index.html` 相同。加载、查询和导入不需要网络。

## GitHub Pages

在仓库启用 GitHub Actions 部署 Pages。确保当前 GitHub CLI 账号可以管理该仓库的 github-pages 环境，当前分支与远端 main 一致。

```sh
node scripts/publish-pages.mjs data/2026-2027-2.json
```

脚本将压缩后的清单临时传入 Pages 环境。工作流校验 HTML 的 SHA-256 后，只发布一个入口文件。发布结束检查运行结果、环境中无残留的 `PAGES_CATALOG_` 临时值、部署中间产物已清理。在线核对下载件与本地成品的 SHA-256。

任何访问者都可以保存网页和读取清单。不要把含真实数据的 HTML、源表或转换件提交到任何分支、PR、Release 或公开反馈。普通源码推送只运行检查，不会将示例数据部署到线上。

## 可选的匿名统计

官方线上版使用独立的 Cloudflare Worker。更新 Pages 不会更新 Worker。自行部署或直接打开本地 HTML 时默认不启用统计。

维护者通过 Cloudflare 创建 D1 数据库，执行 `worker/schema.sql`，再把 `worker/index.mjs` 作为模块部署。绑定 D1 为 `DB`，绑定速率限制器为 `LIMIT`（独立命名空间，每个限流键每 60 秒 120 次）。关闭 Worker 请求日志。无需自定义域名。

`GET /stats` 返回北京时间今日和累计值。`POST /stats` 仅接受指定来源、最多 512 字节的纯文本 JSON 计数。域名变更时同步调整 Worker 的来源、页面路径判断、接口地址和 CSP。来源检查与限流仅减少滥用，不能验证每次计数都来自真实用户。
