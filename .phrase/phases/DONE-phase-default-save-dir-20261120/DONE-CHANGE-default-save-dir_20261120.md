# Changes: DONE-phase-default-save-dir-20261120

## 2026-11-20 · task018

- Add phase 文档：`spec_` / `plan_` / `task_default-save-dir_20261120.md`（结项后更名为 `DONE-*`）。
- Modify `src/background.ts`：新增 `openSavePage`（暂存 `save_folder_<ts>`、清理过期数据、在源标签页右侧打开保存页并设 `openerTabId`），`savePageAsOrg` 与 `savePageAsOrgFolder` 共用；`savePageAsOrg` 不再调用 `chrome.downloads.download({ saveAs: true })`。
- Modify `src/save_folder/save_folder.ts`：拆出 `writeToFolder` / `downloadFallback` / `fileExists`；页面打开时读 IndexedDB `lastDir`，`queryPermission` 为 `granted` 则直接调用 `saveTo` 写入（不经 `requestPermission`）并 1.5 秒后关闭；否则显示 `Save to "<文件夹>"`（点击时 `requestPermission`）；`Choose Another Folder…` 换默认文件夹；同名 `.org` 存在时改为 `Overwrite` 按钮；无 File System Access API 时页面打开即调用 `chrome.downloads.download({ saveAs: true })`（无图片存 `.org`，有图片存 ZIP），选择器出错时同样处理。
- Modify `src/save_folder/save_folder.pug`：两个按钮 `#saveBtn`、`#chooseBtn`，说明文字改为默认文件夹。
- Modify `README.org`：新增 Default Save Folder 小节，替换 How to Save a Page with Images。
- 验证：`npm run build` 通过，`npm test` 72 pass，`tsc --noEmit` 无改动文件报错。保存页与选择器无单元测试；2026-11-28 用户在浏览器中按手动步骤确认通过。
- 发布：版本 1.6.2 → 1.7.0（`package.json`、`manifest.json`、README Changelog 与安装步骤）。
- 发布：2026-11-28 GitHub Release `v1.7.0`（含 task018），附 `copy-as-org-mode-v1.7.0.zip`。
- 行为变化 / 风险：普通 Save 也打开保存页标签页；保存成功后自动关闭由 3 秒改为 1.5 秒；图片文件同名时仍直接覆盖（与之前一致）；Chrome 可能在保存页关闭后收回文件夹授权，导致每次都需点一次（未验证）。
