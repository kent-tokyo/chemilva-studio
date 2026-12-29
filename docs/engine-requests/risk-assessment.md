# 作業別リスク評価（CREATE-SIMPLE 相当）

## 必要なもの

版と出典を指定できる評価API。入力が不足する場合は判定せず、不足項目を返す。

## 入力例

```json
{ "method": "create-simple", "version": "3.2.1",
  "substance": { "cas": "108-88-3" }, "physical_form": "liquid",
  "amount": { "value": "1", "unit": "L" }, "ventilation": "general",
  "hours_per_day": "1", "days_per_week": "5" }
```

## 期待出力

`{ status: "assessed" | "needs_information" | "not_supported", routes: [...], missing: [...], method: {name, version, source_url}, limitations: [...] }`

数値と区分は公式ツール 3.2.1 の出力と一致すること（入力例ごとに公式ツールで作った期待値を付ける）。

## 未判定にする理由と境界値テスト

- 換気・取扱量・時間のいずれかが不明 → `needs_information`。安全側の値で代用しない。
- 対象外の性状・作業（プロセスの危険性など） → `not_supported`。
- 取扱量の区分の境界（mL/L/kL）の直前・直後。
