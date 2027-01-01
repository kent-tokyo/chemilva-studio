# 文字認識（OCR）の部品と利用条件

確認日 2027-01-01。mojifolia のリポジトリ、npm パッケージの内容、モデルの配布元の表記を確認した。

| 部品 | 版 | ライセンス |
|---|---|---|
| [@kent-tokyo/mojifolia](https://github.com/kent-tokyo/mojifolia) | 0.1.0 | MIT OR Apache-2.0 |
| 検出モデル [PP-OCRv6_small_det](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx)（同梱） | 28fe589 | Apache-2.0 |
| 認識モデル [PP-OCRv6_small_rec](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx)（同梱） | b8f84f0 | Apache-2.0 |

ライセンス本文とモデルの出典は、アプリの「第三者ライセンス」に含まれる。部品とモデルはアプリと同じサイトから配信し、外部へは接続しない。圧縮後で約27MBと大きいため事前キャッシュに含めず、一度使うと端末に残る。

## 精度と速度

公開されているSDSの組成ページ20枚（日本語10、英語10）を200dpiの画像にし、Chromium（4コア）で読んだ結果。以前の Tesseract（tesseract.js 7.0.0）と比べた。

| | mojifolia | Tesseract |
|---|---|---|
| CAS番号、日本語 | 68/68 | 7/68 |
| CAS番号、英語 | 53/53 | 47/53 |
| CAS番号と同じ行に含有量がある | 85/120 | 29/120 |
| 20ページの時間 | 188秒（3並列） | 96秒（1並列） |

1ページにかかる時間は、3並列で14〜37秒だった。1並列あたり最大約360MBのメモリーを使うため、並列は3まで、スマートフォンとタブレットでは1とする。韓国語とページの回転補正のモデルは、容量を抑えるため含めていない。
