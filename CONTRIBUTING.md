# 参与 HNU 选课模拟器

## 不写代码也能帮忙

- 页面点不动、按钮被遮挡、导入没有生效，请[报告问题](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=bug.yml)。
- 学期、星期、节次或学分显示有误，请[提交课程纠错](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=course.yml)，只提供定位所需的公开信息。
- 有更方便的操作方式，请[提建议](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=idea.yml)，写清具体卡点即可。

反馈前请先[搜索已有 Issue](https://github.com/DeliciousBuding/hnu-course-simulator/issues)，并遵守[社区约定](CODE_OF_CONDUCT.md)。涉及隐私或安全问题请按[安全说明](SECURITY.md)私下报告。

## 提交方式

外部贡献请先 Fork，从最新 `main` 建分支提交 PR。维护者按变更风险分流：

- **直接提交**：文档、纯版本号、局部界面修正、影响明确且易回退的小修和常规依赖补丁，本地验证后可直接快进推送到 `main`，推送后确认主线 Check 通过。
- **提交 PR**：新功能、跨模块重构、依赖大版本升级，以及涉及数据格式、存档兼容、隐私或发布权限的改动，即使只有一行也走 PR。相关改动集中在单个 PR，待 `test` 通过且讨论解决后优先 squash 合并。

提交信息使用 `fix:`、`feat:`、`docs:` 等简短前缀。提交前检查 `git diff --cached`，确保不含真实清单、个人记录、凭据或构建产物。

## 本地验证

纯文档改动核对事实与链接，运行 `git diff --check` 和 `pnpm run check:public` 即可；其余改动按以下流程验证。

在仓库根目录使用 `.node-version` 指定的 Node.js 和 `package.json` 锁定的 pnpm（支持 Windows / macOS / Linux，无需 Rust 或本地账号服务）。`pnpm dev` 加载合成示例，`pnpm run preview` 在 `http://127.0.0.1:4173/` 预览构建结果。

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm exec playwright install chromium
pnpm run test:e2e
```

`pnpm build` 同时生成 `dist/site/` 网页版和 `dist/release/` 离线单文件（共用源码与规则，发布流程见[发布说明](docs/publishing.md)）。自动化检查定义在 `.github/workflows/check.yml` 与 `smoke.yml`；修改构建或浏览器依赖后，手动触发 Browser smoke 并在 PR 中记录跨平台结果（视口模拟不代表手机真机）。

修改 Excel 导入脚本时使用独立 Python 虚拟环境（CI 版本见 `.github/workflows/check.yml`；`xlrd` 读 `.xls`，`openpyxl` 读 `.xlsx`）：

```sh
python -m pip install -r requirements.txt
python -B -m unittest discover -s tests -p "test_*.py"
```

## 开发与评审

- 提交 PR 时按模板写清改动、验证结果与未测项；界面改动需检查桌面和手机宽度，截图须已脱敏。
- 代码布局：HTML 骨架在根目录 `index.html`，课程与选课纯逻辑在 `src/domain/`，交互编排在 `src/app.ts`，React 视图在 `src/ui/`。修 bug 用合成数据验证修复前后行为。
- 产品边界：核心练习必须不依赖账号、第三方服务或统计接口即可运行。外部教务接入、学业规划与 MCP 等由独立工具实现，互通优先讨论导入导出格式。
- 工作流由 `actionlint` 校验；升级 Action 时固定到上游正式版本完整提交 SHA 并更新版本注释。

提交的代码与文档沿用仓库 [MIT 许可证](LICENSE)，第三方素材须注明来源和许可。
