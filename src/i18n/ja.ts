import type { Dictionary } from './en'

export const ja: Dictionary = {
  nav: { home: 'プロジェクト', settings: '設定', menu: 'メニュー', project: '現在のプロジェクト', noProject: 'プロジェクトなし' },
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
    restore: 'バックアップから復元', sample: 'サンプルで試す', filter: '名前で絞り込み', columns: '表示する列', updated: '更新日時', created: '作成日時',
    current: '使用中', select: 'このプロジェクトに切り替える', selected: '{{count}}件を選択中', total: '全{{count}}件', previous: '前へ', next: '次へ',
    noMatch: '条件に一致するプロジェクトはありません。', rowMenu: '{{name}}の操作', selectRow: '{{name}}を選択', selectAll: 'すべての行を選択',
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
