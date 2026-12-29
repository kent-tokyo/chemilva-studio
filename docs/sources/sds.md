# SDS の出典と確認範囲

確認日 2026-12-29。

| 対象 | 出典 | 確認できた範囲 |
|---|---|---|
| 16項目の順序と英語の見出し | [Commission Regulation (EU) 2020/878](http://publications.europa.eu/resource/celex/32020R0878) Annex II | 順序と項目の対応。Studio の見出しは GHS の短い表記で、EU の文言とは一部異なる（例: 第1項） |
| 日本語の見出し | JIS Z 7253 の項目名として一般に使われる表記 | **原本未確認** |
| 簡体字中国語の見出し | GB/T 16483 の項目名として一般に使われる表記 | **原本未確認** |
| 厚労省 SDS データ交換フォーマット | [厚生労働省の公開ページ](https://www.mhlw.go.jp/stf/newpage_56484.html) | 読み書きは Chemilva が実装。Studio は変換結果と保持できない項目を表示する |

## 対象外

法令上の記載義務の網羅、分類の妥当性、JIS・GHS への適合は確認しない。`sds_validate_detailed_json` は文書内の整合性だけを調べる。指摘の文章はエンジンが返す英語のまま表示する。
