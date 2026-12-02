# Tasks: 默认保存目录

依据：`DONE-SPEC-default-save-dir_20261120.md`、`DONE-PLAN-default-save-dir_20261120.md`

- task018 [x] 保存页记住默认文件夹并自动写入；Save（不带图片）改走保存页。有权限直接写并关闭；无权限显示 `Save to <文件夹>`；`Choose Another Folder…`；同名文件不自动覆盖；不支持 File System Access API 时下载 `.org` / ZIP。验证：`npm run build`、`npm test`；手动——连续两次 Save，第二次无对话框；Save (with images) 同一文件夹；换文件夹；同名保护；重启浏览器后一次点击授权（2026-11-28 用户在浏览器中确认通过）。影响：`src/save_folder/`、`src/background.ts`、`README.org`。
