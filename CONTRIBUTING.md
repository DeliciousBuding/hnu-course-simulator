# 参与 HNU 选课模拟器

## 不写代码也能帮忙

- 页面点不动、按钮被遮挡、导入没有生效，请[报告问题](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=bug.yml)。
- 学期、星期、节次或学分显示有误，请[提交课程纠错](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=course.yml)。只提供定位所需的公开信息。
- 有更方便的操作方式，请[提建议](https://github.com/DeliciousBuding/hnu-course-simulator/issues/new?template=idea.yml)。写清在哪一步遇到了什么困难即可。

反馈前可以[搜索已有 Issue](https://github.com/DeliciousBuding/hnu-course-simulator/issues)。请遵守[社区约定](CODE_OF_CONDUCT.md)。涉及隐私或安全的材料请按[安全说明](SECURITY.md)私下报告。

## 本地验证

使用 Node.js 24 和 pnpm。开发时运行 `pnpm dev` 加载合成示例。

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm exec playwright install chromium
pnpm run test:e2e
```

测试默认使用 Playwright 配套的 Chromium。Check 并行运行前端检查、Chromium 端到端测试和 Python 测试，统一由 test 汇总。浏览器失败时保留合成数据的报告与 trace 三天。可手动运行 Browser smoke 验证 Windows Chromium、Linux Firefox、macOS WebKit 的离线选退课、导入与窄屏菜单。窗口尺寸测试不代表手机真机。如需在浏览器通过 HTTP 调试，运行 `pnpm run preview` 并访问 `http://127.0.0.1:4173/`。

`pnpm build` 同时生成 `dist/site/` 网页和 `dist/release/` 离线包。两者共用源码和课程规则，维护者发布见[发布说明](docs/publishing.md)。

修改 Excel 导入器时额外运行以下命令。

```sh
python -m pip install -r requirements.txt
python -B -m unittest discover -s tests -p "test_*.py"
```

## 提交 Pull Request

1. Fork 仓库，从最新的 `main` 新建分支。一次解决一个问题，直接提 PR 即可。
2. 共用 HTML 骨架和 `src/` 源码。课程分类、选课判定、时间和导入规则在 `src/domain/`，交互入口在 `src/app.ts`，React 表格组件在 `src/ui/`。修复问题时用合成数据验证修复前后的行为。
3. 界面改动请看桌面和手机宽度，确认主要操作仍然可用。只在 PR 中提供已脱敏的截图。
4. 提交前检查 `git diff --cached`，确认不含真实清单、个人记录、凭据和构建产物。按模板说明变化、验证结果和未测项目。

提交的代码和文档沿用仓库的 [MIT 许可证](LICENSE)。第三方素材请注明来源和许可。
