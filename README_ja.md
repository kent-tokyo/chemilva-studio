# Chemilva Studio

[English](README.md) | **日本語** | [简体中文](README_zh.md)

[Chemilva](https://github.com/kent-tokyo/chemilva)エンジンを使う、化学品の製品安全業務向けブラウザアプリです。データはブラウザ内に保存します。法令適合を保証するものではありません。

現在は0.3.0（Phase 03）で、物質検索、日本の規制リスト照会、一括照合、版を持つ仕入先・原料・製品の管理ができます。配合の集計値は、エンジンに展開機能が入るまで表示できません（chemilva#40）。文書作成は以降のPhaseで追加します（[計画](docs/plan.md)）。

## 起動

Node 22.13以降（`.nvmrc`）とnpm 10が必要です。

```sh
npm ci
npm run dev                      # http://localhost:5173
```

## 検証

```sh
npm run lint
npm run typecheck
npm test                         # 単体テストと実WASMの契約テスト
npm run build
npx playwright install chromium  # 初回のみ
npm run test:e2e
```

## 操作

1. **プロジェクト**：「新規プロジェクト」で作成するか、サンプルで試します。サンプルは別に保存します。
2. **切替**：サイドバー上部の選択欄、または⌘K / Ctrl+K。
3. **言語**：設定でEnglish（初期値）、日本語、简体中文を選びます。
4. **バックアップ**：「設定 → バックアップを書き出す」。復元は検査の後、新しいプロジェクトとして追加します。
5. **エンジン**：「設定 → エンジンを確認」で、同梱WASMによりCAS 71-43-2を照会します。

**配合**：「原料」か「製品」で品目を作り、行を追加するか、`108-88-3	70` や `M-001	60-70	%	mass	SDS p.3` のような表を貼り付けます。「この版を確定」で内容が固定されます。原料を改訂したら「使用先」から製品ごとの切替案を作れます。

ブラウザのサイトデータを削除するとプロジェクトも消えます。バックアップを保管してください。

## 検索と一括照合

- **物質**：CAS番号（例：`71-43-2`）か収録名で検索し、プロジェクトに登録します。
- **規制検索**：基準日を指定して照会し、行を開くと出典とデータ版を確認できます。
- **一括照合**：ファイルを選ぶか表を貼り付け、CAS列を指定して実行し、CSVかExcelで保存します（5 MB、10,000行まで）。

## ライセンス

MIT OR Apache-2.0（どちらかを選択）。[LICENSE-MIT](LICENSE-MIT)、[LICENSE-APACHE](LICENSE-APACHE)、[NOTICE](NOTICE) を参照してください。同梱エンジンに含まれる公開データには別の利用条件があります（Chemilvaの[第三者表示](https://github.com/kent-tokyo/chemilva/blob/master/THIRD_PARTY_NOTICES.md)）。
