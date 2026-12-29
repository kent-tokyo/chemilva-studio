export const en = {
  nav: { home: 'Projects', settings: 'Settings', menu: 'Menu', project: 'Current project', noProject: 'No project' },
  common: { close: 'Close', cancel: 'Cancel', retry: 'Retry', loading: 'Loading…' },
  a11y: { sidebar: 'Sidebar', sidebarDescription: 'Application menu', toggleSidebar: 'Toggle sidebar', breadcrumb: 'Breadcrumb' },
  save: { saving: 'Saving…', saved: 'Saved', error: 'Save failed' },
  command: { open: 'Search', title: 'Search and commands', description: 'Go to a page or switch projects', placeholder: 'Type a page, project or command…', empty: 'No results.', pages: 'Pages', projects: 'Switch project', actions: 'Actions', language: 'Language' },
  project: {
    create: 'New project', rename: 'Rename', name: 'Project name', createTitle: 'New project', renameTitle: 'Rename project',
    description: 'A project keeps one set of work together. It is stored only in this browser.',
    save: 'Save', required: 'Enter a project name.', tooLong: 'Use 100 characters or fewer.',
    failed: 'The project was not saved. Your input is kept. Free up storage and try again.',
  },
  home: {
    title: 'Projects', emptyTitle: 'No projects yet', emptyText: 'Create a project, restore a backup, or try the sample.',
    restore: 'Restore from backup', sample: 'Try the sample', filter: 'Filter by name', columns: 'Columns', updated: 'Updated', created: 'Created',
    current: 'Current', select: 'Make current', selected: 'Selected: {{count}}', total: 'Projects: {{count}}', previous: 'Previous', next: 'Next',
    noMatch: 'No project matches the filter.', rowMenu: 'Actions for {{name}}', selectRow: 'Select {{name}}', selectAll: 'Select all rows',
  },
  sample: { banner: 'You are viewing sample data. It is stored apart from your own projects.', leave: 'Leave the sample', name: 'Sample: solvent mixture review' },
  settings: {
    title: 'Settings', language: 'Display language', languageHelp: 'Changes the interface only, not documents or jurisdictions.',
    backup: 'Backup and restore', backupHelp: 'A backup holds project names, settings and attachments as readable text. Keep it somewhere safe.',
    export: 'Download backup', exportFailed: 'The backup could not be created.', exported: 'Backup downloaded.',
    file: 'Backup file', restoreTitle: 'Restore this backup?', restoreSummary: 'Projects: {{projects}}, attachments: {{attachments}}, created {{date}}.',
    restoreNote: 'They are added as new projects. Existing data is not changed.', restore: 'Restore', restored: 'Projects restored: {{count}}.',
    engine: 'Rule engine', engineHelp: 'Runs a fixed test lookup (CAS 71-43-2, Japan, 2026-12-27) on the bundled Chemilva engine.',
    run: 'Run engine check', running: 'Checking…', match: 'Matches the expected result', mismatch: 'Differs from the expected result',
    engineFailed: 'The engine could not be loaded. Your data is still available and can be backed up.',
  },
  engine: {
    status: 'Status', substance: 'Substance', basisDate: 'Basis date', version: 'Engine version', dataset: 'Data version', sources: 'Sources',
    reasons: 'Reasons', retrieved: 'retrieved {{date}}', notice: 'This is a list match for review, not a compliance decision.',
  },
  errors: {
    tooLarge: 'The file is larger than 50 MB.', notJson: 'The file is damaged or is not a backup.', notBackup: 'This is not a Chemilva Studio backup.',
    futureVersion: 'This backup was made by a newer version. Update the app, then restore.', invalid: 'The backup contents are not valid.',
    integrity: 'The backup was changed or damaged after it was made.', quota: 'There is not enough storage. Nothing was changed.',
    unknown: 'Something went wrong. Nothing was changed.', storage: 'This browser cannot open its local database.',
  },
}

export type Dictionary = typeof en
