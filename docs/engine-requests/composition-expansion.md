# 階層配合の展開・範囲計算（Phase 03 で必要）

本体への要求: https://github.com/kent-tokyo/chemilva/issues/40 （2026-12-29 起票）

対応: chemilva#41（0.4.0）の `composition_expand_json` に接続した。

未判定の理由: 0.3.0 の `mixture::Mixture` は平坦な成分一覧だけを受け付け、展開関数が Rust にも WASM にもない。Studio では代用の計算を作らない。

## Proposed

A function (Rust, plus a JSON binding in `chemilva-wasm`), for example `composition_expand_json(input)`:

- input: items, each with `id`, a basis (`mass_percent`, `volume_percent`, `mole_percent`) and lines. A line refers to a CAS number, another item, or an undisclosed part, with a `{min, max}` percent range or no value.
- output: per substance, the total range and every contributing path; the undisclosed or unknown share kept as its own entry.

## Example

Material A = α 70 %, β 30 %. Material B = α 20 %, γ 80 %. Product = A 60 %, B 40 %, all mass percent.
Expected: α 50 %, β 18 %, γ 32 %.

## Boundary cases to test

- A cycle (A → B → A) is an error.
- An undisclosed or missing amount is never counted as 0 %.
- A range with `min > max` is rejected.
- Different bases are not added without a sourced conversion.
- A product of ranges stays exact in `Percent` units, with a documented rounding direction (widen, not narrow).

