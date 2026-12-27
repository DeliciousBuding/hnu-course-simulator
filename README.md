# HNU 选课模拟器

**[进入选课模拟器](https://deliciousbuding.github.io/hnu-course-simulator/)**　·　[报告问题](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=bug.yml)　·　[课程纠错](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=course.yml)　·　[提建议](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=idea.yml)

打开页面，点「进入选课」即可练习。想离线用，点顶栏「下载离线版」保存 HTML，之后双击打开。窄屏下部分操作收在「更多」里。

> **免责声明**　本项目由学生独立维护，与湖南大学及教务系统服务商无隶属或授权关系。模拟器不会向学校提交选课或退选请求。课程清单仅供参考，实际开课、余量、选课资格、时间冲突和学分认定以学校通知及正式教务系统为准。练习结果不代表实际选课结果。

**模拟余量为 0，学校也满了吗？** 不能据此判断。点击余量数字可以查看来源。有参考容量的课堂按容量减已选人数计算，最低为 0。缺容量时优先按同类课堂估算，样本不足时模拟生成。实际名额请在正式教务系统查询。

- **正常选课**　练习查课、选课和退选。模拟名额不会自行变化。
- **热门抢课**　初始满课较多，模拟名额会随机增减。点「查询」查看变化。
- **超级模拟**　沿用热门抢课的名额竞争。方案外选课默认只显示表头，输入课程或教师、选择星期等条件后点击「查询」。排队时可能被抢完，选上后课表也可能稍晚才更新。提交超时先点「刷新结果」，再看「演练记录」。模拟服务器繁忙时请稍后重试。闲置 10 分钟或在同一浏览器共享存储的另一窗口进入超级模拟，旧窗口会停止提交，请返回轮次重新进入。超时长度和故障概率为模拟参数。

个人练习只保存在当前浏览器，导入内容不会上传。共享电脑上用完请清空练习并移走个人备份。点击顶栏 GitHub 图标会在新标签页打开公开仓库。

## 预置或导入已有课程

首页点「选择班级」，或在练习中点「导入已选课 → 按班级预置」，直接展开「行政班」下拉框，或先输入专业简称、班号搜索。核对勾选项后点「合并已选」。不勾选任何课堂也可以只使用班级筛选。合班范围会自动展开，已有课堂不会重复添加。预勾选只参考开课名单、课程类别和排课时间，不代表个人培养方案或正式预置结果。分组课、体育、分级英语和时间待定的实践课请自行核对。找不到班级时可直接导入个人课表。

选班后，主修页默认只看本班和合班课堂，含匹配的专业选修。取消「仅看本班」可恢复主修全表。换班前会提示将移除多少原班自动预置课堂。本班仍适用的课堂、手动添加、个人导入和旧版未标记来源的记录会保留。解除班级会保留全部已选课程，换人练习请先清空。

2026–2027 春季的前五批按年级匹配，页面显示通知时间，练习全天开放。2026 级默认上限 27.50 学分，其他年级 26.75 学分，手动设置优先。高数改选仅展示指定高数课堂，能匹配本班课程时按同一课程编码筛选，先退再选。特殊情况补退选由学院办理。

选课或退课成功后，列表会短暂加载，重新筛选时间冲突并更新课表。时间待定的课程只出现在选课结果中。重修页按上课班级的重修标记筛选，辅修范围和个人限选资格仍须在教务系统核实。

在“导入已选课”中粘贴通知单号，每行一个。也可从 Excel 复制包含表头的单元格，或读取 CSV、TSV、TXT 和本站导出的 JSON。以下内容可直接粘贴。

```csv
课程编码,课程名称,学分,上课时间
MY101,示例课程甲,2,1-16周 星期二 3-4
MY102,示例课程乙,3,1-16双周 星期四 5-6
```

预览列出新增、重复、冲突和时间待定的记录。确认后合并到当前已选课表。时间待定的记录只计学分。导入失败时整批不写入。导出已选 JSON 可以换设备恢复，不要公开自己的备份。

## 反馈与贡献

遇到问题时，先[搜索已有反馈](https://github.com/DeliciousBuding/hnu-course-simulator/issues)。找不到相同情况，可以[新建 Issue](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new/choose)。请用虚构课程复现，别把个人课表、学号、真实课程文件或带数据的 HTML 发到公开区。发现隐私泄露或安全问题，请走[私密报告](https://github.com/DeliciousBuding/hnu-course-simulator/security/advisories/new)。

欢迎修正说明、改善手机布局、补充测试或提交代码。请先读[贡献指南](CONTRIBUTING.md)和[社区约定](CODE_OF_CONDUCT.md)。参与讨论或提交补丁都可以，不要求先开 Issue。

### 贡献者

由 [@DeliciousBuding](https://github.com/DeliciousBuding) 发起并维护。感谢所有报告问题、帮忙复现和改进代码的同学。[查看代码贡献者](https://github.com/DeliciousBuding/hnu-course-simulator/graphs/contributors) · [查看已合并的 PR](https://github.com/DeliciousBuding/hnu-course-simulator/pulls?q=is%3Apr+is%3Amerged)

## 源码与数据

公开仓库只含程序、合成示例、测试和文档。真实学期清单仅在发布时嵌入 Pages 的 HTML，访问者和下载者可以读取这些课程信息。个人导入的已选记录不会写入分发件。

[本地开发与验证](CONTRIBUTING.md#本地验证) · [维护者发布说明](docs/publishing.md) · [安全与隐私](SECURITY.md)

本项目采用 [MIT 许可证](./LICENSE)。许可证适用于程序，不授予第三方课程数据的分发权。

顶栏 GitHub 标志来自 [GitHub Octicons](https://github.com/primer/octicons)，图标许可随单文件保留。
