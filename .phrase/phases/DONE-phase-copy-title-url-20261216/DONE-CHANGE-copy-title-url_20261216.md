# Changes: DONE-phase-copy-title-url-20261216

## 2026-12-16 · task019

- Add phase 文档：`spec_` / `plan_` / `task_copy-title-url_20261216.md`（结项后更名为 `DONE-*`）。
- Add `src/title-and-url.ts`：`titleAndUrl(title, url)` 返回 `{ org: "标题\nURL", html }`；标题空白合并成一行，标题为空时用 URL；HTML 转义。
- Add `test/title-and-url.test.ts`：4 个用例。
- Modify `src/background.ts`：新增右键菜单 `copy-link-as-title-and-url`（`copyLinkAsTitleAndUrl`，遵循 `decodeUri` 设置）与 `copy-page-as-title-and-url`（`copyPageAsTitleAndUrl`，经 `runPageAction`）。
- Modify `src/common.ts`：`PAGE_ACTIONS` 增加 `copy-page-as-title-and-url`，工具栏弹出菜单随之多一项。
- Modify `README.org`：操作表增加两行，工具栏说明补上新项。
- 验证：`npm test` 76 pass，`npm run build` 通过，`tsc --noEmit` 改动文件无报错。2026-12-19 用户在浏览器中确认通过，task019 标记完成。
- 发布：版本 1.7.0 → 1.8.0（`package.json`、`manifest.json`、README Changelog 与安装步骤）。
- 发布：2026-12-20 GitHub Release `v1.8.0`（含 task019），附 `copy-as-org-mode-v1.8.0.zip`。
- 行为变化 / 风险：只新增入口，现有复制格式不变。
