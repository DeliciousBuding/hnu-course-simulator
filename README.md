# HNU 选课模拟器

**[进入选课模拟器](https://deliciousbuding.github.io/hnu-course-simulator/)**

打开页面，点「进入选课」就能练习，无需安装、登录或上传课表。点右上角「下载离线版」，之后双击文件就能用。非官方练习工具，不连接真实教务系统。

- **正常选课**　按课程名称、教师或时间查询，选课后在下方核对结果与课表。
- **热门抢课**　余量会变化，重新查询可以查看新名额。
- **超级模拟**　会随机卡顿、转圈或超时。点击没反应时先点「刷新结果」，再看「演练记录」。请求丢包时未选入，回执丢失时可能已经成功。

「练习设置」可调整学分上限、预置课程，或单独练习某一种故障。课程余量、故障和选课结果均为模拟，不能用于判断真实选课资格。

## 导入已有课程

在“导入已选课”中粘贴通知单号，每行一个。也可从 Excel 复制包含表头的单元格，或读取 CSV、TSV、TXT 和本站导出的 JSON。以下内容可直接粘贴。

```csv
课程编码,课程名称,学分,上课时间
MY101,示例课程甲,2,1-16周 星期二 3-4
MY102,示例课程乙,3,1-16双周 星期四 5-6
```

预览列出新增、重复、冲突和时间待定的记录。确认后合并到当前已选课表。时间待定的记录只计学分。导入失败时整批不写入。导出已选 JSON 可以换设备恢复，不要公开自己的备份。

## 制作本学期的单文件

仓库只带程序和运行时生成的虚构示例。学期清单单独保存在本机。Excel 是输入，JSON 是课程数据格式，HTML 是分发件。每门课的 `slots` 保存星期、节次和离散教学周。

```sh
python -m pip install pandas xlrd openpyxl
python scripts/import-catalog.py data/课程清单.xls --term 2026-2027-2 --out data/2026-2027-2.json
node scripts/build-standalone.mjs --catalog data/2026-2027-2.json
```

带清单的文件位于 `.local/hnu-选课模拟器-2026-2027-2.html`。脚本只替换课程数据，不修改入口。每学期更换 JSON 即可，原始 Excel、转换结果和个人导出均不进 Git。

**隐私边界**　任何拿到成品或访问页面的人都能读取其中的完整课程清单。分发前确认其中的课程、教师和备注允许分享。托管时只将选定的单文件命名为 `index.html`，不要上传整个项目目录。

## 本地验证与发布

使用 Node.js 24 和 pnpm。双击打开不需要这些工具。浏览器测试在 Windows 使用 Edge，在其他系统使用 Playwright Chromium。

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run test:e2e
python -B -m unittest discover -s tests -p "test_*.py"
pnpm run preview
```

非 Windows 上先运行 `pnpm exec playwright install chromium`。预览地址为 `http://127.0.0.1:4173/`。普通构建将公开入口原样复制到 `dist/`。GitHub Pages 使用同一个入口，在发布时临时注入学期清单。仅发布校验过的 HTML，仓库里不保存课程数据或构建产物。

维护者更新学期时，在已启用 Actions 部署的仓库运行 `node scripts/publish-pages.mjs data/2026-2027-2.json`。需要已登录的 GitHub CLI。脚本在本地构建，并将压缩后的清单临时传给 Pages 工作流。工作流校验成品 SHA-256 后才发布。

本项目是非官方练习工具，采用 [MIT 许可证](./LICENSE)。许可证适用于程序，不授予第三方课程数据的分发权。
