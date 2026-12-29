# 内蔵の規制リストをスナップショットとして取り出す

- 必要な理由: Studio で、内蔵版と新しく取得した版の差分を比較したい。
- 入力例: `regulatory_snapshot_json("jp_prtr")`
- 期待出力: `RegulatoryRegistry` と `sds_assess_changes_json` が受け付ける RegistrySnapshot の配列
- 未判定理由: 0.3.0 の WASM は内蔵スナップショットを返さない。
- 境界値テスト: 収録のない制度コードはエラー。返した配列をそのまま前版・現版に渡すと変更0件。
