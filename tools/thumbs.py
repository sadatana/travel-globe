#!/usr/bin/env python3
"""一覧用の小さい写真を作る。

photos/*.jpg から photos/thumb/ に同じ名前の縮小版(長辺720px)を作り、
縦横の大きさを photos/thumb/sizes.json に書く(読み込み前に場所を確保して、表示がずれないようにするため)。
もう作ってある写真はそのまま(同じ名前で写真を差し替えたときは、photos/thumb/ の方を消してから動かす)。元の写真が無くなったものは消す。

オープニング(tunnel.js)で小さく並べる写真は、1枚にまとめた photos/thumb/atlas.jpg と、その並び順 atlas.json にする。
顔が大きく写った写真は自動で外す(要 opencv-python-headless。完璧ではないので、残ったものは ATLAS_SKIP に書く)。
外した写真も、一覧やパネルにはそのまま出る。

使い方: python tools/thumbs.py   (tools/inbox.py からも自動で呼ばれる)
"""
import json, os
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "photos"), os.path.join(ROOT, "photos", "thumb")
EDGE = 720
ATLAS, CELL, COLS, MAX = "atlas.jpg", 176, 13, 208   # MAX: 1枚にまとめる写真の上限(スマホで扱える画像の大きさに収める)
ATLAS_SKIP = {"match-20260822-kobe-2.jpg", "match-20260902-kyoto-2.jpg"}  # 顔の判定に関係なく、オープニングに出さない写真
FACES = "faces.json"


def face_level(path):
    """0=顔なし 1=顔かもしれないものがある 2=顔が大きく写っている。間違えるなら「顔あり」側に倒す"""
    import cv2
    im = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    k = 640 / max(im.shape)
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    h, w = im.shape
    find = lambda name, img: [(float(b[3]) / 640, float(c)) for b, c in zip(*(lambda r: (r[0], r[2]))(
        cv2.CascadeClassifier(f"{cv2.data.haarcascades}haarcascade_{name}.xml")
        .detectMultiScale3(img, 1.08, 3, minSize=(50, 50), outputRejectLevels=True)))]
    a = []
    for deg in (-18, 0, 18):   # 少し傾いた顔も探す
        a += find("frontalface_alt2", cv2.warpAffine(im, cv2.getRotationMatrix2D((w / 2, h / 2), deg, 1), (w, h)) if deg else im)
    d = find("frontalface_default", im)
    if any(z >= .11 and c >= 54.9 for z, c in a) or any(z >= .15 and c >= 4.5 for z, c in d):
        return 2
    return 1 if a or any(c >= 3 for _, c in d) else 0


def check_faces(names):
    """まだ調べていない写真だけ調べて photos/thumb/faces.json に覚えておく(判定が違っていたら、その数字を手で直してよい)"""
    path = os.path.join(OUT, FACES)
    old = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    faces = {n: old[n] for n in names if n in old}
    try:
        for n in names:
            if n not in faces:
                faces[n] = face_level(os.path.join(SRC, n))
    except ImportError:
        print("opencv-python-headless が無いので、新しい写真の顔を調べられません。調べるまでオープニングには出しません")
    faces = dict(sorted(faces.items()))
    if faces != old:
        with open(path, "w", encoding="utf-8") as f:
            f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{v}" for k, v in faces.items()) + "\n}\n")
    return faces


def make_atlas(names):
    """縮小写真を正方形に切り抜いて、1枚の大きな画像に並べる。並びが前と同じなら何もしない"""
    faces = check_faces(names)
    ok = [n for n in names if faces.get(n, 2) < 2 and n not in ATLAS_SKIP]
    # どの場所・試合・お店も入るように、それぞれの1枚目、2枚目…の順に取る
    rank = {}
    for file in ("places.json", "matches.json", "foods.json"):
        with open(os.path.join(ROOT, file), encoding="utf-8") as f:
            for e in json.load(f):
                for i, p in enumerate(x for x in e["photos"] if os.path.basename(x["src"]) in ok):
                    rank[os.path.basename(p["src"])] = i
    use = sorted(sorted((n for n in ok if n in rank), key=lambda n: rank[n])[:MAX])
    meta = os.path.join(OUT, "atlas.json")
    # names: 並び順 / ok: 出してよい写真 / clear: そのうち顔らしいものが無く、大きく出してよい写真
    info = {"cols": COLS, "rows": -(-len(use) // COLS), "cell": CELL, "names": use, "ok": ok, "clear": [n for n in ok if not faces[n]]}
    if os.path.exists(meta) and os.path.exists(os.path.join(OUT, ATLAS)):
        with open(meta, encoding="utf-8") as f:
            if json.load(f) == info:
                return
    sheet = Image.new("RGB", (COLS * CELL, info["rows"] * CELL), "#0a0f1f")
    for i, n in enumerate(use):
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
        if n not in ("sizes.json", ATLAS, "atlas.json", FACES) and n not in sizes:
            os.remove(os.path.join(OUT, n))
    with open(os.path.join(OUT, "sizes.json"), "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}:{json.dumps(v)}" for k, v in sizes.items()) + "\n}\n")
    make_atlas(list(sizes))
    return made


if __name__ == "__main__":
    print(f"小さい写真を {make_thumbs()} 枚作りました")
