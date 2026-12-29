import type { Dictionary } from './en'

export const ja: Dictionary = {
  nav: { substances: '物質', regulations: '規制検索', imports: '一括照合', home: 'プロジェクト', settings: '設定', menu: 'メニュー', project: '現在のプロジェクト', noProject: 'プロジェクトなし' },
  common: { close: '閉じる', cancel: 'キャンセル', retry: '再試行', loading: '読み込み中…' },
  a11y: { sidebar: 'サイドバー', sidebarDescription: 'アプリのメニュー', toggleSidebar: 'サイドバーの開閉', breadcrumb: '現在の位置' },
  save: { saving: '保存中…', saved: '保存済み', error: '保存に失敗しました' },
  command: { open: '検索', title: '検索とコマンド', description: 'ページの移動とプロジェクトの切替', placeholder: 'ページ名、プロジェクト名、操作を入力…', empty: '該当する項目はありません。', pages: 'ページ', projects: 'プロジェクトを切り替える', actions: '操作', language: '言語' },
  project: {
    create: '新規プロジェクト', rename: '名称変更', name: 'プロジェクト名', createTitle: '新規プロジェクト', renameTitle: 'プロジェクト名の変更',
    description: 'プロジェクトは作業のまとまりです。このブラウザ内にだけ保存されます。',
    save: '保存', required: 'プロジェクト名を入力してください。', tooLong: '100文字以内にしてください。',
    failed: 'プロジェクトを保存できませんでした。入力内容は残っています。空き容量を確保して、もう一度お試しください。',
  },
  home: {
    title: 'プロジェクト', emptyTitle: 'プロジェクトはまだありません', emptyText: 'プロジェクトを作成するか、バックアップから復元するか、サンプルで試してください。',
    restore: 'バックアップから復元', sample: 'サンプルで試す', updated: '更新日時', created: '作成日時',
    current: '使用中', select: 'このプロジェクトに切り替える',
  },
  table: {
    filter: '絞り込み', columns: '表示する列', selected: '選択中: {{count}}件', total: '全{{count}}件', previous: '前へ', next: '次へ',
    noMatch: '条件に一致する行はありません。', rowMenu: '{{name}}の操作', selectRow: '{{name}}を選択', selectAll: 'すべての行を選択',
  },
  search: {
    substance: 'CAS番号または正確な名称', asOf: '基準日', laws: '対象制度', run: '検索', check: '照会', running: '検索中…',
    required: 'CAS番号か名称を入力してください。', dateRequired: '日付を入力してください。', lawRequired: '制度を1つ以上選んでください。',
    invalid: 'CAS番号として正しくありません。数字を確認してください（例：71-43-2）。', failed: '検索に失敗しました。データは変更されていません。',
    loadingLaws: '収録リストを読み込み中…', lawsFailed: 'エンジンを読み込めませんでした。', queried: '照会した入力：{{query}}',
  },
  result: {
    law: '制度', outcome: '結果', listed: '収録あり・要確認', notListed: 'このリストに収録なし', insufficient: '情報不足',
    unsupported: '未対応', entry: '収録項目', reasons: '理由', evidence: '根拠', evidenceFor: '{{law}}の根拠',
    designation: '指定区分', cas: 'CAS番号', none: '一致する項目はありません。法令の対象外という意味ではありません。',
    input: '入力', engineStatus: 'エンジンの判定状態', unconfirmed: '裾切値、性状、適用除外は評価していません。',
  },
  substance: {
    title: '物質', candidates: '候補', noCandidates: '該当する物質がありません。名称検索はリストの収録名と完全一致する場合だけ見つかります。',
    register: '登録', registerTitle: '物質の登録', name: '名称', cas: 'CAS番号', nameRequired: '名称を入力してください。',
    duplicate: 'このCAS番号は、このプロジェクトに登録済みです。', failed: '物質を保存できませんでした。入力内容は残っています。',
    registered: '登録済みの物質', registeredAt: '登録日時', empty: 'このプロジェクトに登録した物質はまだありません。',
    needProject: '物質を登録するにはプロジェクトを作成してください。', checkRegulations: '規制を照会', choose: '登録済みから選ぶ',
    ambiguous: 'この名称は複数のCAS番号に一致します。自動では確定しません。', done: '物質を登録しました。',
  },
  batch: {
    title: '一括照合', file: 'CSV・TSV・Excel（.xlsx）ファイル', paste: 'または表計算ソフトのセルを貼り付け', read: '貼り付けた表を読み込む',
    sheet: 'シート', header: '1行目は列名', casColumn: 'CAS番号の列', nameColumn: '名称の列', noColumn: 'なし',
    needColumn: 'CAS番号か名称の列を選んでください。', checkTitle: '実行前の確認', summary: '行数: {{rows}}。異なる入力: {{unique}}。重複行: {{repeated}}。入力のない行: {{empty}}。',
    run: '照合を実行', cancel: '中止', progress: '{{total}}件中{{done}}件を照合', cancelled: '中止しました。結果は残していません。',
    line: '行番号', outcome: '行の状態', ok: '照合済み', empty: '入力なし', invalid: 'CAS番号の形式不正', failed: '処理失敗',
    retry: '失敗行を再実行', csv: 'CSVで保存', xlsx: 'Excelで保存', exportFailed: 'ファイルを作成できませんでした。',
    queried: '照会した入力', listedNames: '収録項目', engineStatus: '判定状態', reasons: '理由', engineVersion: 'エンジン版', dataVersions: 'データ版',
  },
  tableErrors: {
    tooLarge: 'ファイルが5 MBを超えています。', tooManyRows: '表が10,000行を超えています。',
    unreadable: 'ファイルを読み取れません。.xlsxかCSVで保存し直してください。', emptyTable: '表が空です。',
  },
  sample: { banner: 'サンプルデータを表示しています。ご自身のプロジェクトとは別に保存されます。', leave: 'サンプルを終了', name: 'サンプル：溶剤混合物の確認' },
  settings: {
    title: '設定', language: '表示言語', languageHelp: '画面の言語だけを変えます。帳票の言語や法域は変わりません。',
    backup: 'バックアップと復元', backupHelp: 'バックアップには、プロジェクト名、設定、添付が読める形式で含まれます。安全な場所に保管してください。',
    export: 'バックアップを書き出す', exportFailed: 'バックアップを作成できませんでした。', exported: 'バックアップを書き出しました。',
    file: 'バックアップファイル', restoreTitle: 'このバックアップを復元しますか？', restoreSummary: 'プロジェクト{{projects}}件、添付{{attachments}}件（作成日時：{{date}}）。',
    restoreNote: '新しいプロジェクトとして追加します。既存のデータは変更されません。', restore: '復元', restored: '{{count}}件のプロジェクトを復元しました。',
    engine: '判定エンジン', engineHelp: '同梱のChemilvaエンジンで、固定のテスト照会（CAS 71-43-2、日本、2026-12-27）を実行します。',
    run: 'エンジンを確認', running: '確認中…', match: '期待どおりの結果です', mismatch: '期待した結果と異なります',
    engineFailed: 'エンジンを読み込めませんでした。データの閲覧とバックアップは引き続き行えます。',
  },
  engine: {
    status: '状態', substance: '物質', basisDate: '基準日', version: 'エンジン版', dataset: 'データ版', sources: '出典',
    reasons: '理由', retrieved: '取得日 {{date}}', notice: 'これは確認用のリスト照合であり、法令適合の判定ではありません。',
  },
  errors: {
    tooLarge: 'ファイルが50 MBを超えています。', notJson: 'ファイルが壊れているか、バックアップではありません。', notBackup: 'Chemilva Studioのバックアップではありません。',
    futureVersion: '新しい版で作成されたバックアップです。アプリを更新してから復元してください。', invalid: 'バックアップの内容が正しくありません。',
    integrity: 'バックアップは作成後に変更されたか、壊れています。', quota: '保存容量が足りません。データは変更されていません。',
    unknown: '問題が発生しました。データは変更されていません。', storage: 'このブラウザではローカルデータベースを開けません。',
  },
}
