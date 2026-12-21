#!/usr/bin/env python3
"""一覧用の小さい写真を作る。

photos/*.jpg から photos/thumb/ に同じ名前の縮小版(長辺720px)を作り、
縦横の大きさを photos/thumb/sizes.json に書く(読み込み前に場所を確保して、表示がずれないようにするため)。
もう作ってある写真はそのまま(同じ名前で写真を差し替えたときは、photos/thumb/ の方を消してから動かす)。元の写真が無くなったものは消す。

使い方: python tools/thumbs.py   (tools/inbox.py からも自動で呼ばれる)
"""
import json, os
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "photos"), os.path.join(ROOT, "photos", "thumb")
EDGE = 720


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
        if n != "sizes.json" and n not in sizes:
            os.remove(os.path.join(OUT, n))
    with open(os.path.join(OUT, "sizes.json"), "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v)}" for k, v in sizes.items()) + "\n}\n")
    return made


if __name__ == "__main__":
    print(f"小さい写真を {make_thumbs()} 枚作りました")
