# 旅の地球儀 — 場所と写真の追加方法

場所はすべて `places.json` に書きます。1か所 = 1ブロックです。

```json
{
  "id": "kyoto",            // 半角英数字。URL(#kyoto)にも使う
  "name": "京都",
  "name_en": "Kyoto",       // 英語版の名前(省略すると日本語のまま表示)
  "country": "日本",        // か国数の数え方に使う(日本語で統一)
  "country_en": "Japan",
  "lat": 35.0116, "lng": 135.7681,   // 緯度・経度(Googleマップで右クリックするとコピーできる)
  "date": "2024-04",        // 年-月。新しい順に並ぶ
  "text": "思い出の文章",
  "text_en": "English version of the text",
  "photos": [ { "src": "photos/kyoto-1.jpg", "caption": "説明", "caption_en": "Caption" } ],
  "sample": true            // 仮データの印(省略可)
}
```

## 日本語・英語の切り替え
- 右上の「日本語 / EN」で切り替え。選んだ言語はブラウザに記憶され、初回は端末の言語で決まる。`?lang=en` を付けたURLで英語版を直接開ける。
- 場所の英語は `_en` を付けた項目(`name_en`・`country_en`・`text_en`・写真の `caption_en`)に書く。無い項目は日本語がそのまま出る。
- 画面の決まり文句は `index.html` の `const T={ ja:{…}, en:{…} }` に両方の言語で書き、HTML 側は `data-i18n="キー"`(文字)/ `data-i18n-aria="キー"`(読み上げ用ラベル)で指定する。

写真は `photos/` に JPG / PNG / WebP で置きます(長辺 1600px 程度が目安)。

## 公開のしくみ
- 元の写真は Googleドライブ「旅の地球儀 写真」フォルダに場所ごとに置く。
- サイト用には長辺1600px以下のJPGに縮小し、位置情報(EXIF)を消してから `photos/` に入れる。
- `main` ブランチに入ると Cloudflare Workers が自動で公開する(ビルド不要、出力ディレクトリは `/`)。
