# Chemilva Studio

[English](README.md) | **日本語** | [简体中文](README_zh.md)

[Chemilva](https://github.com/kent-tokyo/chemilva)エンジンを使う、化学品の製品安全業務向けブラウザアプリです。データはブラウザ内に保存します。法令適合を保証するものではありません。

現在は0.1.0（Phase 01）で、プロジェクト管理、バックアップと復元、言語切替、エンジン確認ができます。物質検索、配合、文書作成は以降のPhaseで追加します（[計画](docs/plan.md)）。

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

ブラウザのサイトデータを削除するとプロジェクトも消えます。バックアップを保管してください。
