# HNU 选课模拟器

**[进入选课模拟器](https://deliciousbuding.github.io/hnu-course-simulator/)**　·　[下载离线版](https://github.com/DeliciousBuding/hnu-course-simulator/releases/latest)　·　[报告问题](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=bug.yml)　·　[课程纠错](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=course.yml)　·　[提建议](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=idea.yml)

网页和离线 HTML 均打开即用，无需账号、后端或本地服务。模拟器只用于选课练习，不连接教务系统；学业规划等独立工具可通过下方导入导出格式交换数据。

打开页面点「进入选课」即可开始。想离线使用，点顶栏「下载离线版」保存单文件 HTML 后双击打开。手机端在「更多」中打开导入与设置，点击课程名可查看完整周次、地点、考核方式和通知单号。

> **免责声明**　本项目由学生独立维护，与湖南大学及教务系统服务商无隶属或授权关系。模拟器不会向学校提交选课或退选请求。课程清单仅供参考，实际开课、余量、选课资格、时间冲突和学分认定以学校通知及正式教务系统为准。练习结果不代表实际选课结果。

## 练习模式与模拟余量

- **正常选课**：筛选、选课和退选即时生效，模拟余量只随本人操作变化。
- **热门抢课**：有余量的课堂开局缩至 1–3 个名额，之后随模拟选退课波动，点「查询」刷新余量。
- **超级模拟**：叠加排队、卡顿、点击无响应、查询超时和回执丢失。提交超时先点「刷新结果」再看「演练记录」；闲置 10 分钟或在同浏览器另一窗口进入此模式会结束当前会话。

**模拟余量为 0 不代表学校已满。** 点击余量数字可查看来源：有参考容量时按容量减已选人数计算（最低为 0），缺少参考容量时按同类课堂估算或模拟生成并至少保留 1 个练习名额。默认勾选「过滤已满课程」与「过滤冲突课程」；所有模式的「方案外选课」需输入课程编号、名称、教师或选择星期后查询。详细规则可在页面内点击「选课规则」查看。

## 预置与导入已选课程

首页点「选择班级」或在设置中点「按班级预置」，搜索行政班后可核对预置课程并合并到已选，也可仅绑定班级和匹配批次。主修页按同专业同年级开课名单列课，并对照[信息科学与工程学院 2024 版方案](https://csee.hnu.edu.cn/rcpy/bkpy/pyfa24b.htm)及人工智能、机器人工程 2024 版方案补充方案内专业选修（标为「跨班待核」）。通识选修支持切换 2024/2020 两版分类，体育课可按项目搜索；讲授与指导课分开显示、同课号按最高学分计一次，不自动联选。换班仅移除原班自动预置课堂，解除班级或清空练习的保留范围见页面提示。

在「练习设置 → 导入已选课」中，可逐行粘贴通知单号、从 Excel 复制带表头单元格，或读取 CSV / TSV / TXT 及本站导出的 JSON。以下内容可直接粘贴：

```csv
课程编码,课程名称,学分,上课时间
MY101,示例课程甲,2,1-16周 星期二 3-4
MY102,示例课程乙,3,1-16双周 星期四 5-6
```

预览会标出新增、重复、时间冲突与时间待定（仅计学分）的记录，校验失败时整批不写入。更换设备、浏览器或离线文件前请先导出已选 JSON，勿公开个人备份。

## 隐私与本地存储

个人课表、导入记录和练习设置只保存在当前浏览器，不会上传；网页版会在同一浏览器同站点自动迁移同学期旧记录。在共享电脑使用完毕后，请清空练习、解除班级并删除个人备份文件。

在线版默认开启匿名访问与练习汇总统计，可在「练习设置」中随时关闭；离线版不联网，统计接口不可用也不影响练习。完整采集字段与隐私边界见 [安全与隐私](SECURITY.md)。

## 反馈、源码与许可

遇到问题先[搜索已有反馈](https://github.com/DeliciousBuding/hnu-course-simulator/issues)，未找到可[新建 Issue](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new/choose)。请用虚构课程复现，勿公开个人课表、学号、真实清单或离线 HTML；安全与隐私问题请走[私密报告](https://github.com/DeliciousBuding/hnu-course-simulator/security/advisories/new)。

网页版和单文件离线版由同一套 React + TypeScript 源码构建，公开仓库仅含程序、合成示例、测试和文档。欢迎提建议或提交补丁，详见 [贡献指南](CONTRIBUTING.md) 和 [社区约定](CODE_OF_CONDUCT.md)。

- 由 [@DeliciousBuding](https://github.com/DeliciousBuding) 发起并维护 · [代码贡献者](https://github.com/DeliciousBuding/hnu-course-simulator/graphs/contributors) · [已合并 PR](https://github.com/DeliciousBuding/hnu-course-simulator/pulls?q=is%3Apr+is%3Amerged) · [版本记录](https://github.com/DeliciousBuding/hnu-course-simulator/releases)
- [本地开发与验证](CONTRIBUTING.md#本地验证) · [维护者发布说明](docs/publishing.md) · [安全与隐私](SECURITY.md)

程序采用 [MIT 许可证](./LICENSE)（不授予第三方课程数据的分发权）。顶栏 GitHub 标志来自 [GitHub Octicons](https://github.com/primer/octicons)，图标许可随单文件保留。
