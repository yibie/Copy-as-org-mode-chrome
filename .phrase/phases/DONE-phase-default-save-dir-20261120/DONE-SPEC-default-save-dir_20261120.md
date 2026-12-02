# Spec: 默认保存目录

## Summary
Save（不带图片）每次都打开 Chrome 另存为对话框，且对话框总在 `~/Downloads`，不记住上次的目录。原因在 Chrome：扩展调用 `chrome.downloads.download` 时传了 `filename`，Chrome 把它拼到默认下载目录后面，"记住上次另存为目录"不生效（推断，未读 Chromium 源码确认；`34cf9c3` 之后该调用未改动）。issue003 中"普通 Save 由 Chrome 记住目录"的说法不成立。

改为两种 Save 都走扩展保存页（`save_folder.html`），用 File System Access API 写入一个记住的默认文件夹。

## Goals
- 选一次文件夹，之后 Save / Save (with images) 直接写入，不弹对话框。
- 能随时换默认文件夹。
- 不静默覆盖同名文件。

## Non-goals
- 选项页里选择文件夹（选项页嵌入显示，目录选择器在其中不可靠）。
- 按网站 / 按类型分目录。

## User Flows
1. 第一次保存：打开保存页，按钮 `Select Folder & Save` → 目录选择器 → 写入 → 记住该文件夹 → 页面自动关闭。
2. 之后保存：保存页打开时若对记住的文件夹仍有写权限，直接写入并自动关闭，无需点击。
3. 权限失效（浏览器重启后；Chrome 也可能在扩展最后一个标签页关闭后收回授权，未验证。授权提示选 Allow on every visit 可避免）：按钮 `Save to <文件夹名>` → 点击后浏览器请求授权 → 写入。
4. `Choose Another Folder…`：始终可用；选中的新文件夹成为默认。
5. 同名 `.org` 已存在：不自动写；提示文件已存在，按钮变为 `Overwrite <文件名>`，也可换文件夹。
6. 浏览器不支持 File System Access API 或选择器出错：页面直接打开另存为对话框（`chrome.downloads` `saveAs`），不带图片的存 `.org`，带图片的存 ZIP。

回退：任何一步取消（选择器 Esc、拒绝授权）显示 `Cancelled by user.`，可重试。

## Edge Cases
- 记住的文件夹被移动 / 删除：写入报错，提示换文件夹。
- 保存页超过 1 小时未操作：数据被清理，显示 `Data not found or expired.`（沿用 task016）。

## Acceptance Criteria
- [x] 首次 Save 选择文件夹后成功写入。
- [x] 第二次 Save 不弹任何对话框，文件写入同一文件夹，页面自动关闭。
- [x] Save (with images) 使用同一默认文件夹，图片写入 `images/`。
- [x] 换文件夹后，后续保存进新文件夹。
- [x] 同名文件存在时不覆盖，点 Overwrite 后才覆盖。

## 代价
- 不带图片的 Save 也会短暂打开一个标签页。
- 浏览器重启后（也可能是每次保存页关闭后，待验证）保存需点一次授权，除非授权时选 Allow on every visit。
