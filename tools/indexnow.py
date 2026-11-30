#!/usr/bin/env python3
"""IndexNow bildirimi: sitemap.xml'de yeni eklenen veya lastmod'u değişen URL'leri
Bing/Yandex/Seznam vb. arama motorlarına bildirir (api.indexnow.org).
Kullanım: indexnow.py <eski_sitemap|-> <yeni_sitemap> [--all]
"""
import json, re, sys, time, urllib.request

HOST = "www.koseisguvenligi.com"
KEY = "4f0bd553732f02833f10a407cbc09497"
KEY_URL = f"https://{HOST}/{KEY}.txt"

def parse(path):
    if path == "-":
        return {}
    try:
        xml = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        return {}
    out = {}
    for block in re.findall(r"<url>(.*?)</url>", xml, re.S):
        loc = re.search(r"<loc>(.*?)</loc>", block)
        lm = re.search(r"<lastmod>(.*?)</lastmod>", block)
        if loc:
            out[loc.group(1).strip()] = lm.group(1).strip() if lm else ""
    return out

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "koseisguvenligi-indexnow"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status, r.read().decode("utf-8", "replace")

def main():
    old, new = parse(sys.argv[1]), parse(sys.argv[2])
    if "--all" in sys.argv:
        urls = list(new)
    else:
        urls = [u for u, lm in new.items() if old.get(u) != lm]
    urls = [u for u in urls if u.startswith(f"https://{HOST}/")]
    if not urls:
        print("IndexNow: değişen URL yok.")
        return
    # Vercel yayını bitsin: anahtar dosyası ve ilk URL erişilebilir olana kadar bekle
    for i in range(30):
        try:
            s, body = get(KEY_URL)
            if s == 200 and body.strip() == KEY:
                s2, _ = get(urls[0])
                if s2 == 200:
                    break
        except Exception as e:
            print("bekleniyor:", e)
        time.sleep(10)
    else:
        sys.exit("IndexNow: site/anahtar dosyası erişilemedi, gönderim yapılmadı.")
    time.sleep(20)
    for i in range(0, len(urls), 10000):
        chunk = urls[i:i + 10000]
        data = json.dumps({"host": HOST, "key": KEY, "keyLocation": KEY_URL, "urlList": chunk}).encode()
        req = urllib.request.Request("https://api.indexnow.org/indexnow", data=data,
                                     headers={"Content-Type": "application/json; charset=utf-8"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                print(f"IndexNow: {len(chunk)} URL gönderildi, yanıt {r.status}")
        except urllib.error.HTTPError as e:
            sys.exit(f"IndexNow hata {e.code}: {e.read()[:300]}")
    for u in urls[:50]:
        print(" -", u)

if __name__ == "__main__":
    main()
