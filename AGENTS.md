# HNU Course Simulator

- 只维护根目录的 `index.html`。离线与网页使用相同的交互、存储和选课逻辑，无外部资源。
- Git 只收代码、测试和文档。原始课表与导入后的 JSON 放在 `data/`，带课表的单文件只写入 `.local/`。
- 禁止上传真实清单、个人课表、登录数据、截图或历史抓取材料。Pages 发布目录只放公开入口。
- 变更后运行 `pnpm run check`、`pnpm run test:e2e`。导入器变更另跑 `python -B -m unittest discover -s tests -p "test_*.py"`。
