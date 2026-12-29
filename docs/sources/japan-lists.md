# Phase 02 で照合する制度の出典

2026-12-29 確認。Studio は規制データを持たず、`@kent-tokyo/chemilva` 0.3.0 の同梱リストを表示する。下の出典・期間・検証例はエンジンの出力をそのまま写したもの。

**確認した範囲**: 下の URL が応答すること。**未確認**: 各一次資料の内容と同梱データの突き合わせ、取得日以降の改正の有無。

**未対応**: 裾切値・性状・適用除外の評価、群指定の構成物質の網羅、EU・米国・中国・韓国（同梱リストなし。画面に出さない）。

## 化管法（PRTR・SDS制度）（`jp_prtr`）

- 収録期間: 2023-04-01〜2026-12-27
- 出典:
  - National Institute of Technology and Evaluation (NITE)「化管法対象物質リスト（NITE-CHRIP・確認済みCAS登録番号収載）」 https://www.nite.go.jp/chem/prtr/msds/msmate.html （エンジンの取得日 2026-12-27）
- 検証例（基準日 2026-12-27）: 71-43-2 → `needs_review`（一致 1件）、7732-18-5 → `insufficient_information`（一致 0件）

## 安衛法 ラベル・SDS対象物質（`jp_ishl`）

- 収録期間: 2026-04-01〜2028-04-02
- 出典:
  - Ministry of Health, Labour and Welfare (MHLW)「労働安全衛生法ラベル表示・SDS交付対象物質一覧（2026-06-05更新、2028年施行分まで）」 https://www.mhlw.go.jp/content/11300000/001708896.xlsx （エンジンの取得日 2026-12-27）
- 検証例（基準日 2026-12-27）: 71-43-2 → `needs_review`（一致 1件）、7732-18-5 → `insufficient_information`（一致 0件）

## 安衛法 濃度基準値設定物質（`jp_ishl_exposure_limit`）

- 収録期間: 2026-10-01〜2027-10-02
- 出典:
  - Ministry of Health, Labour and Welfare (MHLW)「濃度基準値設定物質一覧（2026-12-10更新、2027年10月適用分まで）」 https://www.mhlw.go.jp/content/11300000/001778545.xlsx （エンジンの取得日 2026-12-28）
- 検証例（基準日 2026-12-27）: 71-43-2 → `insufficient_information`（一致 0件）、7732-18-5 → `insufficient_information`（一致 0件）

## 安衛法 がん原性物質（記録30年保存）（`jp_ishl_carcinogen`）

- 収録期間: 2026-04-01〜2028-04-02
- 出典:
  - Ministry of Health, Labour and Welfare (MHLW)「がん原性物質（作業記録等30年保存）一覧（2026-06-05更新、2028年4月適用分まで）」 https://www.mhlw.go.jp/content/11300000/001708897.xlsx （エンジンの取得日 2026-12-28）
- 検証例（基準日 2026-12-27）: 71-43-2 → `insufficient_information`（一致 0件）、7732-18-5 → `insufficient_information`（一致 0件）

## 安衛法 皮膚等障害化学物質（`jp_ishl_skin`）

- 収録期間: 2026-04-01〜2027-04-02
- 出典:
  - Ministry of Health, Labour and Welfare (MHLW)「皮膚等障害化学物質一覧（2026-04-01更新、2027年4月適用分まで）」 https://www.mhlw.go.jp/content/11300000/001708898.xlsx （エンジンの取得日 2026-12-28）
- 検証例（基準日 2026-12-27）: 71-43-2 → `needs_review`（一致 1件）、7732-18-5 → `insufficient_information`（一致 0件）

## 毒物及び劇物取締法（`jp_pdscl`）

- 収録期間: 2025-11-01〜, 2025-06-01〜
- 出典:
  - e-Gov / Digital Agency「毒物及び劇物指定令」 https://laws.e-gov.go.jp/api/2/law_data/340CO0000000002_20251101_507CO0000000358 （エンジンの取得日 2026-12-27）
  - e-Gov / Digital Agency「毒物及び劇物取締法」 https://laws.e-gov.go.jp/api/2/law_data/325AC0000000303_20250601_504AC0000000068 （エンジンの取得日 2026-12-27）
- 検証例（基準日 2026-12-27）: 71-43-2 → `insufficient_information`（一致 0件）、7732-18-5 → `insufficient_information`（一致 0件）

## 化審法（`jp_cscl`）

- 収録期間: 2026-11-22〜
- 出典:
  - e-Gov / Digital Agency「化学物質の審査及び製造等の規制に関する法律施行令」 https://laws.e-gov.go.jp/api/2/law_data/349CO0000000202_20261122_508CO0000000171 （エンジンの取得日 2026-12-27）
- 検証例（基準日 2026-12-27）: 71-43-2 → `insufficient_information`（一致 0件）、7732-18-5 → `insufficient_information`（一致 0件）

