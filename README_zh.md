# Chemilva Studio

[English](README.md) | [日本語](README_ja.md) | **简体中文**

基于 [Chemilva](https://github.com/kent-tokyo/chemilva) 引擎、用于化学品产品安全工作的浏览器应用。数据保存在浏览器中。本应用不保证法规合规。

当前版本 0.1.0（Phase 01）：项目管理、备份与恢复、语言切换和引擎检查。物质检索、配方和文档功能将在后续阶段添加（[计划](docs/plan.md)，日语）。

## 启动

需要 Node 22.13 或更高版本（见 `.nvmrc`）和 npm 10。

```sh
npm ci
npm run dev                      # http://localhost:5173
```

## 验证

```sh
npm run lint
npm run typecheck
npm test                         # 单元测试与真实 WASM 的契约测试
npm run build
npx playwright install chromium  # 仅首次
npm run test:e2e
```

## 操作

1. **项目**：点击“新建项目”，或试用示例。示例数据单独保存。
2. **切换**：使用侧边栏顶部的选择框，或按 ⌘K / Ctrl+K。
3. **语言**：在设置中选择 English（默认）、日本語或简体中文。
4. **备份**：“设置 → 下载备份”。恢复时先检查文件，再作为新项目添加。
5. **引擎**：“设置 → 检查引擎”使用内置 WASM 查询 CAS 71-43-2。

清除浏览器的网站数据会同时删除项目，请保存备份。
