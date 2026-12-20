# Tasks: 复制为「一行标题 + 一行链接」

依据：`DONE-SPEC-copy-title-url_20261216.md`、`DONE-PLAN-copy-title-url_20261216.md`

- task019 [x] 新增 `Copy Link as Title + URL`（右键链接）与 `Copy Page as Title + URL`（右键页面、工具栏弹出菜单），输出「标题\nURL」。验证：`npm test`（新增 `test/title-and-url.test.ts`）、`npm run build`、`tsc --noEmit`；手动——右键链接、右键页面、工具栏各复制一次，粘贴到 Emacs 看是两行（2026-12-19 用户在浏览器中确认通过）。影响：`src/title-and-url.ts`、`src/background.ts`、`src/common.ts`、`README.org`。
