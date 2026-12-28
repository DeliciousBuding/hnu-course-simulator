# 发布学期清单

日常修改和测试只用合成示例。以下步骤仅供获准发布学期清单的维护者使用。

## 生成单文件

原始 Excel 和转换后的 JSON 放在被 Git 忽略的 `data/`。每个学期单独命名。先检查是否含个人选课记录、学号、联系方式、私有链接或无关备注。

```sh
python -m pip install pandas xlrd openpyxl
python scripts/import-catalog.py data/课程清单.xls --capacity data/容量汇总.xlsx --term 2026-2027-2 --out data/2026-2027-2.json
python scripts/attach-curriculum.py data/2026-2027-2.json data/curriculum data/classified.json --source data/课程清单.xls --summary data/容量汇总.xlsx
node scripts/build-standalone.mjs --catalog data/classified.json
```

原始清单提供考核方式和开课名单。分类汇总工作簿应含全校教学班总表、班级课表全量、体育课程和两版通识分类。按教学班号及课号核对课程属性，通识模块按课号匹配。班级课表缺少未排时间的课堂，因此不能用它替换原始清单。新学期如栏目变动，先检查表头和对照结果。

如有已复核的学期匹配结果，在上述命令中加 `--reviewed data/reviewed-index.json`。索引按学期、专业年级、课号对应方案版本、类别和建议学期。导入时会再次核对开课名单，只在课程详情中显示，不改变容量、学分或选课资格。组合与区间课号保留原始出处，仅匹配实际开出的成员课号。旧版方案没有建议学期时留空。

培养方案和专项清单仅保存在忽略目录。将各专业正式方案的课程表导出为 UTF-8 文本，文件名为专业简称加两位年级，例如 `示例专业24.txt`。另备 `special.json`，含 `term` 和按通知及附件整理的课程编码数组 `history`（四史）、`ideology`（选择性必修）、`language`（分级外语）、`foreign`（外语类通识）、`second`（二外）。重叠时以靠后的专项为准。年级规则按本次春季通知配置，换学期时需核对。生成后复核同年级开课名单、专项和方案内课号，禁止提交含数据的构建产物。无需提供培养方案文本即可按开课名单推断，只有专项清单时保留 special.json 即可。

可选参数 `--capacity` 指向按栏目分类的汇总表。只用教学班号匹配容量，核对课程编号与已选人数，多时段重复行不重复计数。容量冲突、人数不符或学期不符时停止导入。没有容量时，按课程分类和通知单类别分组，至少有 10 个不同教学班才用容量中位数，样本不足时生成模拟余量。省略汇总表时全部使用模拟生成。

本地打开 `.local/hnu-选课模拟器-2026-2027-2.html`，核对学期、课堂数、时段和选退课。构建只替换数据，页面逻辑与 `index.html` 相同。加载、查询和导入不需要网络。

## GitHub Pages

在仓库启用 GitHub Actions 部署 Pages。确保当前 GitHub CLI 账号可以管理该仓库的 github-pages 环境，当前分支与远端 main 一致。

```sh
node scripts/publish-pages.mjs data/classified.json
```

脚本将压缩后的清单临时传入 Pages 环境。工作流校验 HTML 的 SHA-256 后，只发布一个入口文件。发布结束检查运行结果、环境中无残留的 `PAGES_CATALOG_` 临时值、部署中间产物已清理。在线核对下载件与本地成品的 SHA-256。

任何访问者都可以保存网页和读取清单。不要把含真实数据的 HTML、源表或转换件提交到任何分支、PR、Release 或公开反馈。普通源码推送只运行检查，不会将示例数据部署到线上。

## 可选的匿名统计

官方线上版使用独立的 Cloudflare Worker。更新 Pages 不会更新 Worker。自行部署或直接打开本地 HTML 时默认不启用统计。

维护者通过 Cloudflare 创建 D1 数据库，执行 `worker/schema.sql`，再把 `worker/index.mjs` 作为模块部署。绑定 D1 为 `DB`，绑定速率限制器为 `LIMIT`（独立命名空间，每个限流键每 60 秒 120 次）。关闭 Worker 请求日志。当前线上入口为子域名 `hnu-stats.delicious233.com`，配置变更时同步更新 Worker 的来源、页面路径判断、接口地址和 CSP。

`GET /stats` 及含访问计数的写入只返回 `today` 和 `total`。其余成功写入返回 204。`POST /stats` 只接受指定来源、最多 1024 字节的纯文本 JSON 计数。来源检查和限流不能验证每次计数都来自真实用户。

详细数据直接在 D1 控制台查询。旧库升级时先用 `PRAGMA table_info(daily)` 核对 `worker/schema.sql`，新增列按原定义补齐，保留历史数据。下例返回近 30 个自然日的逐日数据，改为 -6 days 可查近 7 天。

```sql
SELECT day, browserDays, firstVisits, views,
       normal + rush + super + drills AS practices,
       attempts, successes, round(100.0 * successes / nullif(attempts, 0), 1) AS success_pct,
       queries, queryFailures, drops, conflicts, full, creditCap, timeouts, errors
FROM daily
WHERE day >= date('now', '+8 hours', '-29 days')
ORDER BY day DESC;
```

`firstVisits` 是首次访问浏览器，`browserDays` 是当日访问浏览器。旧版未采集的指标没有回填。小、中、大屏按页面加载时的 CSS 宽度分档，分界为 600 和 1024 像素。提交超时和成功可以同时计数。


## 排查前端异常

先在 D1 执行最新的 `worker/schema.sql`，再部署 Worker，最后发布 Pages。旧页面仍可只上报 errors 总数。新页面的异常在原有批次内发送，D1 将当日同一位置的次数合并；无异常的批次不写明细表。

```sql
SELECT day, build, kind, error_type, phase, screen, line, hits
FROM client_errors
ORDER BY day DESC, hits DESC LIMIT 30;
```

版本号是内联程序正文的 8 位十六进制校验值，与浏览器或用户无关。用对应版本的模拟器控制台执行 `hash32(document.scripts[1].textContent).toString(16).padStart(8,'0')` 核对。行号指向当次发布的 HTML，0 表示没有可核对的本页位置。screen 的 s、m、l 对应三档窗口宽度；kind 为 js 或 promise。明细条数有上限，不要求总和等于历史 errors 总数。
