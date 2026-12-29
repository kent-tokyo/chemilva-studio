# Chemilva Studio

[English](README.md) | [日本語](README_ja.md) | **简体中文**

基于 [Chemilva](https://github.com/kent-tokyo/chemilva) 引擎、用于化学品产品安全工作的浏览器应用。数据保存在浏览器中。本应用不保证法规合规。

当前版本 0.6.0：收到的SDS与原料表（PDF、DOCX、XLSX、SDS JSON）的原件保存、核对确认、与旧版比较并写入原料草稿版本；供应商、原料、产品和物质的自定义字段与多语言名称；从已确定的产品版本创建SDS（16项、一致性校验、JSON与日本厚劳省格式导入导出、A4打印／保存PDF）、配方比较、基于自有数据的GHS分类辅助，以及物质检索、日本法规清单查询、批量核对，以及带版本的供应商、原料和产品管理。引擎支持配方展开之前无法显示合计值（chemilva#40）。标签等功能将在后续阶段添加（[计划](docs/plan.md)，日语）。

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

## 部署

这是静态应用。部署到 Cloudflare Workers：运行 `npm run build && npx wrangler@4.177.0 deploy`，同时会绑定 `studio.chemilva.com`。数据按源（origin）存储，请从一开始就使用正式域名发布，项目不会迁移到其他地址。

## 操作

1. **项目**：点击“新建项目”，或试用示例。示例数据单独保存。
2. **切换**：使用侧边栏顶部的选择框，或按 ⌘K / Ctrl+K。
3. **语言**：在设置中选择 English（默认）、日本語或简体中文。
4. **备份**：“设置 → 下载备份”。恢复时先检查文件，再作为新项目添加。
5. **引擎**：“设置 → 检查引擎”使用内置 WASM 查询 CAS 71-43-2。

**配方**：在“原料”或“产品”中新建记录并添加行，或粘贴 `108-88-3	70`、`M-001	60-70	%	mass	SDS p.3` 这样的行。“确定此版本”后内容固定。原料修订后，可在“使用处”为每个产品生成切换草案。

**自定义字段与名称**：在列表页的“自定义字段”中添加字段，并用日语、英语或中文命名。记录中的“其他语言的名称”会按界面或文档语言显示。

**配方比较**：在有确定版本的产品中打开“配方比较”，新建方案A或B。在“GHS数据”中导入数据，为每个物质采用记录后，将方案采用为新版本。包含原料的产品暂不能评价。

**SDS**：在“SDS → 新建SDS”中选择已确定的产品版本、目标国家和语言。填写各部分和来源，修正“校验结果”中的错误后确定版本。“打印／保存PDF”使用浏览器打印窗口（页码需要 Chrome 或 Edge 131+）。仅检查文档内部一致性，不确认法规合规。

清除浏览器的网站数据会同时删除项目，请保存备份。

## 检索与批量核对

- **物质**：按 CAS 号（如 `71-43-2`）或清单中的准确名称检索，并登记到项目。
- **法规检索**：指定基准日期查询，打开某一行可查看来源和数据版本。
- **批量核对**：选择文件或粘贴表格，指定 CAS 列后运行，并下载 CSV 或 Excel（上限 5 MB、10,000 行）。

## 许可证

MIT OR Apache-2.0（任选其一），见 [LICENSE-MIT](LICENSE-MIT)、[LICENSE-APACHE](LICENSE-APACHE) 和 [NOTICE](NOTICE)。内置引擎包含的公开数据有各自的使用条款，见 Chemilva 的[第三方声明](https://github.com/kent-tokyo/chemilva/blob/master/THIRD_PARTY_NOTICES.md)。
