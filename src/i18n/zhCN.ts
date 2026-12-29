import type { Dictionary } from './en'

export const zhCN: Dictionary = {
  nav: { home: '项目', settings: '设置', menu: '菜单', project: '当前项目', noProject: '无项目' },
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
    restore: '从备份恢复', sample: '试用示例', filter: '按名称筛选', columns: '显示列', updated: '更新时间', created: '创建时间',
    current: '当前', select: '设为当前项目', selected: '已选择{{count}}项', total: '共{{count}}个项目', previous: '上一页', next: '下一页',
    noMatch: '没有符合筛选条件的项目。', rowMenu: '{{name}}的操作', selectRow: '选择{{name}}', selectAll: '选择所有行',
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
