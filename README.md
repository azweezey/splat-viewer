# splat viewer · quest lab

a gaussian splat viewer for the meta quest browser, built with [spark](https://github.com/sparkjsdev/spark) (MIT) + three.js. no install: open the link in the headset browser.

**live:** https://azweezey.github.io/splat-viewer/

## what it does
- opens with a small built-in sample: a generic red sports coupe made of ~47k gaussians, generated procedurally by `scripts/make-sample-splat.mjs` (original work, CC0, no third-party scan, no car brand). it's real-world size, about 4.5 m long.
- **load your own scan**: pick or drag in a `.spz`, `.splat`, `.ply` or `.ksplat` file. the file stays on your headset; nothing is uploaded.
- **quest 3 mixed reality** (`immersive-ar`): color passthrough, the splat sits on the floor about 2.5 m in front of you.
- **vr** (`immersive-vr`, quest 2 / 3 / 3s): same scene in a dark room.
- **desktop / phone**: orbit view (drag to orbit, scroll or pinch to zoom, right-drag to pan).
- placement controls: scale (log slider, 0.1× / 1× / 10× presets, "fit to 4.5 m"), rotate, floor height, and a "flip upside-down fix" for scans that come in upside down (common with .ply splat exports).
- scans are auto-centered with their bottom on the floor. if a scan's longest side is over 15 m or under 0.3 m it's auto-fitted to 4.5 m; otherwise it keeps its original scale.
- a 0.5 m floor grid and a 1 m white square make real-world scale easy to judge.

## controls
| where | what |
|---|---|
| page panel | load scan, scale, rotate, floor height, flip, reset placement |
| desktop / phone | drag orbit · scroll/pinch zoom · right-drag pan |
| in headset, right stick | left/right = rotate · up/down = floor height |
| in headset, left stick | up/down = scale |
| in headset, squeeze (either hand) | reset placement |

nothing moves the camera for you.

## how to scan with an iphone and load it
1. install **scaniverse** (free) or polycam on the iphone.
2. in scaniverse choose the **splat** mode (not mesh), walk slowly around the car or object, and keep some distance so the whole thing is in frame.
3. process it, then **export** as **SPZ** (smallest) or **PLY**.
4. get the file onto the quest (send it to yourself, download it in the quest browser, or use the phone and open the link there).
5. open https://azweezey.github.io/splat-viewer/ in the quest browser, tap **load your own scan**, pick the file.
6. use **fit to 4.5 m** (or the scale slider) until the size readout matches the real object, rotate it, and adjust floor height if it floats or sinks. if it's upside down, turn on the flip.
7. tap **enter mixed reality** (quest 3) or **enter vr**.

tip: scans with fewer splats run smoother. crop out the background in the scan app before exporting if you can.

## develop
```
npm install
npm run build        # -> dist/
npx vite preview     # local preview
node scripts/verify.mjs [url]   # headless chrome checks + proof screenshots
node scripts/make-sample-splat.mjs   # regenerate public/sample-coupe.splat
```
deploy: `dist/` contents + `.nojekyll` pushed to the `gh-pages` branch.

## licenses
- `@sparkjsdev/spark` 2.5.0: MIT (world labs). three.js: MIT.
- sample coupe: generated for this project, CC0.

## what's next
- try it on the quest 3 in passthrough and see how a real car scan looks and runs.
- controller ray grab: point at the splat and move it with the grip.
- hit-test / plane placement so the scan snaps onto the real floor.
- hook it into the car showroom as a "real scan" mode.
