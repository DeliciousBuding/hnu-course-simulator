# 发布学期清单

日常修改和测试只用合成示例。以下步骤仅供获准发布学期清单的维护者使用。

## 生成网页版和离线版

原始 Excel 和转换后的 JSON 放在被 Git 忽略的 `data/`。每个学期单独命名。先检查是否含个人选课记录、学号、联系方式、私有链接或无关备注。

```sh
python -m pip install -r requirements.txt
python scripts/import-catalog.py data/课程清单.xls --capacity data/容量汇总.xlsx --term 2026-2027-2 --out data/2026-2027-2.json
python scripts/attach-curriculum.py data/2026-2027-2.json data/curriculum data/classified.json --source data/课程清单.xls --summary data/容量汇总.xlsx
node scripts/build.mjs --catalog data/classified.json
```

原始清单提供考核方式和开课名单。分类汇总工作簿应含全校教学班总表、班级课表全量、体育课程和两版通识分类。按教学班号及课号核对课程属性，通识模块按课号匹配。班级课表缺少未排时间的课堂，因此不能用它替换原始清单。新学期如栏目变动，先检查表头和对照结果。

如有已复核的学期匹配结果，在上述命令中加 `--reviewed data/reviewed-index.json`。索引按学期、专业年级、课号对应方案版本、类别和建议学期。导入时会再次核对开课名单，只在课程详情中显示，不改变容量、学分或选课资格。组合与区间课号保留原始出处，仅匹配实际开出的成员课号。旧版方案没有建议学期时留空。

培养方案和专项清单仅保存在忽略目录。将各专业正式方案的课程表导出为 UTF-8 文本，文件名为专业简称加两位年级，例如 `示例专业24.txt`。另备 `special.json`，含 `term` 和按通知及附件整理的课程编码数组 `history`（四史）、`ideology`（选择性必修）、`language`（分级外语）、`foreign`（外语类通识）、`second`（二外）。重叠时以靠后的专项为准。换学期时对照新通知核对 `src/domain/semester.ts` 中的批次、日期、年级和学分上限，并同步入口说明与测试。未配置的学期仅提供自由练习，默认上限 26.75 学分。生成后复核同年级开课名单、专项和方案内课号，禁止提交含数据的构建产物。无需提供培养方案文本即可按开课名单推断，只有专项清单时保留 special.json 即可。

可选参数 `--capacity` 指向按栏目分类的汇总表。只用教学班号匹配容量，核对课程编号与已选人数，多时段重复行不重复计数。容量冲突、人数不符或学期不符时停止导入。没有容量时，按课程分类和通知单类别分组，至少有 10 个不同教学班才用容量中位数，样本不足时生成模拟余量。省略汇总表时全部使用模拟生成。

## 一次构建，两份产物

使用 `.node-version` 对应的 Node.js 和 `package.json` 锁定的 pnpm，先运行 `pnpm install --frozen-lockfile`、`pnpm run check` 和 `pnpm run test:e2e`。示例构建写入 `dist/`。指定课程清单后，Vite 在一次编译中生成两份产物，保存在 Git 忽略的 `.local/` 下。

- `site/` 包含 Pages 入口、脚本、样式和带内容哈希的课程 JSON。
- `release/` 包含内嵌相同代码、样式和课程数据的 HTML，以及对应的 `SHA256SUMS.txt`。文件使用英文名，避免 GitHub 重写附件名。
- `build.sha256` 覆盖两份产物。`maps/` 只用于本地异常定位，不发布。

使用本地 HTTP 预览和断网双击分别验证选班、学分、选退课、导入和周课表。发布前核对清单与授权范围。

## 发布稳定版与 GitHub Pages

版本号只维护在 `package.json`。新稳定版修改版本号并与代码一同提交。确认工作区干净、远端 main 与本地一致、检查通过。使用可管理 github-pages 环境的 GitHub CLI 账号运行一次：

```sh
pnpm run release data/classified.json
```

本地上传前与远端读取清单前均检查目标提交在 main 上最近一次 push 的 Check 工作流及其 test 作业。缺失、未完成、跳过或失败都会停止发布。失败时修复后合入主线，或在原 Check 运行上重跑，手动新建的运行不会替代 push 检查。

命令在本地构建校验基线，仅上传一次压缩清单。发布工作流在同一提交上编译一次，核对产物清单及所有文件。缺少对应版本时创建 Release，已存在时校验并复用。工作流从公开下载地址取回附件，校验通过才部署 Pages。发布中断可用同一命令重试。相同版本的附件与当前构建不一致时停止，禁止覆盖旧版本。

日常只更新网页，使用 `pnpm run release data/classified.json --pages-only`。该选项要求当前版本已经存在同学期的可下载附件。切换学期需先更新版本号并发布稳定版。普通 push 只运行检查。

构建作业只读仓库和检查结果。稳定版将 HTML 与校验文件交给独立的 Release 作业，重新校验摘要后才写入。仅更新 Pages 时跳过离线包传递和写入，仍验证既有附件。只有部署作业拥有 Pages 写权限和 OIDC 权限。

命令会清理本次上传的临时密钥、Pages 和离线版中间产物，按 `build.sha256` 校验线上资源。如中断，先检查 github-pages 环境中的 `PAGES_CATALOG_` 密钥和对应运行状态。不要把原始清单、Excel、个人课表或源映射附在 Release 或提交 Git。

入口由 Pages 的 HTTP 缓存控制。JS、CSS、JSON 随内容更换 URL，课程清单按该地址优先使用浏览器缓存。课程清单每次请求限时 8 秒，首次失败自动绕过 HTTP 缓存重试一次。两次均失败后可手动重载，不回退到示例课表。存档按学期独立，第一次打开自动匹配旧版课程摘要键。多个无法确定的旧档不会自动合并。离线文件无法直接读取网页站点的存储，请使用导出导入。

## 可选的匿名统计

官方线上版使用独立的 Cloudflare Worker。更新 Pages 不会更新 Worker。变更统计字段先让 Worker 兼容旧版与新版请求，再更新网页。统计不可用时练习仍须正常工作。自行部署或直接打开本地 HTML 时默认不启用统计。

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

`firstVisits` 是首次访问浏览器，`browserDays` 是当日访问浏览器。支持 Web Locks 时，同时打开的页面由持锁页上报浏览器计数，其他页面只记浏览。持锁页上报失败时可能少计，后续打开会重新尝试。旧版未采集的指标没有回填。小、中、大屏按页面加载时的 CSS 宽度分档，分界为 600 和 1024 像素。提交超时和成功可以同时计数。


## 排查前端异常

先在 D1 执行最新的 `worker/schema.sql`，再部署 Worker，最后发布 Pages。旧页面仍可只上报 errors 总数。新页面的异常在原有批次内发送，D1 将当日同一位置的次数合并；无异常的批次不写明细表。

```sql
SELECT day, build, kind, error_type, phase, screen, line, col, hits
FROM all_client_errors
ORDER BY day DESC, hits DESC LIMIT 30;
```

版本号取入口脚本 SHA-256 的前 8 位。行列从 1 开始，0 表示未知。保留 .local/maps 下对应版本的源映射，仅在本地用 Node SourceMap.findEntry(line-1,col-1) 反查。旧记录不补造列号。screen 的 s、m、l 对应三档窗口宽度，kind 为 js、promise 或 react。只记录预设错误类型和阶段，不上传原文、URL、堆栈或组件树。

升级时先执行 worker/schema.sql 新增的 build_metrics、error_sites 与 all_client_errors，再部署兼容旧请求的 Worker，最后发布前端。旧 client_errors 继续接收旧版明细。新表只按北京时间日、版本和指标聚合，views 是浏览次数，不能用于推算按版本去重人数。旧版没有版本浏览量。加载和存档指标按事件计次，失败时浏览器可能也无法联网。

~~~sql
SELECT day,build,metric,hits FROM build_metrics
WHERE day >= date('now','+8 hours','-6 days')
ORDER BY day DESC,build,metric;
~~~

- loadScript、loadStyle、loadCatalog、bootFailed 分别表示入口脚本、样式表、课程清单、应用初始化失败。
- migrated 是旧存档写入成功，migrationFailed 是读取或迁移失败，reviewNeeded 是需要核对，storageFailed 是保存失败。一个失败可能同时影响迁移和保存。
- open、enter、query、page、sync 依次表示打开选班、进入选课、应用查询、翻页和同步选退课。只计前台从处理开始到下一帧回调的耗时，不含模拟等待，不能当作完整绘制或网络耗时。后缀 fast、medium、slow、long 分别是小于 50、50 至不足 100、100 至不足 200、至少 200 毫秒。
- first_ 和 retry_ 分别统计首次及重试失败原因，取值为 network、timeout、http 加状态码、parse 或 invalid。仅两次均失败才记 loadCatalog。旧版本未自动重试，比较时按版本区分。
- 交互耗时末尾的 s、m、l 对应操作时的屏宽档位（≤600、601–1024、>1024 CSS 像素）。历史无档位记录保留原样。
- catalog_<来源>_<耗时>_<屏宽> 记录成功加载。network 表示有网络传输，cache 表示无传输且有解码数据，unknown 表示证据不足，retry 表示重试恢复。网络传输不等同于首次访问。首轮从资源开始加载（含预加载）计到解析校验结束，重试只计第二次。fast、medium、slow、long 对应小于 200、200 至不足 500、500 至不足 1500、至少 1500 毫秒。

## 访问与练习指标

- 带版本的每次浏览由 Worker 按北京时间计入一个 hour_00 至 hour_23 档位。browser、os、device、env 四组指标来自请求头，每组独立累计，不能相加。embedded 表示识别出的应用内环境，env_other 包括普通浏览器和无法辨认的环境。UA 可能被简化，分类仅为估算。
- result_模式_结果 每条代表一次完成判定的尝试。正常、热门、超级和故障演练分别使用 normal、rush、super、drills。结果包括 successes、full、creditCap、conflicts、silent、rejected、contested、early（未开抢）、duplicate、wrongRound、mathHeld（未退原高数）、lost（请求丢失）。回执丢失在实际结果后附加 _receipt。超时是 lost 与回执丢失的合计，可与成功重叠。Worker 根据结果更新原有每日计数，兼容旧客户端。计算分模式成功率时，只用有结果明细的尝试作分母。
- queryTab_0 到 queryTab_5 按标签顺序记录查询，不含搜索内容。classOpen、classApply、classCancel、classForget 记录选班打开及关闭方式，classMiss 在一次弹窗内曾出现无匹配输入时最多记一次。countdown、courseDetail 记录倒计时启动及课程详情打开次数。
- ready 记录页面导航开始至首页可操作后的下一帧回调，分界为 500、1000、2500 毫秒。新指标从部署后开始记录，不回填历史。
