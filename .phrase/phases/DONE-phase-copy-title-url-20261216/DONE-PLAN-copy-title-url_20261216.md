# Plan: 复制为「一行标题 + 一行链接」

## Milestones
- task019：新增两个复制入口 + 格式函数 + 单元测试 + README。

## Scope
`src/title-and-url.ts`（新）、`src/background.ts`、`src/common.ts`（PAGE_ACTIONS，工具栏菜单随之出现）、`README.org`、`test/title-and-url.test.ts`。

## Risks
- 右键菜单多两项，菜单变长。
- 工具栏菜单由 PAGE_ACTIONS 生成，新项会自动出现；未给它分配快捷键。

## Rollback
回退 task019 的提交即可，不涉及存储与设置项。
