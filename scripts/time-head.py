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
open(path, 'w', encoding='utf-8').write(html)
print('head swapped for', URL)
