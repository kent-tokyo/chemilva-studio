# GHS 絵表示の出典と利用条件

確認日 2026-12-29。

| 対象 | 内容 |
|---|---|
| ファイル | `src/assets/ghs/GHS01.svg`〜`GHS09.svg` |
| 取得元 | 米国労働安全衛生局（OSHA）[Hazard Communication Pictograms](https://www.osha.gov/hazcom/pictograms) の EPS |
| 利用条件 | 9種類すべてに「Photo Credit: OSHA \| Copyright: Public Domain」の表示（画像の代替テキスト） |
| 加工 | Ghostscript で切り抜いて PDF にし、`pdftocairo -svg` で SVG に変換。図形と色は変えていない |

対応: GHS01=image3（爆弾の爆発）、02=image2_0（炎）、03=image1（円上の炎）、04=image6（ガスボンベ）、05=image5（腐食性）、06=image4（どくろ）、07=image9（感嘆符）、08=image7（健康有害性）、09=image8（環境）。いずれも `.eps`。

絵表示の形と色の正は国連 GHS 文書と各国の法令であり、使用前に利用者が照合する。

## 使わなかった出典

- npm `@ghs-hazard-pictograms/assets` 2.1.0（以前の画像）: MIT の表示はあるがライセンス本文と元の図の出典がなく、利用条件を確認できないため差し替えた。
- 厚生労働省 [職場のあんぜんサイト](https://anzeninfo.mhlw.go.jp/user/anzen/kag/ghs_symbol.html): そのままダウンロードしての営利目的の使用を断っている。
- UNECE の掲載ページ: 取得できなかった。
