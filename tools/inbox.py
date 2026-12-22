#!/usr/bin/env python3
"""Googleドライブの受け取りフォルダから写真を取り込み、地球儀のピンを作る。

受け取りフォルダ(INBOX_FOLDER_ID)の中に「旅」「食べ物」「サッカー」のフォルダを置き、
その中に写真を入れる。写真の位置(EXIF の GPS)と日時からピンをまとめて作る。
位置が入っていない写真は、その中にさらにフォルダを作って地名や店名を付けると
その名前で場所を探す(例: 旅/京都、食べ物/一蘭 渋谷店)。

  python tools/inbox.py              # ドライブから取り込む(GOOGLE_SA_JSON と INBOX_FOLDER_ID が必要)
  python tools/inbox.py --local DIR  # 手元のフォルダで試す(DIR/旅/... の形)

取り込んだ写真は inbox-processed.json に記録し、二度は取り込まない。
ドライブのファイルは読むだけで、動かしたり消したりしない。
結果の説明は inbox-summary.md に書く(プルリクエストの本文に使う)。
"""
import argparse, io, json, math, os, re, sys, time, unicodedata
from datetime import datetime, timedelta, timezone

import requests
from PIL import Image, ImageOps

from thumbs import make_thumbs

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:  # HEIC が読めないだけで、JPEG は扱える
    pillow_heif = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JST = timezone(timedelta(hours=9))
KINDS = {"旅": "place", "食べ物": "food", "サッカー": "match"}
FILES = {"place": "places.json", "food": "foods.json", "match": "matches.json"}
PROCESSED = os.path.join(ROOT, "inbox-processed.json")
SUMMARY = os.path.join(ROOT, "inbox-summary.md")
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp")
UA = "travel-globe-inbox/1.0"
MAX_EDGE = 1600


# ---------- 入力(ドライブ / 手元のフォルダ) ----------

HINT_DATE = re.compile(r"(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?)?")


def split_hint(hint):
    """フォルダ名の日付と名前を分ける。「2026-05-01 さぶろうべい 尾山町店」「京都 2025-12」のどちらも。"""
    if not hint:
        return None, None
    for pat in (r"^\s*(?P<d>%s)\s+(?P<n>.+)$", r"^(?P<n>.+?)\s+(?P<d>%s)\s*$"):
        m = re.match(pat % HINT_DATE.pattern, hint)
        if m:
            y, mo, d = HINT_DATE.match(m.group("d")).groups()
            try:
                return m.group("n").strip(), datetime(int(y), int(mo), int(d or 1), 12)
            except ValueError:
                break
    return hint, None


class Photo:
    def __init__(self, key, name, kind, hint, created, loader, drive_meta=None):
        hint, self.hint_date = split_hint(hint)
        self.key, self.name, self.kind, self.hint = key, name, kind, hint
        self.created, self.loader, self.drive_meta = created, loader, drive_meta or {}
        self.lat = self.lng = self.time = None
        self.image = None


def drive_service():
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    info = json.loads(os.environ["GOOGLE_SA_JSON"])
    creds = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/drive.readonly"])
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def drive_children(svc, folder_id):
    out, token = [], None
    while True:
        r = svc.files().list(
            q=f"'{folder_id}' in parents and trashed = false",
            fields="nextPageToken, files(id, name, mimeType, createdTime, imageMediaMetadata(time, location))",
            pageSize=1000, pageToken=token,
            supportsAllDrives=True, includeItemsFromAllDrives=True).execute()
        out += r.get("files", [])
        token = r.get("nextPageToken")
        if not token:
            return out


def drive_photos(svc, inbox_id):
    from googleapiclient.http import MediaIoBaseDownload

    def loader(fid):
        def load():
            buf = io.BytesIO()
            dl = MediaIoBaseDownload(buf, svc.files().get_media(fileId=fid))
            done = False
            while not done:
                _, done = dl.next_chunk()
            return buf.getvalue()
        return load

    photos = []
    for top in drive_children(svc, inbox_id):
        kind = KINDS.get(top["name"].strip())
        if top["mimeType"] != "application/vnd.google-apps.folder" or not kind:
            continue
        stack = [(top["id"], None)]
        while stack:
            fid, hint = stack.pop()
            for f in drive_children(svc, fid):
                if f["mimeType"] == "application/vnd.google-apps.folder":
                    stack.append((f["id"], f["name"].strip()))
                elif f["name"].lower().endswith(IMAGE_EXT) or f["mimeType"].startswith("image/"):
                    photos.append(Photo(f["id"], f["name"], kind, hint, f.get("createdTime"),
                                        loader(f["id"]), f.get("imageMediaMetadata")))
    return photos


def local_photos(base):
    photos = []
    for top in sorted(os.listdir(base)):
        kind = KINDS.get(unicodedata.normalize("NFC", top))
        if not kind:
            continue
        for dirpath, _, files in os.walk(os.path.join(base, top)):
            rel = os.path.relpath(dirpath, os.path.join(base, top))
            hint = None if rel == "." else unicodedata.normalize("NFC", os.path.basename(dirpath))
            for fn in sorted(files):
                if fn.lower().endswith(IMAGE_EXT):
                    p = os.path.join(dirpath, fn)
                    mtime = datetime.fromtimestamp(os.path.getmtime(p), timezone.utc).isoformat()
                    photos.append(Photo("local:" + os.path.relpath(p, base), fn, kind, hint, mtime,
                                        (lambda p=p: open(p, "rb").read())))
    return photos


# ---------- 写真の位置と日時 ----------

def _ratio(v):
    try:
        return float(v)
    except TypeError:
        return v[0] / v[1]


def read_exif(img):
    exif = img.getexif()
    lat = lng = when = None
    gps = exif.get_ifd(0x8825)
    if gps and 2 in gps and 4 in gps:
        def deg(x):
            d, m, s = (_ratio(a) for a in x)
            return d + m / 60 + s / 3600
        lat, lng = deg(gps[2]), deg(gps[4])
        if gps.get(1) == "S":
            lat = -lat
        if gps.get(3) == "W":
            lng = -lng
        if abs(lat) < 1e-6 and abs(lng) < 1e-6:
            lat = lng = None
    sub = exif.get_ifd(0x8769)
    raw = sub.get(36867) or exif.get(306)  # DateTimeOriginal / DateTime
    if raw:
        try:
            when = datetime.strptime(str(raw).strip()[:19], "%Y:%m:%d %H:%M:%S")
        except ValueError:
            pass
    return lat, lng, when


def locate(photo):
    data = photo.loader()
    img = Image.open(io.BytesIO(data))
    lat, lng, when = read_exif(img)
    meta = photo.drive_meta
    if lat is None and meta.get("location"):
        lat, lng = meta["location"].get("latitude"), meta["location"].get("longitude")
    if when is None and meta.get("time"):
        try:
            when = datetime.strptime(meta["time"][:19], "%Y:%m:%d %H:%M:%S")
        except ValueError:
            pass
    if when is None and photo.hint_date:  # フォルダ名に日付があればそれ
        when = photo.hint_date
    if when is None and photo.created:  # 撮影日時が無ければドライブに入れた日(日本時間)
        when = datetime.fromisoformat(photo.created.replace("Z", "+00:00")).astimezone(JST).replace(tzinfo=None)
    photo.lat, photo.lng, photo.time = lat, lng, when
    # サイト用: 向きを直し、長辺1600px以下のJPEGに。EXIF(位置情報)は付けない
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((MAX_EDGE, MAX_EDGE), Image.LANCZOS)
    photo.image = img


# ---------- 地名を調べる(OpenStreetMap Nominatim) ----------

_last = [0.0]


def nominatim(path, **params):
    wait = 1.1 - (time.time() - _last[0])  # 利用規約: 1秒に1回まで
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    params["format"] = "jsonv2"
    r = requests.get("https://nominatim.openstreetmap.org/" + path, params=params,
                     headers={"User-Agent": UA}, timeout=30)
    r.raise_for_status()
    return r.json()


def reverse(lat, lng, zoom, lang):
    try:
        return nominatim("reverse", lat=lat, lon=lng, zoom=zoom, **{"accept-language": lang}) or {}
    except Exception as e:
        print("reverse geocode failed:", e, file=sys.stderr)
        return {}


def search(q):
    try:
        res = nominatim("search", q=q, limit=1, **{"accept-language": "ja"})
        if res:
            return float(res[0]["lat"]), float(res[0]["lon"])
    except Exception as e:
        print("search failed:", e, file=sys.stderr)
    return None


def city(addr):
    for k in ("city", "town", "village", "municipality", "county", "state", "province"):
        if addr.get(k):
            return addr[k]
    return ""


def country(lat, lng):
    ja, en = reverse(lat, lng, 3, "ja"), reverse(lat, lng, 3, "en")
    return (ja.get("address", {}).get("country", ""), en.get("address", {}).get("country", ""))


SPOT = {"tourism", "leisure", "historic", "amenity", "natural"}
FOOD = {"restaurant", "cafe", "fast_food", "food_court", "pub", "bar", "ice_cream", "biergarten"}


def short_city(name):
    # 「京都市」→「京都」。サイトのほかの旅の名前に合わせる
    return name[:-1] if name.endswith("市") and len(name) > 2 else name


def place_names(lat, lng, hint, spread_km=0.0):
    """旅の名前。1か所に収まる写真なら名所の名前、広く回った旅なら市町村名。"""
    ja, en = reverse(lat, lng, 17, "ja"), reverse(lat, lng, 17, "en")
    if hint:
        return hint, "", ja, en
    if (spread_km < 1.5 and ja.get("category") in SPOT and ja.get("name")
            and ja.get("type") not in FOOD):
        return ja["name"], en.get("name", ""), ja, en
    return short_city(city(ja.get("address", {}))), city(en.get("address", {})), ja, en


def food_names(lat, lng, hint):
    ja, en = reverse(lat, lng, 18, "ja"), reverse(lat, lng, 18, "en")
    if hint:
        return hint, "", ja, en
    if ja.get("type") in FOOD and ja.get("name"):
        return ja["name"], en.get("name") if en.get("name") != ja["name"] else "", ja, en
    return "", "", ja, en


# ---------- まとめ方 ----------

def km(a, b):
    R = 6371.0
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def group(photos, kind):
    """同じ旅・同じ来店・同じ試合の写真を1つにまとめる。"""
    groups = []
    for p in sorted(photos, key=lambda p: (p.hint or "", p.time)):
        for g in groups:
            q = g[-1]
            if p.hint or q.hint:
                same = p.hint == q.hint and abs((p.time - q.time).days) <= (3 if kind == "place" else 0)
            elif kind == "place":
                same = (p.time - q.time) <= timedelta(days=2) and km((p.lat, p.lng), (g[0].lat, g[0].lng)) < 60
            elif kind == "food":
                same = p.time.date() == q.time.date() and km((p.lat, p.lng), (q.lat, q.lng)) < 0.3
            else:
                same = p.time.date() == q.time.date() and km((p.lat, p.lng), (q.lat, q.lng)) < 2
            if same:
                g.append(p)
                break
        else:
            groups.append([p])
    return groups


def slug(text, fallback):
    s = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return (s[:30].strip("-") or fallback)


def unique_id(base, taken):
    i, cand = 2, base
    while cand in taken:
        cand, i = f"{base}-{i}", i + 1
    taken.add(cand)
    return cand


# ---------- 本体 ----------

def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")


def save_photos(group_, prefix, entry):
    start = len(entry["photos"])
    for i, p in enumerate(group_, start + 1):
        src = f"photos/{prefix}-{i}.jpg"
        while os.path.exists(os.path.join(ROOT, src)):
            i += 100
            src = f"photos/{prefix}-{i}.jpg"
        p.image.save(os.path.join(ROOT, src), "JPEG", quality=85, optimize=True, progressive=True)
        entry["photos"].append({"src": src, "caption": "", "caption_en": ""})
        p.src = src


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", help="ドライブの代わりに読む手元のフォルダ")
    args = ap.parse_args()

    if args.local:
        photos = local_photos(args.local)
    else:
        photos = drive_photos(drive_service(), os.environ["INBOX_FOLDER_ID"])

    processed = load_json(PROCESSED, {})
    new = [p for p in photos if p.key not in processed]
    data = {k: load_json(os.path.join(ROOT, f), []) for k, f in FILES.items()}
    before = {k: {x["id"] for x in v} for k, v in data.items()}
    added, skipped, todo = [], [], []

    ready = []
    for p in new:
        try:
            locate(p)
        except Exception as e:
            skipped.append(f"- {p.name}: 写真を開けませんでした({e.__class__.__name__})")
            continue
        if p.lat is None and p.hint:
            hit = search(p.hint)
            if hit:
                p.lat, p.lng = hit
        if p.lat is None:
            skipped.append(f"- {p.name}: 位置情報がありません。地名や店名を名前にしたフォルダに入れてください")
            continue
        ready.append(p)

    stadiums = {(m["stadium"], m.get("stadium_en", "")): (m["lat"], m["lng"]) for m in data["match"]}

    for kind in ("place", "food", "match"):
        items = data[kind]
        taken = {x["id"] for x in items}
        for g in group([p for p in ready if p.kind == kind], kind):
            first = g[0]
            lat, lng, d = round(first.lat, 4), round(first.lng, 4), first.time.date()
            hint = first.hint
            c_ja, c_en = country(lat, lng)
            if kind == "place":
                spread = max(km((p.lat, p.lng), (first.lat, first.lng)) for p in g)
                name, name_en, ja, en = place_names(lat, lng, hint, spread)
                name = name or "名前未設定"
                ym = d.strftime("%Y-%m")
                same = next((x for x in items if x["name"] == name and x["date"] == ym), None)
                if same:
                    entry = same
                else:
                    entry = {"id": unique_id(f"{slug(name_en or c_en, 'place')}-{ym}", taken),
                             "name": name, "name_en": name_en if name_en != name else "",
                             "country": c_ja, "country_en": c_en, "lat": lat, "lng": lng,
                             "date": ym, "text": "", "text_en": "", "photos": []}
                    items.insert(0, entry)
                save_photos(g, entry["id"], entry)
                added.append(f"- 旅「{name}」({ym}) 写真{len(g)}枚")
                if not name_en or name == "名前未設定":
                    todo.append(f"- 旅「{name}」: 場所の名前(英語も)を確認")
            elif kind == "food":
                name, name_en, ja, en = food_names(lat, lng, hint)
                area_ja, area_en = city(ja.get("address", {})), city(en.get("address", {}))
                entry = {"id": unique_id(f"{d:%Y%m%d}-{slug(name_en or area_en, 'food')}", taken),
                         "name": name or "店名未設定", "name_en": name_en, "dish": "", "dish_en": "",
                         "genre": "", "genre_en": "", "area": area_ja, "area_en": area_en,
                         "country": c_ja, "country_en": c_en, "date": d.isoformat(),
                         "lat": lat, "lng": lng, "text": "", "photos": []}
                items.insert(0, entry)
                save_photos(g, "food-" + entry["id"], entry)
                added.append(f"- 食べ物「{entry['name']}」({d}) 写真{len(g)}枚")
                todo.append(f"- 食べ物「{entry['name']}」({d}): " +
                            ("店名・" if not name else "") + "食べたもの・ジャンルを入力")
            else:
                near = min(stadiums.items(), key=lambda s: km(s[1], (lat, lng)), default=None)
                if near and km(near[1], (lat, lng)) < 1.5:
                    (st, st_en), (lat, lng) = near
                else:
                    ja, en = reverse(lat, lng, 17, "ja"), reverse(lat, lng, 17, "en")
                    st = hint or ja.get("name") or "スタジアム未設定"
                    st_en = en.get("name", "") if not hint else ""
                entry = {"id": unique_id(f"{d:%Y%m%d}-{slug(st_en, 'match')}", taken),
                         "date": d.isoformat(), "competition": "", "competition_en": "",
                         "home": "未入力", "home_en": "", "away": "未入力", "away_en": "",
                         "score": "", "stadium": st, "stadium_en": st_en,
                         "country": c_ja, "country_en": c_en, "lat": lat, "lng": lng,
                         "text": "", "photos": []}
                items.insert(0, entry)
                save_photos(g, "match-" + entry["id"], entry)
                added.append(f"- サッカー {d} {st} 写真{len(g)}枚")
                todo.append(f"- サッカー {d}({st}): 大会・対戦カード・スコアを入力")
            for p in g:
                processed[p.key] = p.src

    if added:
        for k, f in FILES.items():
            new = [x for x in data[k] if x["id"] not in before[k]]
            if not new:
                continue  # 変わっていないファイルは並び順も含めてそのまま
            items = [x for x in data[k] if x["id"] in before[k]]
            for x in sorted(new, key=lambda x: x["date"]):
                # 新しい順の並びを崩さず、日付の合う位置に差し込む
                i = next((i for i, y in enumerate(items) if y["date"] <= x["date"]), len(items))
                items.insert(i, x)
            save_json(os.path.join(ROOT, f), items)
        save_json(PROCESSED, processed)
        make_thumbs()  # 一覧用の小さい写真

    lines = []
    if added:
        lines += ["受け取りフォルダの写真から、次のピンを作りました。", ""] + added
    if todo:
        lines += ["", "写真からは分からなかったので、あとで書き足すところ:", ""] + todo
    if skipped:
        lines += ["", "追加できなかった写真(ドライブに残っています。直すと次の回に取り込みます):", ""] + skipped
    lines += ["", "写真は長辺1600px以下に縮め、位置情報(EXIF)は消してあります。"]
    with open(SUMMARY, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(f"::notice::added={len(added)} skipped={len(skipped)}")


if __name__ == "__main__":
    main()
