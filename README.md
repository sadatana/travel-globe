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

## サッカー観戦記録
右上の「旅 / サッカー観戦」で切り替える。試合は `matches.json` に1試合 = 1ブロックで書く。同じスタジアムの試合は1本のピンにまとまる(`stadium` の名前が同じもの)。

```json
{
  "id": "frontale-20250810",       // 半角英数字。URL(#match-frontale-20250810)にも使う
  "date": "2025-08-10",            // 年-月-日。新しい順に並ぶ
  "competition": "J1リーグ",
  "home": "川崎フロンターレ", "away": "横浜F・マリノス",
  "score": "2 - 1",                // 省略可
  "pk": "5-4",                     // PK戦があったときだけ(省略可)
  "stadium": "Uvanceとどろきスタジアム",
  "country": "日本",
  "lat": 35.5856, "lng": 139.6527, // スタジアムの緯度・経度
  "text": "観戦の思い出",
  "photos": [ { "src": "photos/frontale-20250810-1.jpg", "caption": "説明" } ]
}
```
英語は旅と同じく `_en` を付けて書く(`home_en`・`away_en`・`stadium_en`・`competition_en`・`country_en`・`text_en`・`caption_en`)。サッカー表示だけの文言は辞書 `T` の `s_` 付きのキー(例 `s_h1`)に書くと、サッカー表示のときに優先される。

サッカー表示の右下「地球 / 日本 / 関東 / スタジアム」で段階的に拡大できる(拡大中はホイール・ピンチでも寄れる)。近づくと地球の画像が国土地理院の航空写真タイル(seamlessphoto、出典表示あり)に切り替わる。

写真は `photos/` に JPG / PNG / WebP で置きます(長辺 1600px 程度が目安)。

## 公開のしくみ
- 元の写真は Googleドライブ「旅の地球儀 写真」フォルダに場所ごとに置く。
- サイト用には長辺1600px以下のJPGに縮小し、位置情報(EXIF)を消してから `photos/` に入れる。
- `main` ブランチに入ると Cloudflare Workers が自動で公開する(ビルド不要、出力ディレクトリは `/`)。

## 食べ物(行った飲食店)
右上の「旅 / サッカー観戦 / 食べ物」で切り替える。黄色のピンがお店。記録は `foods.json` に1回の来店 = 1ブロックで書く。同じお店(`name` が同じ)に何度か行った記録は1本のピンにまとまり、詳細に「このお店のほかの記録」として並ぶ。

```json
{
  "id": "20261205-ichiran-shibuya",  // 半角英数字。URL(#food-20261205-ichiran-shibuya)にも使う
  "name": "一蘭 渋谷店",             // 店名
  "dish": "天然とんこつラーメン",    // 食べたもの
  "genre": "ラーメン",               // 料理のジャンル(省略可)
  "area": "東京・渋谷",              // 地域(省略すると国名を表示)
  "country": "日本",
  "date": "2026-12-05",              // 年-月-日(年-月でも可)。新しい順に並ぶ
  "lat": 35.6612, "lng": 139.7006,   // お店の緯度・経度
  "text": "ひと言",
  "photos": [ { "src": "photos/food-20261205-ichiran-shibuya-1.jpg", "caption": "説明" } ]
}
```
英語は `name_en`・`dish_en`・`genre_en`・`area_en`・`country_en`・`text_en`・`caption_en`。食べ物表示だけの文言は辞書 `T` の `f_` 付きのキーに書く。元の写真は Googleドライブ「旅の地球儀 写真/飲食店」にお店ごとのサブフォルダで置く。

## 受け取りフォルダから自動で追加する
Googleドライブ「旅の地球儀 写真/追加する写真」の中の「旅」「食べ物」「サッカー」に写真を入れると、1時間ごとに GitHub Actions(`.github/workflows/inbox.yml` → `tools/inbox.py`)が取り込み、ピンを足すプルリクエストを作る。マージすると公開される。

- 場所と日付は写真の位置情報(EXIF)から読む。iPhone では 写真アプリ → 共有 → 上の「オプション」で「位置情報」をオン → ドライブ、で入れる。
- 位置情報が無い写真は、その中に地名や店名を名前にしたフォルダを作って入れると、その名前で場所を探す(例: `食べ物/一蘭 渋谷店`)。日付は撮影日時が無ければドライブに入れた日。
- 旅は2日以内・60km以内の写真を1か所にまとめる。1km以内に収まれば名所の名前、広ければ市町村名。食べ物は同じ日・300m以内を1回の来店、サッカーは同じ日を1試合として、近くの登録済みスタジアムに合わせる。
- 店名・食べたもの・対戦カード・スコア・写真の説明は写真から分からないので、プルリクエストの本文に「あとで書き足すところ」として出る。
- 地名は OpenStreetMap の Nominatim で調べる(写真の緯度・経度を送る)。サイトの写真は長辺1600px以下に縮め、EXIF を消して保存する。
- 取り込んだ写真は `inbox-processed.json` に記録し、二度取り込まない。ドライブのファイルは読むだけ。

最初の設定:
1. Google Cloud でプロジェクトを作り、Google Drive API を有効にする。
2. サービスアカウントを作り、JSON の鍵を作る。
3. ドライブの「追加する写真」フォルダを、サービスアカウントのメールアドレスに「閲覧者」で共有する。
4. GitHub のリポジトリの Settings → Secrets and variables → Actions で、Secret `GOOGLE_SA_JSON`(鍵の JSON をそのまま貼る)と Variable `INBOX_FOLDER_ID`(「追加する写真」フォルダの ID)を登録する。
5. Settings → Actions → General → Workflow permissions で「Allow GitHub Actions to create and approve pull requests」をオンにする。
