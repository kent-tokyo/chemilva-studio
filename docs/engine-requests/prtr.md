# PRTR の取扱量の計算

## 必要なもの

製品版の配合と、事業所・年度の出庫量から、対象物質ごとの取扱量（kg）と含有率の裾切りを返すAPI。排出量の推定は対象外。

## 入力例

```json
{ "fiscal_year": 2026,
  "issues": [{ "item": "rev_p", "quantity": { "value": "30", "unit": "kg" } }],
  "items": [{ "id": "rev_p", "basis": "mass_percent",
    "lines": [{ "component": { "kind": "cas", "cas": "108-88-3" }, "percent": { "min": "70", "max": "70" } }] }] }
```

## 期待出力

`{ substances: [{ cas, designation, handled_kg: { min: "21", max: "21" }, threshold_percent, below_threshold_items: [] }], unknown_items: [], sources: [...] }`

## 未判定にする理由と境界値テスト

- 体積で出庫され密度がない → `needs_information`。0にしない。
- 配合に不明部分がある → 対象物質に `unknown_items` を付ける。
- 含有率が裾切り（第一種 1%、特定第一種 0.1%）の直前・ちょうど・直後。幅が境界をまたぐ場合は未判定。
- 同じ製品版とその原料の両方を出庫 → 二重計上の警告。
