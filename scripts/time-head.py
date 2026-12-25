"""Swap the folio's <head> details for the booking site: title, share card, sticker favicon."""
import os, re, sys

path = sys.argv[1]
html = open(path, encoding='utf-8').read()

# Where the site lives. Switch to https://time.5aitec.com/ once the domain points at GitHub Pages.
URL = os.environ.get('TIME_URL') or 'https://saitec.github.io/time/'
TITLE = 'Book time with Sai'
DESC = 'Drive a tiny car. Grab a slot. No forms, no back and forth.'
IMAGE = URL + 'time/og.jpg'

# Drop the folio's own share tags and icons
html = re.sub(r'\s*<meta (itemprop|name="twitter:[a-z:]+"|property="og:[a-z:_]+")[^>]*>', '', html)
html = re.sub(r'\s*<meta name="description"[^>]*>', '', html)
html = re.sub(r'\s*<meta name="apple-mobile-web-app-title"[^>]*>', '', html)
html = re.sub(r'\s*<link rel="(icon|shortcut icon|apple-touch-icon|manifest)"[^>]*>', '', html)
html = re.sub(r'<title>.*?</title>', f'<title>{TITLE}</title>', html, count=1)

head = f'''
    <meta name="description" content="{DESC}">
    <meta name="theme-color" content="#1e1530">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Sai">
    <meta property="og:url" content="{URL}">
    <meta property="og:title" content="{TITLE}">
    <meta property="og:description" content="{DESC}">
    <meta property="og:image" content="{IMAGE}">
    <meta property="og:image:secure_url" content="{IMAGE}">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Book time with Sai. Sai's face as a doge, a low battery and a sleepy emoji, around a glowing ring.">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:site" content="@5aitec">
    <meta name="twitter:title" content="{TITLE}">
    <meta name="twitter:description" content="{DESC}">
    <meta name="twitter:image" content="{IMAGE}">
    <link rel="canonical" href="{URL}">
    <link rel="icon" type="image/png" sizes="96x96" href="./time/favicons/favicon-96x96.png">
    <link rel="shortcut icon" href="./time/favicons/favicon.ico">
    <link rel="apple-touch-icon" sizes="180x180" href="./time/favicons/apple-touch-icon.png">
    <link rel="manifest" href="./time/favicons/site.webmanifest">
    <meta name="apple-mobile-web-app-title" content="Sai's time">
    <link rel="preconnect" href="https://calendar.google.com">
    <link rel="preload" href="./time/stickers/expr-3.webp" as="image">
'''
html = html.replace('</title>', '</title>' + head, 1)

# In a hurry? The calendar is one tap away from the first second on, even where 3D does not run at all.
calendar = re.search(r"scheduleUrl: '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../sources/data/time.js'), encoding='utf-8').read()).group(1).replace('?gv=true', '')
skip = f'''
    <style>
        .bt-skip{{position:fixed;left:50%;bottom:calc(3.2vh + env(safe-area-inset-bottom));z-index:10000;transform:translateX(-50%);display:flex;align-items:center;min-height:44px;padding:0 20px;border-radius:14px;border:2px solid #ff9590;border-bottom:5px solid #c95b63;background:#ff9590;color:#2b0f1a;font:900 15px/1 "Nunito",system-ui,sans-serif;letter-spacing:.02em;white-space:nowrap;text-decoration:none;transition:opacity .3s,visibility .3s}}
        .preloader.preloader .status{{bottom:calc(3.2vh + 72px + env(safe-area-inset-bottom))}}
        .bt-skip:hover{{filter:brightness(1.06)}}
        .bt-skip:focus-visible{{outline:3px solid #fff;outline-offset:3px}}
        .input-filter-wandering .bt-skip,.input-filter-modal .bt-skip{{opacity:0;visibility:hidden}}
    </style>
    <a class="js-bt-skip bt-skip" href="{calendar}" target="_blank" rel="noopener">in a hurry? pick a slot now</a>
'''
html = html.replace('<body>', '<body>' + skip, 1)
html = html.replace('building your world', 'warming up the clock')
# The pane needs these right after the world: have them come in alongside it
html = html.replace('</head>', '''    <link rel="preload" href="./time/area-compressed.glb?cb=1" as="fetch" crossorigin>
    <link rel="preload" href="./basis/basis_transcoder.wasm" as="fetch" crossorigin>
    <link rel="preload" href="./draco/draco_decoder.wasm" as="fetch" crossorigin>
</head>''', 1)
open(path, 'w', encoding='utf-8').write(html)
print('head swapped for', URL)
