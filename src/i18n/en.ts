export const en = {
  nav: { substances: 'Substances', regulations: 'Regulations', imports: 'Batch check', home: 'Projects', settings: 'Settings', menu: 'Menu', project: 'Current project', noProject: 'No project' },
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
    restore: 'Restore from backup', sample: 'Try the sample', updated: 'Updated', created: 'Created',
    current: 'Current', select: 'Make current',
  },
  table: {
    filter: 'Filter', columns: 'Columns', selected: 'Selected: {{count}}', total: 'Rows: {{count}}', previous: 'Previous', next: 'Next',
    noMatch: 'Nothing matches the filter.', rowMenu: 'Actions for {{name}}', selectRow: 'Select {{name}}', selectAll: 'Select all rows',
  },
  search: {
    substance: 'CAS number or exact name', asOf: 'Basis date', laws: 'Regulations', run: 'Search', check: 'Check', running: 'Searching…',
    required: 'Enter a CAS number or a name.', dateRequired: 'Enter a date.', lawRequired: 'Choose at least one regulation.',
    invalid: 'This is not a valid CAS number. Check the digits, for example 71-43-2.', failed: 'The search failed. Nothing was changed.',
    loadingLaws: 'Loading the bundled lists…', lawsFailed: 'The engine could not be loaded.', queried: 'Searched as {{query}}',
  },
  result: {
    law: 'Regulation', outcome: 'Result', listed: 'Listed: review', notListed: 'Not in this list', insufficient: 'Insufficient information',
    unsupported: 'Not covered', entry: 'Listed entry', reasons: 'Reasons', evidence: 'Evidence', evidenceFor: 'Evidence for {{law}}',
    designation: 'Designation', cas: 'CAS numbers', none: 'No entry matched. This does not mean the law does not apply.',
    input: 'Input', engineStatus: 'Engine status', unconfirmed: 'Thresholds, forms and exemptions are not evaluated.',
  },
  substance: {
    title: 'Substances', candidates: 'Candidates', noCandidates: 'No substance found. Name search finds exact listed names only.',
    register: 'Register', registerTitle: 'Register substance', name: 'Name', cas: 'CAS number', nameRequired: 'Enter a name.',
    duplicate: 'This CAS number is already registered in this project.', failed: 'The substance was not saved. Your input is kept.',
    registered: 'Registered substances', registeredAt: 'Registered', empty: 'No substances registered in this project yet.',
    needProject: 'Create a project to register substances.', checkRegulations: 'Check regulations', choose: 'Choose registered',
    ambiguous: 'This name matches several CAS numbers. None is chosen for you.', done: 'Substance registered.',
  },
  batch: {
    title: 'Batch check', file: 'CSV, TSV or Excel (.xlsx) file', paste: 'Or paste cells from a spreadsheet', read: 'Read pasted cells',
    sheet: 'Sheet', header: 'The first row holds column names', casColumn: 'CAS number column', nameColumn: 'Name column', noColumn: 'None',
    needColumn: 'Choose a CAS or name column.', checkTitle: 'Before running', summary: 'Rows: {{rows}}. Different inputs: {{unique}}. Repeated rows: {{repeated}}. Rows without input: {{empty}}.',
    run: 'Run check', cancel: 'Cancel', progress: '{{done}} of {{total}} inputs checked', cancelled: 'Cancelled. No results were kept.',
    line: 'Line', outcome: 'Row result', ok: 'Checked', empty: 'No input', invalid: 'Invalid CAS number', failed: 'Failed',
    retry: 'Run failed rows again', csv: 'Download CSV', xlsx: 'Download Excel', exportFailed: 'The file could not be created.',
    queried: 'Searched as', listedNames: 'listed entries', engineStatus: 'engine status', reasons: 'reasons', engineVersion: 'Engine version', dataVersions: 'Data versions',
  },
  tableErrors: {
    tooLarge: 'The file is larger than 5 MB.', tooManyRows: 'The table has more than 10,000 rows.',
    unreadable: 'The file could not be read. Save it as .xlsx or CSV and try again.', emptyTable: 'The table is empty.',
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
