# 配信と復旧

配信先はリポジトリの `wrangler.jsonc`（Cloudflare Workers の静的アセット、`studio.chemilva.com`）。仕様の「Cloudflare Pages向け」は、同じ静的出力をPagesに置いても満たせる（ビルドコマンド `npm run build`、出力 `dist`）。**公開は担当者の判断で行う。CIは配信しない。**

## ビルドと確認

```sh
npm ci && npm run build      # dist/ と dist/sw.js
npm run preview              # http://localhost:4173
```

| 項目 | 内容 |
|---|---|
| SPA直リンク | `not_found_handling: single-page-application`。Pagesでは `404.html` を置かなければ同じ動作 |
| WASM | `application/wasm` で配信する。20MBのエンジンは1ファイル25MiBの上限内（超えたら配信できない） |
| ヘッダー | `public/_headers`。`/assets/*` は不変キャッシュ、`/sw.js` は `no-cache` |
| 外部通信 | CSPは `connect-src 'self'`。解析・CDN・同期はない |

## キャッシュと更新

`sw.js` はビルドごとのファイル一覧と版（内容のハッシュ）を持つ。新しい版は全ファイルの取得に成功してから待機し、利用者が「更新する」を押すと切り替わる。直前の版のキャッシュは残す。初回の取得量は約45MB。

## 復旧

- 不具合のある版を出した場合は、直前のコミットをビルドして再配信する。内容が変わるので、利用者には更新として届く。
- 利用者側で画面が壊れた場合は、再読み込み、次にブラウザの開発者ツールでサービスワーカーを登録解除する。**サイトデータは削除しない**（データが消える）。
- データの形式はIndexedDB（Dexie）の版で上がるだけで、下げられない。DB版を上げた版から古い版へ戻すと開けないので、戻す場合は同じDB版を持つビルドを使う。
