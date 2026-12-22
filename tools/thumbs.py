#!/usr/bin/env python3
"""一覧用の小さい写真を作る。

photos/*.jpg から photos/thumb/ に同じ名前の縮小版(長辺720px)を作り、
縦横の大きさを photos/thumb/sizes.json に書く(読み込み前に場所を確保して、表示がずれないようにするため)。
もう作ってある写真はそのまま(同じ名前で写真を差し替えたときは、photos/thumb/ の方を消してから動かす)。元の写真が無くなったものは消す。

オープニング(tunnel.js)で小さく並べる写真は、1枚にまとめた photos/thumb/atlas.jpg と、その並び順 atlas.json にする。
オープニングに出したくない写真は ATLAS_SKIP に書く(一覧やパネルにはそのまま出る)。

使い方: python tools/thumbs.py   (tools/inbox.py からも自動で呼ばれる)
"""
import json, os
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "photos"), os.path.join(ROOT, "photos", "thumb")
EDGE = 720
ATLAS, CELL, COLS = "atlas.jpg", 176, 13
ATLAS_SKIP = {"match-20260822-kobe-2.jpg", "match-20260902-kyoto-2.jpg"}  # 顔が大きく写っている写真


def make_atlas(names):
    """縮小写真を正方形に切り抜いて、1枚の大きな画像に並べる。並びが前と同じなら何もしない"""
    names = [n for n in names if n not in ATLAS_SKIP]
    meta = os.path.join(OUT, "atlas.json")
    info = {"cols": COLS, "rows": -(-len(names) // COLS), "cell": CELL, "names": names}
    if os.path.exists(meta) and os.path.exists(os.path.join(OUT, ATLAS)):
        with open(meta, encoding="utf-8") as f:
            if json.load(f) == info:
                return
    sheet = Image.new("RGB", (COLS * CELL, info["rows"] * CELL), "#0a0f1f")
    for i, n in enumerate(names):
        with Image.open(os.path.join(OUT, n)) as im:
            sheet.paste(ImageOps.fit(im.convert("RGB"), (CELL, CELL), Image.LANCZOS), (i % COLS * CELL, i // COLS * CELL))
    sheet.save(os.path.join(OUT, ATLAS), "JPEG", quality=76, optimize=True, progressive=True)
    with open(meta, "w", encoding="utf-8") as f:
        json.dump(info, f, ensure_ascii=False, separators=(",", ":"))


def make_thumbs():
    os.makedirs(OUT, exist_ok=True)
    names = sorted(n for n in os.listdir(SRC) if n.lower().endswith((".jpg", ".jpeg", ".png")))
    sizes, made = {}, 0
    for n in names:
        src, dst = os.path.join(SRC, n), os.path.join(OUT, n)
        if not os.path.exists(dst):
            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((EDGE, EDGE), Image.LANCZOS)
                im.save(dst, "JPEG", quality=74, optimize=True, progressive=True)
            made += 1
        with Image.open(dst) as im:
            sizes[n] = list(im.size)
    for n in os.listdir(OUT):
        if n not in ("sizes.json", ATLAS, "atlas.json") and n not in sizes:
            os.remove(os.path.join(OUT, n))
    with open(os.path.join(OUT, "sizes.json"), "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v)}" for k, v in sizes.items()) + "\n}\n")
    make_atlas(list(sizes))
    return made


if __name__ == "__main__":
    print(f"小さい写真を {make_thumbs()} 枚作りました")
