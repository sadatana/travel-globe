#!/usr/bin/env python3
"""futari/ のアルバムを、合言葉で暗号化して作る。

このリポジトリもサイトも誰でも見られるので、写真・説明・日付はすべて暗号化してから置く。
元の写真と合言葉は、リポジトリに入れないこと。

使い方: pip install cryptography pillow pillow-heif
        python tools/futari.py 写真のフォルダ --date 2025-10-01
  合言葉は画面で聞かれる(環境変数 FUTARI_PASS でも渡せる)。
  並び順はファイル名の順。説明を付けるときは、同じフォルダに captions.json を置く: {"01.jpg": "説明"}
"""
import argparse, base64, getpass, glob, hashlib, io, json, os, re, secrets, sys, unicodedata
from PIL import Image, ImageOps
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "futari")
EXT = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")
EDGE, ITER = 1800, 1_000_000


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--date", required=True, help="結婚した日 YYYY-MM-DD")
    a = ap.parse_args()
    y, m, d = map(int, a.date.split("-"))
    word = os.environ.get("FUTARI_PASS") or getpass.getpass("合言葉: ")
    word = re.sub(r"[\s・]", "", unicodedata.normalize("NFKC", word)).lower()   # futari.js と同じそろえ方
    if len(word) < 8:
        sys.exit("合言葉は8文字以上にしてください(短いと、総当たりで破られます)")
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    names = sorted(n for n in os.listdir(a.folder) if n.lower().endswith(EXT))
    if not names:
        sys.exit("写真がありません: " + a.folder)
    cap = os.path.join(a.folder, "captions.json")
    caps = json.load(open(cap, encoding="utf-8")) if os.path.exists(cap) else {}

    salt = secrets.token_bytes(16)
    box = AESGCM(hashlib.pbkdf2_hmac("sha256", word.encode(), salt, ITER, 32))

    def seal(b):
        iv = secrets.token_bytes(12)
        return iv + box.encrypt(iv, b, None)

    files, photos = {}, []
    for n in names:
        im = ImageOps.exif_transpose(Image.open(os.path.join(a.folder, n))).convert("RGB")
        im.thumbnail((EDGE, EDGE), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=86, progressive=True)   # EXIF(位置情報)は書き出さない
        f = secrets.token_hex(8) + ".bin"
        files[f] = seal(buf.getvalue())
        photos.append({"src": f, "caption": caps.get(n, ""), "w": im.width, "h": im.height})
    album = seal(json.dumps({"date": f"{y:04}-{m:02}-{d:02}", "photos": photos}, ensure_ascii=False).encode())

    # 全部そろってから入れ替える
    for old in glob.glob(os.path.join(OUT, "*.bin")):
        os.remove(old)
    for f, b in files.items():
        with open(os.path.join(OUT, f), "wb") as h:
            h.write(b)
    b64 = lambda b: base64.b64encode(b).decode()
    with open(os.path.join(OUT, "album.json"), "w") as h:
        json.dump({"locked": True, "iter": ITER, "salt": b64(salt), "data": b64(album)}, h)
    print(f"{len(photos)}枚を暗号化しました")


if __name__ == "__main__":
    main()
