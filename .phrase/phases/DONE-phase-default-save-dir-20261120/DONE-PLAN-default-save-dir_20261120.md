# Plan: 默认保存目录

依据：`DONE-SPEC-default-save-dir_20261120.md`

## Milestones
- M1 保存页支持默认文件夹自动写入、同名保护、换文件夹（task018）
- M2 Save（不带图片）改走保存页（task018）
- M3 用户手动验证、发布

## Scope
`src/save_folder/`、`src/background.ts`、README。两种保存共用 IndexedDB `caom-save-folder` 中已有的 `lastDir`。暂存数据沿用 `save_folder_<ts>` 键，`purgeStaleSaveData` 照常清理。

## Risks & Dependencies
- `queryPermission` 在浏览器重启后多半返回 `prompt`，需一次点击。
- 保存页自动写入后自动关闭，用户可能来不及看到结果；成功后仍显示状态约 1.5 秒。

## Rollback
回退 task018 提交即恢复 `chrome.downloads` 另存为对话框。
