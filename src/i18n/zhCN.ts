import type { Dictionary } from './en'

export const zhCN: Dictionary = {
  nav: { substances: '物质', regulations: '法规检索', imports: '批量核对', home: '项目', settings: '设置', menu: '菜单', project: '当前项目', noProject: '无项目' },
  common: { close: '关闭', cancel: '取消', retry: '重试', loading: '加载中…' },
  a11y: { sidebar: '侧边栏', sidebarDescription: '应用菜单', toggleSidebar: '展开或收起侧边栏', breadcrumb: '当前位置' },
  save: { saving: '正在保存…', saved: '已保存', error: '保存失败' },
  command: { open: '搜索', title: '搜索与命令', description: '跳转页面或切换项目', placeholder: '输入页面、项目或命令…', empty: '没有匹配项。', pages: '页面', projects: '切换项目', actions: '操作', language: '语言' },
  project: {
    create: '新建项目', rename: '重命名', name: '项目名称', createTitle: '新建项目', renameTitle: '重命名项目',
    description: '项目用于归集一组工作，仅保存在此浏览器中。',
    save: '保存', required: '请输入项目名称。', tooLong: '请控制在100个字符以内。',
    failed: '项目未能保存。您的输入已保留。请释放存储空间后重试。',
  },
  home: {
    title: '项目', emptyTitle: '还没有项目', emptyText: '请新建项目、从备份恢复，或试用示例。',
    restore: '从备份恢复', sample: '试用示例', updated: '更新时间', created: '创建时间',
    current: '当前', select: '设为当前项目',
  },
  table: {
    filter: '筛选', columns: '显示列', selected: '已选择: {{count}}', total: '共{{count}}行', previous: '上一页', next: '下一页',
    noMatch: '没有符合筛选条件的行。', rowMenu: '{{name}}的操作', selectRow: '选择{{name}}', selectAll: '选择所有行',
  },
  search: {
    substance: 'CAS号或准确名称', asOf: '基准日期', laws: '适用法规', run: '检索', check: '查询', running: '检索中…',
    required: '请输入CAS号或名称。', dateRequired: '请输入日期。', lawRequired: '请至少选择一项法规。',
    invalid: '不是有效的CAS号，请核对数字（例如 71-43-2）。', failed: '检索失败，数据未更改。',
    loadingLaws: '正在加载内置清单…', lawsFailed: '引擎加载失败。', queried: '查询内容：{{query}}',
  },
  result: {
    law: '法规', outcome: '结果', listed: '已收录：需复核', notListed: '本清单未收录', insufficient: '信息不足',
    unsupported: '不支持', entry: '收录条目', reasons: '原因', evidence: '依据', evidenceFor: '{{law}}的依据',
    designation: '指定类别', cas: 'CAS号', none: '没有匹配条目。这并不表示该法规不适用。',
    input: '输入', engineStatus: '引擎判定状态', unconfirmed: '未评估阈值、形态和豁免条件。',
  },
  substance: {
    title: '物质', candidates: '候选', noCandidates: '未找到物质。名称检索仅匹配清单中的准确名称。',
    register: '登记', registerTitle: '登记物质', name: '名称', cas: 'CAS号', nameRequired: '请输入名称。',
    duplicate: '该CAS号已在本项目中登记。', failed: '物质未能保存，您的输入已保留。',
    registered: '已登记物质', registeredAt: '登记时间', empty: '本项目尚未登记物质。',
    needProject: '请先新建项目再登记物质。', checkRegulations: '查询法规', choose: '从已登记中选择',
    ambiguous: '该名称匹配多个CAS号，系统不会自动确定。', done: '物质已登记。',
  },
  batch: {
    title: '批量核对', file: 'CSV、TSV或Excel（.xlsx）文件', paste: '或粘贴表格单元格', read: '读取粘贴内容',
    sheet: '工作表', header: '第一行是列名', casColumn: 'CAS号列', nameColumn: '名称列', noColumn: '无',
    needColumn: '请选择CAS号列或名称列。', checkTitle: '运行前检查', summary: '行数: {{rows}}。不同输入: {{unique}}。重复行: {{repeated}}。无输入行: {{empty}}。',
    run: '开始核对', cancel: '中止', progress: '已核对 {{done}} / {{total}}', cancelled: '已中止，未保留任何结果。',
    line: '行号', outcome: '行状态', ok: '已核对', empty: '无输入', invalid: 'CAS号格式错误', failed: '处理失败',
    retry: '重新运行失败行', csv: '下载CSV', xlsx: '下载Excel', exportFailed: '无法创建文件。',
    queried: '查询内容', listedNames: '收录条目', engineStatus: '判定状态', reasons: '原因', engineVersion: '引擎版本', dataVersions: '数据版本',
  },
  tableErrors: {
    tooLarge: '文件超过5 MB。', tooManyRows: '表格超过10,000行。',
    unreadable: '无法读取文件，请另存为.xlsx或CSV后重试。', emptyTable: '表格为空。',
  },
  sample: { banner: '当前显示的是示例数据，与您自己的项目分开保存。', leave: '退出示例', name: '示例：溶剂混合物核查' },
  settings: {
    title: '设置', language: '显示语言', languageHelp: '仅更改界面语言，不影响文档语言或适用法域。',
    backup: '备份与恢复', backupHelp: '备份以可读文本形式包含项目名称、设置和附件，请妥善保管。',
    export: '下载备份', exportFailed: '无法创建备份。', exported: '备份已下载。',
    file: '备份文件', restoreTitle: '恢复此备份？', restoreSummary: '{{projects}}个项目、{{attachments}}个附件，创建于{{date}}。',
    restoreNote: '将作为新项目添加，现有数据不会更改。', restore: '恢复', restored: '已恢复{{count}}个项目。',
    engine: '判定引擎', engineHelp: '使用内置的Chemilva引擎执行固定测试查询（CAS 71-43-2、日本、2026-12-27）。',
    run: '检查引擎', running: '检查中…', match: '与预期结果一致', mismatch: '与预期结果不一致',
    engineFailed: '引擎加载失败。您仍可查看和备份数据。',
  },
  engine: {
    status: '状态', substance: '物质', basisDate: '基准日期', version: '引擎版本', dataset: '数据版本', sources: '来源',
    reasons: '原因', retrieved: '获取日期 {{date}}', notice: '这是供复核的清单匹配结果，并非合规判定。',
  },
  errors: {
    tooLarge: '文件超过50 MB。', notJson: '文件已损坏或不是备份文件。', notBackup: '这不是Chemilva Studio的备份。',
    futureVersion: '该备份由更新版本创建。请更新应用后再恢复。', invalid: '备份内容无效。',
    integrity: '备份在创建后被修改或已损坏。', quota: '存储空间不足，数据未更改。',
    unknown: '出现问题，数据未更改。', storage: '此浏览器无法打开本地数据库。',
  },
}
