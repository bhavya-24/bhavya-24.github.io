# bhavya-24.github.io

Static portfolio. No build step, no framework. Open `index.html` and it runs.

Structure mirrors the previous version of this site section for section:
side rail, numbered section labels (`01 / About` through `06 / Get in touch`),
and translucent content panels floating over a full-page DNA backdrop. The
backdrop is a 4K clip instead of the CSS letter helix, and the theme is dark so
the clip's black field composites away cleanly.

## The backdrop

A 180-frame WebP sequence painted to a `<canvas>` fixed behind every section,
with the frame index driven by scroll position through GSAP ScrollTrigger
across the whole document. The helix rests on frame 1 at the top of the page
and turns continuously from there.

Smoothness comes from three things together, and removing any one of them
makes the motion feel stiff again:

1. **ScrollSmoother** (`smooth: 1.5`) eases the page scroll itself. It needs
   the `#smooth-wrapper` / `#smooth-content` markup, and anything that must
   stay put (loader, canvas stage, side rail) has to live *outside* that
   wrapper or it will be transformed along with the content.
2. **Frame cross-fading.** The playhead is a float, not an integer, and
   `compose()` draws frame `n` then frame `n+1` at `globalAlpha = fraction`.
   180 frames over roughly 7900px is one frame every 44px, which reads as a
   12fps stutter if you snap to whole frames. Do not reintroduce
   `snap: { f: 1 }` on the playhead tween.
3. A light `scrub: 0.6` adds inertia on top of the eased scroll.

`smoothTouch` is deliberately `0`. Touch devices already have native momentum
and layering ScrollSmoother on top of it feels laggy rather than smooth.

A frame sequence is used rather than a `<video>` with `currentTime` because
seeking a compressed video on every scroll tick stutters badly on iOS Safari
and on any keyframe-sparse encode.

Two sets ship and are chosen at runtime in `assets/js/main.js`:

| set | width | size | used when |
|-----|-------|------|-----------|
| `frames/lg` | 2560px | 30 MB | viewport 900px and wider |
| `frames/sm` | 900px  | 6.9 MB | narrower than 900px |

The frames are **cropped, not scaled**, to zoom the helix. The encode takes a
2743x1543 window out of the 3840x2160 source (a 1.4x zoom, centred on the
helix at 48% across) and then scales that down to 2560. Zooming in the canvas
instead would mean upscaling the frames, which is what made the helix look
soft in an earlier revision. If you want more or less zoom, change the crop
and re-encode; do not raise the zoom factor in `paint()`.

The desktop set is deliberately larger than the viewport. The canvas draws at
up to 1.06x cover on a device-pixel-ratio-capped surface, so frames land at or
below 1:1 on most screens and stay sharp instead of being upscaled.

## Regenerating the frames

The 1 GB source clip is deliberately not in this repo. To rebuild from it:

```bash
ffmpeg -i source.mov -vf "fps=12,crop=2743:1543:472:309,scale=2560:-2" -c:v libwebp -quality 78 -compression_level 6 -an -fps_mode passthrough assets/frames/lg/f_%03d.webp
```

```bash
ffmpeg -i source.mov -vf "fps=12,crop=2743:1543:472:309,scale=900:-2" -c:v libwebp -quality 76 -compression_level 6 -an -fps_mode passthrough assets/frames/sm/f_%03d.webp
```

If the frame count changes, update `FRAME_COUNT` at the top of
`assets/js/main.js` to match.

## Deploying

Copy the contents of this folder to the root of the `bhavya-24.github.io`
repository and push to `main`. `.nojekyll` is included so Pages serves the
asset directories untouched.

## Panels coming out of the helix

The helix runs down the centre of the page and panels alternate either side of
it, strictly `R L R L ...` in document order. Every panel carries `side--l` or
`side--r` in the markup, and `main.js` reads that class to decide which way it
travels: a left panel starts displaced toward the centre and moves left into
place, a right panel mirrors it. Both therefore read as coming out from behind
the spine rather than flying in off-screen.

At 1440px this leaves left panels at 181-670, right panels at 755-1245, and an
85px band of helix perfectly crisp down the centre line. The panels are
translucent, so the helix also reads through them.

Things to watch when editing:

- **Add a panel, add a side class.** A `.reveal` with neither `side--l` nor
  `side--r` falls through to the left-travelling branch and will sit on the
  wrong side of the page.
- Keep the alternation strict. It is the whole visual device.
- The motion is **scrubbed, not fired once**, so a panel's state is a pure
  function of scroll position and it animates both ways. That also means a
  panel can never be stranded invisible by an anchor jump, which a one-shot
  trigger can do.
- Panels are only ~46% of the page, so every inner layout runs as a single
  column: the featured project, the skills groups, the publication rows and
  the experience columns. Do not reintroduce multi-column inner grids.

Because copy sits either side of the helix, `.stage__vignette` dims both
edges page-wide and leaves the centre band at full strength. Headings carry a
`text-shadow`; panels rely on their own `backdrop-filter` blur.

## Project figures

Each project card carries a schematic of the analysis it describes rather than
a stock image: a volcano plot for the differential expression work, a cladogram
for the phylogenetics, fragmented against contiguous contigs for the assembly
comparison, a dot plot for the alignment toolkit, three sources converging for
the database work, and bracketed filament detections for the hackathon tool.
The dissertation card keeps the Highland cattle line art.

They are generated, not drawn by hand, from `tools/gen-figures.js`:

```bash
node tools/gen-figures.js assets/img
```

The generator is seeded, so re-running produces byte-identical files. Edit the
figure functions there rather than the SVGs, or the next run will overwrite
your changes. Palette constants at the top of that file must be kept in step
with the CSS custom properties.

These are diagrams, so `.card__media img` does not dim them or scale them on
hover; enlarging a schematic only softens its rules.

## Text and panel motion

- **Headings** are split into lines with GSAP SplitText and swept up from
  behind a mask. The split runs on `document.fonts.ready`, never earlier:
  splitting against fallback metrics gives line breaks that jump the moment
  Geist arrives. If SplitText fails to load the headings simply render
  normally, because nothing is hidden in CSS ahead of the split.
- **Panels** slide out from the spine, and also swing on `rotationY` from
  their own edge, which is why `.sec__in` and `.grid` both carry a
  `perspective`.
- Labels, standfirsts and tag pills have their own smaller entrances so a
  panel does not arrive as one flat block.

## Type

Three faces, three roles, no overlap. All self-hosted from `assets/fonts`,
all variable, all routed through tokens in `:root` rather than named directly
in rules.

| Token | Face | Used for |
|---|---|---|
| `--font-display` | Space Grotesk | `h1`-`h4`, every heading |
| `--font-sans` | Geist | Body copy, buttons, all UI |
| `--font-mono` | Geist Mono | Section labels, tags, dates, metadata |

Space Grotesk carries enough character in its `g`, `a`, `k` and angular
terminals to read as a distinctly different voice at heading sizes, while
still sitting quietly beside Geist further down the page. The register suits
computational biology: precise, technical, slightly odd. Change the face in
one token and the whole heading system follows.

## Text effects by role

Each kind of text gets exactly one treatment. That is the rule that keeps this
from turning into noise, and it is worth holding to when adding more.

| Text | Effect |
|---|---|
| Hero name | Per-character resolve out of blur (TextEffect) |
| Section headings | Line mask sweep |
| Section labels `01 / About` | Scramble through ACGT noise |
| Pipeline strip | Slow shimmer travelling the list of stages |
| Standfirsts | Per-word blur fade |
| Body paragraphs | Per-line blur fade |
| Rail nav, code links | Character roll on hover |

The paragraph and standfirst splits **revert on completion**, restoring the
original markup. Without that, every paragraph would be left permanently full
of line divs that re-wrap badly on resize and break text selection. If you add
another split animation, revert it too.

## Ports of the motion-primitives effects

motion-primitives is React plus Motion. This site is static HTML with GSAP, so
these are reimplemented rather than installed.

Eight of the library's components are used. The rest were considered and left
out on purpose:

| Not used | Why |
|---|---|
| `cursor` | Custom cursors are an accessibility and performance liability. |
| `spinning-text`, `infinite-slider` | Decoration with no content to justify it. |
| `animated-number`, `sliding-number` | There is no statistics block to count into. |
| `tilt` | Panels already rotate on entry; hover tilt on top would be too much. |
| `in-view` | Redundant. ScrollTrigger already does exactly this. |
| `text-loop`, `text-roll`, `text-morph`, `text-shimmer*` | One text treatment per role is the limit. The page already has per-character blur on the name, a line mask on headings and scramble on the labels. |
| `dock`, `toolbar-*`, `dialog`, `morphing-*`, `accordion`, `disclosure`, `carousel`, `transition-panel`, `image-comparison`, `animated-background`, `progressive-blur` | Application UI. This page has no surface for them. |

Used:

- **AnimatedGroup** (`animatedGroup` in `main.js`), the `blur-slide` preset.
  Children stagger in from a small blur and offset. Applied to the runs of
  like items: skill groups, the fact grid, publication rows and the timeline.
  The trigger starts late, at `top 86%`, so the panel has landed before its
  contents begin.
- **Spotlight** (`initSpotlight`). A 200px pool of light tracking the cursor
  inside each project card, matching the library's default size, driven
  through `gsap.quickTo` for the same reason the React version uses a spring
  rather than style writes.
- **ScrollProgress**. A 2px amber line at the top of the viewport. It doubles
  as a read-out of the helix rotation, since both are driven by page scroll.
- **TextScramble** (`initScramble`). The section labels resolve out of noise,
  with the alphabet set to the four bases plus digits. On a genomics site a
  label decoding out of sequence noise is the one decorative idea that
  actually means something. Driven by a GSAP tween rather than `setInterval`:
  a tween is time-based, so a throttled tab still completes, and `onComplete`
  guarantees the label never sticks as garbage. The real string is also set as
  `aria-label` up front, so assistive tech never depends on the animation.
- **BorderTrail**. A conic gradient masked down to the 1px border so the
  highlight travels the perimeter. Flagship dissertation card only.

- **Magnetic** (`initMagnetic` in `main.js`). Buttons pull toward the cursor.
  Each button is wrapped in a `.magnetic` span at runtime so GSAP owns the
  wrapper's transform and the button keeps its own `:active` transform;
  otherwise the two fight over the same property. Driven by `gsap.quickTo`,
  which reuses one tween instead of allocating per pointer move, the same
  reason the React version uses motion values rather than state. Gated behind
  `(hover: hover) and (pointer: fine)`: on a touch screen a tap would leave the
  button stranded off-centre. A capture-phase `blur` handler resets it too,
  because a click can move focus and swallow `pointerleave`.
- **GlowEffect** (`.glowwrap` in the CSS). A blurred conic gradient rotating
  behind the featured project card. The original's four-colour palette is
  replaced with the site's amber plus the ambient helix blue: a rainbow would
  break the one-accent rule the rest of the page follows. Opacity is held at
  0.22 because the panel above is translucent with a backdrop blur, so anything
  stronger bleeds through and tints the copy instead of reading as a halo. The
  primary CTA gets a smaller version of the same idea as a hover box-shadow.
- **TextEffect** (`buildText` in `main.js`). Per-character reveal out of
  `blur(10px) brightness(0%)`, matching the pasted variants. Applied to the
  opening name only. Section headings keep the line-mask sweep; if every
  heading resolved character by character it would read as noise.

All three are disabled or held still under `prefers-reduced-motion`.

## Background smoothness

Two structural changes, both about GPU work per frame rather than JavaScript:

1. The vignette used to be a second full-screen element with
   `mix-blend-mode: multiply` stacked over the canvas, which is a composited
   blend layer repainted every frame. It is now erased directly into the
   canvas with `destination-out` in `paint()`. One blended layer instead of
   two.
2. The canvas device-pixel-ratio cap is **1.4**, down from 1.75. Every painted
   frame is two full-canvas `drawImage` calls (the cross-fade) plus the
   vignette passes, so fill rate is the binding constraint. On a 2x display
   this is roughly a third less work per frame, and the helix is soft particle
   imagery that does not miss the resolution.

## Notes for future edits

- The 899px CSS breakpoint matches the `useSmall` test in `main.js`, which
  picks the frame set. Change one and change the other.
- On portrait viewports the frame is drawn as a band rather than cover, to
  avoid scaling a 16:9 frame up to fill a tall screen. The clip's background is
  dark teal rather than true black, so the band's top and bottom edges are
  feathered out with `destination-out` in `paint()`. Without that the band
  shows as a rectangular seam.
- All content is left-aligned against the rail, so `.stage__vignette` dims the
  left of the frame page-wide on desktop and lets the helix read at full
  strength on the right.
- Reduced motion is a real path, not a disabled one: no scrub, no sequence
  download, one static frame behind a plain document.
