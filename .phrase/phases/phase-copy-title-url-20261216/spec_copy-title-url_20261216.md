# Spec: 复制为「一行标题 + 一行链接」

## Summary
在现有 `[[url][title]]` 之外，多一个复制选项：第一行是标题，第二行是裸 URL。

## Goals & Non-goals
- Goals：右键链接 → `Copy Link as Title + URL`；右键页面空白 / 工具栏弹出菜单 → `Copy Page as Title + URL`。
- Non-goals：不改现有 `Copy Link as Org-Mode` / `Copy Page as Org-Mode Link` 的输出；不加设置项。

## User Flows
- 右键链接 → 选 `Copy Link as Title + URL` → 剪贴板为 `链接文字\nURL`（开启 Decode URI 时 URL 先解码，与 Copy Link as Org-Mode 一致）。
- 右键页面 / 点工具栏图标 → 选 `Copy Page as Title + URL` → 剪贴板为 `页面标题\nURL`。
- 失败：页面不能注入脚本时弹出错误通知，与其他复制操作相同。

## Edge Cases
- 标题内的换行、制表符合并为一个空格，保证只占一行。
- 标题为空（例如图片链接没有 linkText）→ 标题行用 URL。
- 标题不做 org 转义（纯文本行）。HTML 剪贴板内容做转义。

## Acceptance Criteria
- 两个菜单项出现在对应右键菜单中，工具栏弹出菜单多一项 `Copy Page as Title + URL`。
- 粘贴结果是两行：标题、URL。
