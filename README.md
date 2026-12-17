# bhavya-24.github.io

Static portfolio. No build step. Serve the folder (for example `python -m http.server`) and open it.
ES modules do not load from `file://`.

## How it works

The page tells the career as a journey. A fixed WebGL canvas behind everything draws a cloud of points,
and each section names a shape in `data-shape`. When a section reaches the middle of the screen the cloud
morphs into that shape.

| Section | Shape |
|---|---|
| Hero, Contact | DNA double helix |
| 2021, B.Tech | Cell |
| 2022 to 2023, hospital lab | Coronavirus |
| 2023 to 2024, IIT Roorkee | Milk drop and splash |
| 2024, structural biology | Folded protein chain |
| 2025, B.Tech done, AMR review | Bacterium with flagella |
| 2025 to 2026, MSc | Tree of life |
| Summer 2026, dissertation | Highland cow |
| August 2026 | Pangenome graph |
| Now | Black soldier fly |
| Work, Skills, Publications | Dim dust field |

- `assets/js/shapes.js` builds every shape from scratch (ellipsoids, tubes, curves) with a seeded random
  generator, so shapes are identical on every visit. To add one, write a function returning
  `build(N, seed, parts)`, add it to `makeShapes`, and use its name in a `data-shape` attribute.
- `assets/js/journey.js` runs the engine. The morph happens in the vertex shader; the CPU only rewrites the
  start and end buffers when a new morph begins, starting from wherever the particles are mid-flight.
  `data-dim` on a section sets how bright the cloud is behind it.
- Once a shape has formed it moves. Each particle carries a part id (leg, wing, flagellum and so on), and the
  vertex shader animates those parts: the cow walks, the fly beats its wings, the milk drop falls and splashes,
  reads flow along the pangenome. The fly, the bacterium and the virus also travel round the screen.
- Behind the shapes a faint field of particles drifts and streams past as you scroll, tinted warm for the years
  in India and cool for Scotland.
- Work is a stack of sticky cards; each one shrinks and darkens as the next slides over it.
- `assets/css/journey.css` holds all styling.

Three.js r160 is vendored at `assets/js/vendor/three.module.min.js`; GSAP and ScrollTrigger sit beside it.
An import map in `index.html` points `three` at that file, so the bloom add-ons in `assets/js/vendor/addons/`
(EffectComposer, RenderPass, UnrealBloomPass) share the same copy. Bloom runs on desktop only, and the page
drops it, then lowers resolution, if frame rate falls under about 45 fps.

Reduced motion: shapes switch instantly and hold still. Without WebGL the page falls back to a static glow
and all content still reads.
