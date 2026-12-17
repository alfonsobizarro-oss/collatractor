#!/usr/bin/env python3
"""Descarga la galería pública de lacolladeltractor.com/galeria (material de
la propia colla) a public/galeria/, deduplicando por id de medio y por hash
de contenido, redimensionando a máx. 1200 px, JPEG calidad 80.
Genera lib/gallery-data.json agrupado por la fecha del nombre de archivo
(WhatsApp Image AAAA-MM-DD ...), sin inventar fechas de fiesta.
Uso: python3 scripts/download-gallery.py
"""
import hashlib, io, json, re, sys, urllib.request
from pathlib import Path
from PIL import Image

PAGE = 'https://lacolladeltractor.com/galeria'
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'galeria'
OUT.mkdir(parents=True, exist_ok=True)

html = urllib.request.urlopen(urllib.request.Request(PAGE, headers={'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)'}), timeout=30).read().decode('utf-8', 'ignore')
# URLs de medios: .../media/25440_<hash>.jpeg/v1/w_300,h_220/<nombre>
found = re.findall(r'https://files\.supersite\.aruba\.it/media/(25440_[0-9a-f]+)\.(?:jpeg|jpg|png)/v1/[^"\')\s]+', html)
names = {}
for m in re.finditer(r'(25440_[0-9a-f]+)\.(?:jpeg|jpg|png)/v1/[^/"]+/([^"\')\s]+)', html):
    names.setdefault(m.group(1), urllib.request.unquote(m.group(2)))
media_ids = sorted(set(found))
print(f'medios únicos en la página: {len(media_ids)}')

# Vídeos externos enlazados en la página (YouTube/Vimeo), si los hay.
videos = sorted(set(re.findall(r'https?://(?:www\.)?(?:youtube\.com/watch\?v=[\w-]+|youtu\.be/[\w-]+|vimeo\.com/\d+)', html)))
print(f'vídeos externos: {videos}')

items, seen_hashes = [], set()
for media_id in media_ids:
    name = names.get(media_id, media_id)
    if 'logo' in name.lower() or 'tractor' in name.lower():
        continue  # logo/tractor ya están en public/
    date_match = re.search(r'(\d{4}-\d{2}-\d{2})', name)
    date = date_match.group(1) if date_match else 'sin-fecha'
    url = f'https://files.supersite.aruba.it/media/{media_id}.jpeg/v1/w_1200,h_0/foto.jpeg'
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)'}), timeout=30).read()
        img = Image.open(io.BytesIO(raw)).convert('RGB')
    except Exception as e:
        print(f'  omitida {media_id}: {e}'); continue
    digest = hashlib.sha256(raw).hexdigest()[:16]
    if digest in seen_hashes:
        print(f'  duplicada por contenido: {name}'); continue
    seen_hashes.add(digest)
    img.thumbnail((1200, 1200))
    filename = f'{date}-{digest}.jpg'
    img.save(OUT / filename, 'JPEG', quality=80, optimize=True)
    items.append({'src': f'/galeria/{filename}', 'date': date, 'name': name, 'width': img.width, 'height': img.height})

items.sort(key=lambda x: (x['date'], x['name']), reverse=True)
data = {'source': PAGE, 'photos': items, 'videos': videos}
(ROOT / 'lib' / 'gallery-data.json').write_text(json.dumps(data, indent=1, ensure_ascii=False))
total_kb = sum((OUT / Path(i['src']).name).stat().st_size for i in items) // 1024
print(f'descargadas {len(items)} fotos, {total_kb} KB en total')
