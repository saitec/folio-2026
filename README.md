<div align="center">

<img src="docs/media/herdunherd-world.png" alt="A shepherd with a mop on the studio floor, kawaii idea sheep around the HERDUNHERD letters" width="100%" />

# herdunherd

**If you're part of the herd, you won't stand out.**

A creative studio for a post-slop world. The website is a game.

</div>

```
        ╭──────────────────────────────────────────────╮
        │   you're the shepherd.                       │
        │   the ideas are shy. walk them in.           │
        │   the chrome herd copies everything.         │
        │   mop it, and the idea comes back.           │
        │                                              │
        │   p.s. one purple sheep never followed.      │
        ╰──────────────────────────────────────────────╯
```

---

## how it plays

```
   🐑 idea ──(you walk behind it)──▶  🌸 studio floor 🌸
                                          │
                       three ideas rest ──┤──▶ ✨ shipped to a client
                                          │
   🤖 chrome herd ──(touches an idea)──▶ idea goes chrome
        │
        └──(mop it / shout)──▶ it lands as an idea again
```

- **Walk**: arrows / WASD, or drag on a phone.
- **Shout**: `H`, or the 📣 button on touch. The chrome herd within reach flies.
- **Mop**: just walk into a chrome sheep.
- **The studio floor** is safe ground. The herd can't come in.
- **Big ideas** show up gold. They count for three.
- **The purple one** says "this could be you." Stand near her. Once she follows, ideas trust you more.

<img src="docs/media/herdunherd-loader.png" alt="The loading circle: a purple kawaii sheep hops along the ring, then waits in the middle with the shepherd" width="49%" /> <img src="docs/media/herdunherd-glass.png" alt="The menu as a liquid glass panel over the world" width="49%" />

---

## run it

```bash
npm install
npm run dev        # local, hot reload
npm run build      # static site in dist/
```

### ship it as a Claude artifact

The artifact host refuses `.glb` and `.ktx`, and holds at most 512 files. So:

```bash
npm run build
python3 scripts/artifact-pack.py dist   # glb ➜ base64 .glb.txt, drops ktx/wav/eot
```

The loader tries `.glb` first and quietly falls back to `.glb.txt`. Any normal host works with plain `dist/`.

---

## where things live

| file | what it does |
| --- | --- |
| `sources/Game/World/Herd.js` | the whole herding game: shepherd, flock, studio floor, ships, shouts, bubbles, HUD |
| `sources/Game/World/Sheepmaker.js` | builds the kawaii sheep from round shapes, merged per material |
| `sources/Game/World/Intro.js` | the loading circle, now with a sheep trotting on its tip |
| `sources/style/glass.styl` | the liquid glass material for every piece of UI |
| `sources/index.html` | copy, controls, the `#liquid-glass` SVG refraction filter |
| `sources/data/projects.js` | the service boards (What, How, Why) |
| `scripts/saitec-letters.mjs` | rebuilds the giant physics letters (`HERDUNHERD`) |
| `scripts/artifact-pack.py` | packs `dist/` for the artifact host |

The car still exists. It's just invisible. The shepherd rides its physics body, so zones, map and camera all keep working.

---

## credits

Built on [Bruno Simon's folio-2025](https://github.com/brunosimon/folio-2025) (MIT), by way of [folio 2026](https://github.com/saitec/folio-2026/tree/main).
three.js (WebGPU + TSL), Rapier, Howler, gsap, Vite. Sheep and glass by Herdunherd.
