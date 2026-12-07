# 旅の地球儀 — 場所と写真の追加方法

場所はすべて `places.json` に書きます。1か所 = 1ブロックです。

```json
{
  "id": "kyoto",            // 半角英数字。URL(#kyoto)にも使う
  "name": "京都",
  "country": "日本",        // か国数の数え方に使う
  "lat": 35.0116, "lng": 135.7681,   // 緯度・経度(Googleマップで右クリックするとコピーできる)
  "date": "2024-04",        // 年-月。新しい順に並ぶ
  "text": "思い出の文章",
  "photos": [ { "src": "photos/kyoto-1.jpg", "caption": "説明" } ],
  "sample": true            // 仮データの印。本物にしたら消す
}
```

写真は `photos/` に JPG / PNG / WebP で置きます(長辺 1600px 程度が目安)。
