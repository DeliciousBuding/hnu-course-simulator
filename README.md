# HNU 选课模拟器

**[进入选课模拟器](https://deliciousbuding.github.io/hnu-course-simulator/)**　·　[报告问题](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=bug.yml)　·　[课程纠错](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=course.yml)　·　[提建议](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=idea.yml)

打开页面，点「进入选课」即可练习。想离线用，点顶栏「下载离线版」保存 HTML，之后双击打开。窄屏下部分操作收在「更多」里。

> **免责声明**　本项目由学生独立维护，与湖南大学及教务系统服务商无隶属或授权关系。模拟器不会向学校提交选课或退选请求。课程清单仅供参考，实际开课、余量、选课资格、时间冲突和学分认定以学校通知及正式教务系统为准。练习结果不代表实际选课结果。

- **正常选课**　按课程、教师或时间查询，选课后在下方核对结果和课表。
- **热门抢课**　余量会变化，重新查询可以查看新名额。
- **超级模拟**　遇到卡顿或超时时先点「刷新结果」，再看「演练记录」。请求丢包时未选入，回执丢失时可能已经成功。

个人练习只保存在当前浏览器，导入内容不会上传。共享电脑上用完请清空练习并移走个人备份。点击顶栏 GitHub 图标会在新标签页打开公开仓库。

## 导入已有课程

在“导入已选课”中粘贴通知单号，每行一个。也可从 Excel 复制包含表头的单元格，或读取 CSV、TSV、TXT 和本站导出的 JSON。以下内容可直接粘贴。

```csv
课程编码,课程名称,学分,上课时间
MY101,示例课程甲,2,1-16周 星期二 3-4
MY102,示例课程乙,3,1-16双周 星期四 5-6
```

预览列出新增、重复、冲突和时间待定的记录。确认后合并到当前已选课表。时间待定的记录只计学分。导入失败时整批不写入。导出已选 JSON 可以换设备恢复，不要公开自己的备份。

## 学习档案

入口页支持导入本地 JSON 学习档案，页面会展示毕业学分进度、培养计划和本学期推荐课程。格式如下：

```json
{
  "name": "湖大同学",
  "studentId": "2024******",
  "major": "计算机科学与技术",
  "cohort": 2024,
  "earnedCredits": 58.5,
  "requiredCredits": 165,
  "termCredits": 0,
  "termLimit": 26.5,
  "plan": [
    {"name": "专业核心", "earned": 12, "required": 20}
  ]
}
```

没有启动服务端时，统一认证仍会在湖南大学页面完成，模拟器只接收用户主动选择的档案文件。

## 连接湖南大学账户

需要真实同步课表、成绩和个人信息时，在仓库根目录运行：

```sh
cargo run --manifest-path server/Cargo.toml
```

打开 `http://127.0.0.1:4173/` 后，点击“登录湖大账户”。后端只在内存保存短期会话，不写入账号密码、短信验证码或 Cookie 文件。服务端依赖 [hnu_query](https://github.com/qnxg/hnu_query)，后端目录按其 AGPL-3.0 许可证发布。

GitHub Pages 仍然是纯静态版本，不能直接接收统一认证回调。要部署在线同步版，需要把 `server/` 部署到自己的 HTTPS 域名，并按学校统一认证的接入要求配置回调地址。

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
