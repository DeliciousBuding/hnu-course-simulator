# HNU Course Simulator

- 维护根目录 HTML 骨架和 `src/` 中的 TypeScript、React、CSS。保留原系统核心 DOM、列顺序和交互；Pages 与离线版使用同一套源码。
- Git 只收代码、测试和文档。原始课表和导入后的 JSON 放在 `data/`，带课表的构建只写入 `.local/`。不要手改构建产物。
- Pages 只发布获准公开的学期数据和页面资源。Release 仅附带同一清单构建的离线 HTML 和校验文件。禁止发布原始清单、个人课表、登录数据、截图和历史抓取材料。
- 变更后运行 `pnpm run check`、`pnpm run test:e2e`。导入器变更另跑 `python -B -m unittest discover -s tests -p "test_*.py"`。发布按 `docs/publishing.md` 核验。
