# 发布学期清单与运维说明

日常开发与测试仅使用合成示例，按 [贡献指南](../CONTRIBUTING.md#本地验证) 验证。以下步骤供获准发布学期清单的维护者使用。

## 生成网页版和离线版

原始 Excel 与转换后的 JSON 放在被 Git 忽略的 `data/`，按学期命名。导入前确认不含个人选课记录、学号、联系方式、私有链接或无关备注。

```sh
python -m pip install -r requirements.txt
python scripts/import-catalog.py data/课程清单.xls --capacity data/容量汇总.xlsx --term 2026-2027-2 --out data/2026-2027-2.json
python scripts/attach-curriculum.py data/2026-2027-2.json data/curriculum data/classified.json --source data/课程清单.xls --summary data/容量汇总.xlsx
node scripts/build.mjs --catalog data/classified.json
```

- **原始清单与汇总表**：原始清单提供考核方式与开课名单；分类汇总工作簿应含全校教学班总表、班级课表全量、体育课程和 2024 / 2020 两版通识分类。按教学班号与课号核对属性，通识模块按课号匹配。班级课表缺未排时间课堂，不可替代原始清单。新学期栏目变动时先核对表头与对照结果。
- **容量快照（`--capacity`）**：仅用教学班号匹配容量并校验课号和已选人数，跨时段重复行不重复计数；容量冲突、人数不符或学期不符时中止导入。缺容量时按「课程分类 + 通知单类别」分组，至少 10 个不同教学班才取中位数估算，否则模拟生成。省略 `--capacity` 时全部模拟生成。
- **培养方案与专项清单（`data/curriculum/`）**：各专业方案文本导出为 UTF-8，命名为「专业简称 + 两位年级」（如 `示例专业24.txt`）；`special.json` 含 `term` 和 `history`（四史）、`ideology`（选择性必修）、`language`（分级外语）、`foreign`（外语类通识）、`second`（二外）课号数组，重叠时以靠后的专项为准。无方案文本时仅保留 `special.json` 也可运行。如有复核索引，附加 `--reviewed data/reviewed-index.json`（仅用于课程详情展示，不改学分或资格）。
- **换学期检查**：对照新通知更新 `src/domain/semester.ts` 的批次、日期、年级与学分上限，同步入口说明与测试。未配置学期仅开放自由练习，默认上限 26.75 学分。

## 一次构建，两份产物

先通过 [本地验证](../CONTRIBUTING.md#本地验证)。示例构建写入 `dist/`；指定 `--catalog` 后，单次 Vite 编译将两份产物写入 Git 忽略的 `.local/`：

- `site/`：Pages 入口、JS/CSS 和带内容哈希的学期 JSON。
- `release/`：内嵌同份代码、样式和数据的单文件离线 HTML（英文文件名，避免 GitHub 重写）与 `SHA256SUMS.txt`。
- `build.sha256` 覆盖两份产物；`maps/` 仅留本地用于异常反查，禁止发布。

发布前分别用本地 HTTP 预览和断网双击离线 HTML 验证选班、学分、选退课、导入和周课表。

## 快慢工作流与发版节奏

仓库只保留三条工作流（`check.yml`、`smoke.yml`、`pages.yml`），按快轨与慢轨分流，避免为小修频繁发 Release 或重复维护两套发布脚本：

| 维度 | 快轨（日常更新） | 慢轨（阶段发版 / 跨平台验收） |
|---|---|---|
| **代码合入** | 维护者小修与文档直推 `main`；外部贡献或高风险改动走单 PR | 变更在 `main` 累积，不为小改动频繁升版本 |
| **自动化验证** | `Check`（每次 push/PR，约 1.5 分钟）：类型、构建、单测、Chromium E2E、Python、`actionlint` | `Browser smoke`（手动触发）：Windows Chromium、Linux Firefox、macOS WebKit 跨平台验证 |
| **线上与离线发布** | **只更网页**：`pnpm run deploy:pages data/classified.json`（不改版本号、不建新 Release，沿用当前稳定离线包） | **发布稳定版**：升 `package.json` 版本号 → 跑 `Browser smoke` → `pnpm run release data/classified.json`（新建 Release、离线包与自动更新日志，同步更新网页） |

- **何时走快轨（`deploy:pages`）**：文案/样式微调、性能或重构优化、同学期课表勘误等，直接更新线上 Pages 即可。
- **何时走慢轨（`release`）**：切换新学期（必须升版本）、攒够一批用户可见新功能，或出现需要离线用户重新下载的重要修复。

## 发布稳定版与 GitHub Pages

版本号单一维护在 `package.json`。确认工作区干净、本地与 `origin/main` 一致且 Check 通过后，使用具备 `github-pages` 环境权限的 `gh` 账号按需执行：

```sh
# 快轨：仅更新线上网页，沿用当前稳定版离线附件（要求当前版本已有同学期附件）
pnpm run deploy:pages data/classified.json

# 慢轨：创建新版本 Release（自动附带更新日志与对比链接）并同步更新网页
pnpm run release data/classified.json
```

发布门禁与权限边界：

- **CI 门禁**：本地上传前与远端读清单前均校验 `main` 上目标提交最近一次 `push` 的 Check 工作流及其 `test` 作业；缺失、跳过或失败立即中止（手动重跑需在原 Check 运行上操作，不接受单独新建的运行）。
- **校验与防覆盖**：本地生成校验基线并仅上传一次 Brotli 压缩清单；远端在同提交重新编译并核对 `build.sha256` 与 `SHA256SUMS.txt`，缺失版本则创建 Release，已存在则校验复用；相同版本内容变动时立即中止，禁止覆盖旧版；最终从公开下载地址回校验附件后才部署 Pages。
- **最小权限隔离**：构建作业仅读仓库与检查结果；Release 作业仅在非 `--pages-only` 时持有 `contents: write` 并校验摘要后写入；部署作业仅持有 `pages: write` 与 `id-token: write`。
- **自动清理**：发布完成后自动删除临时 `PAGES_CATALOG_*` 密钥与中间产物，并按 `build.sha256` 校验线上文件。若发布中断，检查 `github-pages` 环境残留密钥与运行日志后用同一命令重试。

线上缓存与存档边界：静态资源与课程清单带内容哈希 URL，清单请求限时 8 秒并在首次失败时绕缓存重试一次，两次失败后可手动重载（不回退示例课表）。存档按学期独立，首次打开自动匹配旧版课表摘要，无法唯一确认时不自动合并；离线文件与网页存储隔离，须通过导入导出迁移。

## 可选的匿名统计与异常排查

官方线上版使用独立 Cloudflare Worker，更新 Pages 不会更新 Worker。字段变更须按「先执行 `worker/schema.sql` → 部署兼容旧请求的 Worker → 发布前端」顺序推进；统计不可用时练习仍须正常工作。自行部署或离线打开默认不启用统计。

- **部署绑定**：在 Cloudflare 创建 D1 数据库并执行 `worker/schema.sql`，以模块形式部署 `worker/index.mjs`；绑定 D1 为 `DB`、限流器为 `LIMIT`（独立命名空间，每限流键 60 秒 120 次），关闭 Worker 请求日志。线上域名为 `hnu-stats.delicious233.com`，变更时同步更新 Worker 来源检查、`src/telemetry.ts`、`scripts/asset-errors.js` 与 `index.html` 的 CSP。
- **接口约束**：`GET /stats` 与含 `views` 的写入只返回 `{today, total}`，其余成功写入返回 `204`；`POST /stats` 仅接受指定来源、≤1024 字节的 `text/plain` JSON。允许上报的完整指标与正则契约以 `worker/index.mjs` 为准。
- **旧库加列**：升级 D1 时先用 `PRAGMA table_info(daily)` 对照 `worker/schema.sql` 补齐新增列，保留历史数据。

近 30 日核心汇总查询（改为 `-6 days` 查近 7 日）：

```sql
SELECT day, browserDays, firstVisits, views,
       normal + rush + super + drills AS practices,
       attempts, successes, round(100.0 * successes / nullif(attempts, 0), 1) AS success_pct,
       queries, queryFailures, drops, conflicts, full, creditCap, timeouts, errors
FROM daily
WHERE day >= date('now', '+8 hours', '-29 days')
ORDER BY day DESC;
```

近 7 日分版本指标与高频异常定位查询：

```sql
SELECT day, build, metric, hits FROM build_metrics
WHERE day >= date('now', '+8 hours', '-6 days')
ORDER BY day DESC, build, metric;
```

```sql
SELECT day, build, kind, error_type, phase, screen, line, col, hits
FROM all_client_errors
ORDER BY day DESC, hits DESC LIMIT 30;
```

关键口径说明（非显然语义）：

- **源映射反查**：`build` 为入口 JS SHA-256 前 8 位；行列号从 1 开始（`0` 表示未知）。保留 `.local/maps/<build>.map`，本地用 Node `SourceMap.findEntry(line - 1, col - 1)` 反查源码位置。
- **访客并发锁**：支持 Web Locks 时，同时打开的同源标签页仅持锁页上报 `firstVisits`/`browserDays`，其余页只计 `views`；持锁页失败可能少计，下次打开会补试。
- **屏宽与耗时档位**：屏宽 `s`/`m`/`l` 分界为 600 / 1024 CSS 像素；`open`/`enter`/`query`/`page`/`sync` 仅计前台处理至下一帧回调（分界 50 / 100 / 200 ms，不含模拟延迟）；`ready` 计导航开始至首页可操作（分界 500 / 1000 / 2500 ms）；`catalog_<来源>_<耗时>_<屏宽>` 分界 200 / 500 / 1500 ms，其中 `network`/`cache`/`unknown`/`retry` 依据 Resource Timing `transferSize`/`decodedBodySize` 判定。
- **分模式成功率与维度**：`browser`/`os`/`device`/`env` 四组来自 UA 估算，彼此独立不可相加；计算分模式成功率时只以 `result_*` 明细之和为分母，`timeouts` 为 `lost` 与 `*_receipt` 之和，可与 `successes` 重叠。
