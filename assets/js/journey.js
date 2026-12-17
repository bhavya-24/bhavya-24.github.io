/* ============================================================
   Bhavya Kaushal - journey runtime

   Two particle layers share one WebGL canvas behind the page.

   1. The subject. A cloud that morphs into a new shape as each
      section comes into view. Once formed, the shape comes alive:
      the fly takes off and flies round the screen, the cow walks,
      the virus tumbles about, the bacterium swims, the milk drop
      keeps falling and splashing, and reads flow along the
      pangenome graph. Body-part motion (legs, wings, flagella)
      runs in the vertex shader; travelling round the screen is
      done by moving the whole group.

   2. The journey stream. A deep field of faint particles that
      drifts upward and rushes past as you scroll, warm amber
      through the India years and cooling to steel blue in
      Scotland.
   ============================================================ */

import * as THREE from 'three';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { makeShapes } from './shapes.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const small = window.innerWidth < 900;

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
if (gsap && ScrollTrigger) { gsap.registerPlugin(ScrollTrigger); }

/* Strong ease-out for every entrance. */
const EASE_OUT = 'expo.out';

/* Shape name -> motion mode used by the shader. */
const MODES = { dna: 1, cell: 2, virus: 3, milk: 4, protein: 5, bacterium: 6, tree: 7, cow: 8, pangenome: 9, fly: 10, dust: 11 };

/* Background tint per shape: warm for the years in India, cool for
   Scotland, green-teal for now. */
const TINTS = {
  dna:       ['#e3a857', '#6f8fbc'],
  cell:      ['#e3a857', '#d4837c'],
  virus:     ['#e3a857', '#d4837c'],
  milk:      ['#efe4cf', '#e3a857'],
  protein:   ['#e6c56a', '#d4837c'],
  bacterium: ['#e6c56a', '#5fbfa8'],
  tree:      ['#6f8fbc', '#a9c2e6'],
  cow:       ['#6f8fbc', '#c97d45'],
  pangenome: ['#6f8fbc', '#9d8fd8'],
  fly:       ['#5fbfa8', '#79c38f'],
  dust:      ['#3d4a5c', '#6f8fbc']
};

const canvas = document.getElementById('gl');
let engine = null;
try { engine = startEngine(); } catch (e) { console.warn(e); engine = null; }
if (!engine) { document.documentElement.classList.add('no-gl'); }

wireSections();
wireYear();
wireReveals();
wireStack();

/* ============================================================ */

function startEngine() {
  if (!canvas) { return null; }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) { return null; }
  /* Opaque, painted the page colour: bloom needs a solid background to
     composite against, and it saves the browser blending the canvas. */
  renderer.setClearColor(new THREE.Color().setRGB(7 / 255, 10 / 255, 14 / 255, THREE.LinearSRGBColorSpace), 1);
  /* Colours here are already screen colours. Tell three.js not to
     convert them on the way out (the bloom pass's final copy to the
     screen would otherwise brighten everything to grey). */
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const N = small ? 15000 : 32000;
  const shapes = makeShapes(N);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  /* ---------- Subject layer ---------- */

  const geo = new THREE.BufferGeometry();
  const from = new Float32Array(shapes.dna.pos);
  const to = new Float32Array(shapes.dna.pos);
  const cFrom = new Float32Array(shapes.dna.col);
  const cTo = new Float32Array(shapes.dna.col);
  const pFrom = new Float32Array(shapes.dna.part);
  const pTo = new Float32Array(shapes.dna.part);
  const rand = new Float32Array(N);
  for (let i = 0; i < N; i++) { rand[i] = Math.random(); }

  geo.setAttribute('position', new THREE.BufferAttribute(from, 3));
  geo.setAttribute('aTo', new THREE.BufferAttribute(to, 3));
  geo.setAttribute('aColFrom', new THREE.BufferAttribute(cFrom, 3));
  geo.setAttribute('aColTo', new THREE.BufferAttribute(cTo, 3));
  geo.setAttribute('aPartFrom', new THREE.BufferAttribute(pFrom, 1));
  geo.setAttribute('aPartTo', new THREE.BufferAttribute(pTo, 1));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));

  const uniforms = {
    uMix: { value: 1 },
    uTime: { value: 0 },
    uSize: { value: small ? 2.3 : 2.0 },
    uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uScatter: { value: 1.1 },
    uOpacity: { value: 0.85 },
    uMouse: { value: new THREE.Vector3(99, 99, 0) },
    uMouseOn: { value: 0 },
    uModeFrom: { value: MODES.dna },
    uModeTo: { value: MODES.dna },
    uFitFrom: { value: new THREE.Vector4().fromArray(shapes.dna.fit) },
    uFitTo: { value: new THREE.Vector4().fromArray(shapes.dna.fit) },
    uFlap: { value: 0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aTo;
      attribute vec3 aColFrom;
      attribute vec3 aColTo;
      attribute float aPartFrom;
      attribute float aPartTo;
      attribute float aRand;
      uniform float uMix, uTime, uSize, uPR, uScatter, uMouseOn, uModeFrom, uModeTo, uFlap;
      uniform vec4 uFitFrom, uFitTo;
      uniform vec3 uMouse;
      varying vec3 vCol;
      varying float vFade;

      mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

      /* One path of the pangenome graph, the same maths as shapes.js,
         so particles can be slid along it. */
      vec3 pgAt(float x, float k) {
        float y = sin(x * 0.9) * 0.35;
        float z = cos(x * 0.6) * 0.3;
        for (int b = 0; b < 5; b++) {
          float bx = b == 0 ? -2.6 : b == 1 ? -1.4 : b == 2 ? -0.3 : b == 3 ? 0.9 : 2.1;
          float d = (x - bx) / 0.42;
          if (abs(d) < 1.0) {
            float lift = cos(d * 1.5708);
            float ang = (k / 6.0) * 6.28318 + float(b);
            float amp = abs(mod(k, 3.0) - mod(float(b), 3.0)) < 0.5 ? 0.0 : 0.55;
            y += sin(ang) * amp * lift;
            z += cos(ang) * amp * lift;
          }
        }
        return vec3(x, y, z);
      }

      /* Body-part motion. Works in the coordinates each shape was
         designed in (where the hips, hinges and pivots are known),
         then maps back. Returns the moved position and a visibility. */
      vec4 animate(float mode, float part, vec3 p, vec4 fit) {
        vec3 L = p / fit.w + fit.xyz;
        vec3 o = L;
        float t = uTime;
        float a = 1.0;

        if (mode < 1.5) {
          /* DNA: base pairs breathe. */
          if (part > 0.5) { o.xz *= 1.0 + 0.05 * sin(t * 2.0 + L.y * 3.0); }
        } else if (mode < 2.5) {
          /* Cell: membrane pulses, mitochondria orbit, cytoplasm drifts. */
          if (part < 0.5) { o *= 1.0 + 0.035 * sin(t * 1.6 + L.y * 2.0 + L.x); }
          else if (part < 2.5) { o.y += 0.05 * sin(t * 1.2); }
          else if (part < 3.5) { o.xz = rot(t * 0.35) * o.xz; }
          else { o += 0.1 * vec3(sin(t + aRand * 20.0), cos(t * 0.8 + aRand * 13.0), sin(t * 0.9 + aRand * 7.0)); }
        } else if (mode < 3.5) {
          /* Virus: spikes flex. */
          if (part > 0.5 && part < 2.5) {
            vec3 n = normalize(L);
            o += n * 0.08 * sin(t * 3.0 + dot(n, vec3(5.0, 3.0, 4.0)));
          }
        } else if (mode < 4.5) {
          /* Milk: the drop falls, vanishes into the pool, the crown
             erupts, ripples spread, and it repeats. */
          float ph = fract(t / 2.8);
          float splash = ph > 0.6 ? sin(clamp((ph - 0.6) / 0.4, 0.0, 1.0) * 3.14159) : 0.0;
          if (part < 0.5) {
            o.y -= 3.0 * ph * ph;
            a = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.58, 0.64, ph));
          } else if (part < 1.5) {
            float r = length(o.xz);
            o.y += 0.06 * sin(r * 5.0 - t * 5.0) * exp(-r * 0.5) * (0.4 + splash);
          } else if (part < 2.5) {
            o.y = -1.55 + (o.y + 1.55) * (0.12 + 0.88 * splash);
            o.xz *= 0.85 + 0.3 * splash;
          } else {
            o.y = -1.55 + (o.y + 1.55) * 1.4 * splash;
            o.xz *= 0.9 + 0.35 * splash;
            a = smoothstep(0.05, 0.2, splash);
          }
        } else if (mode < 5.5) {
          /* Protein: thermal jiggle and a slow flex, as in MD. */
          o += 0.035 * vec3(sin(t * 2.3 + aRand * 31.0), sin(t * 2.7 + aRand * 17.0), sin(t * 2.1 + aRand * 23.0));
          o.xz = rot(sin(t * 0.6) * 0.25 * L.y) * o.xz;
        } else if (mode < 6.5) {
          /* Bacterium: the flagellar tuft spins, the body wriggles. */
          if (part > 1.5) { o.yz = rot(t * 7.0) * o.yz; }
          else { o.y += sin(t * 3.0 + L.x * 1.5) * 0.03; }
        } else if (mode < 7.5) {
          /* Tree: sways from the root, tips twinkle. */
          float h = L.y + 2.4;
          o.x += sin(t * 0.9) * 0.012 * h * h;
          o.z += cos(t * 0.7) * 0.008 * h * h;
          if (part > 0.5) { a = 0.55 + 0.45 * sin(t * 3.0 + aRand * 40.0); }
        } else if (mode < 8.5) {
          /* Cow: a walk cycle. Diagonal legs swing together, the body
             bobs, the head nods, the tail swishes, and the ground
             slides back underneath like a treadmill. */
          float w = 4.2;
          if (part > 39.5) {
            o.x = mod(L.x - t * 0.75 + 2.86, 5.72) - 2.86;
            a = 1.0 - smoothstep(2.2, 2.86, abs(o.x));
          } else {
            if (part > 19.5 && part < 23.5) {
              float idx = part - 20.0;
              float ph = (idx < 0.5 || idx > 2.5) ? 0.0 : 3.14159;
              float hipX = idx < 1.5 ? 0.95 : -1.0;
              vec2 v = vec2(o.x - hipX, o.y + 0.45);
              v = rot(sin(t * w + ph) * 0.38) * v;
              o.x = v.x + hipX;
              o.y = v.y - 0.45 + max(0.0, cos(t * w + ph)) * 0.09 * clamp((-0.45 - L.y) / 1.1, 0.0, 1.0);
            } else if (part > 29.5) {
              float d = max(0.0, 0.35 - L.y);
              o.z += sin(t * 3.0) * 0.35 * d;
            } else if (part > 1.5 && part < 6.5) {
              vec2 v = vec2(o.x - 1.4, o.y - 0.2);
              v = rot(sin(t * w * 0.5) * 0.08) * v;
              o.x = v.x + 1.4; o.y = v.y + 0.2;
            }
            o.y += abs(sin(t * w)) * 0.045;
          }
        } else if (mode < 9.5) {
          /* Pangenome: reads stream along every haplotype path. */
          if (part < 9.5) {
            vec3 off = L - pgAt(L.x, part);
            float nx = mod(L.x + t * 0.5 + 3.2, 6.4) - 3.2;
            o = pgAt(nx, part) + off;
            a = 1.0 - smoothstep(2.9, 3.2, abs(nx));
          } else {
            a = 0.65 + 0.35 * sin(t * 4.0 + L.x * 2.0);
          }
        } else if (mode < 10.5) {
          /* Fly: wings beat from a hinge on the thorax once airborne;
             at rest they twitch. Antennae and legs move a little. */
          if (part > 4.5 && part < 5.5) {
            float s = sign(o.z);
            float flap = uFlap * (sin(t * 38.0) * 0.8 + 0.15) + (1.0 - uFlap) * sin(t * 2.0) * 0.04;
            vec2 v = vec2(abs(o.z) - 0.22, o.y - 0.3);
            v = rot(flap) * v;
            o.z = s * (v.x + 0.22);
            o.y = v.y + 0.3;
          } else if (part > 5.5) {
            o.y += sin(t * 5.0 + L.x * 3.0) * 0.03 - uFlap * 0.06 * clamp(-L.y - 0.3, 0.0, 1.0);
          } else if (part > 1.5 && part < 2.5) {
            o.y += sin(t * 6.0 + aRand) * 0.03 * (L.x - 1.48);
          } else if (part > 3.5) {
            o.y += sin(t * 3.0) * 0.015;
          }
        }
        return vec4((o - fit.xyz) * fit.w, a);
      }

      void main() {
        float m = clamp((uMix - aRand * 0.3) / 0.7, 0.0, 1.0);
        m = m * m * (3.0 - 2.0 * m);

        vec4 A = animate(uModeFrom, aPartFrom, position, uFitFrom);
        vec4 B = animate(uModeTo, aPartTo, aTo, uFitTo);
        vec3 p = mix(A.xyz, B.xyz, m);

        float bump = sin(3.14159 * m);
        vec3 n = vec3(
          sin(p.y * 1.7 + uTime * 0.55 + aRand * 6.28),
          sin(p.z * 1.9 + uTime * 0.45 + aRand * 12.1),
          sin(p.x * 1.5 + uTime * 0.6 + aRand * 3.7));
        p += n * (bump * uScatter + 0.018);

        vec4 world = modelMatrix * vec4(p, 1.0);
        vec2 d = world.xy - uMouse.xy;
        float dist = length(d) + 1e-4;
        world.xy += (d / dist) * uMouseOn * 0.55 * exp(-dist * dist * 1.6);

        vec4 mv = viewMatrix * world;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPR * (0.55 + aRand * 0.9) * (9.0 / -mv.z);
        vCol = mix(aColFrom, aColTo, m);
        vFade = (0.55 + 0.45 * aRand) * mix(A.w, B.w, m);
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      varying vec3 vCol;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5 || vFade < 0.01) discard;
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vCol, a * uOpacity * vFade);
      }`
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  scene.add(group);

  /* ---------- Journey stream (background) ---------- */

  const BN = small ? 2600 : 6000;
  const bgGeo = new THREE.BufferGeometry();
  const bgPos = new Float32Array(BN * 3);
  const bgRand = new Float32Array(BN);
  for (let i = 0; i < BN; i++) {
    bgPos[i * 3] = (Math.random() * 2 - 1) * 14;
    bgPos[i * 3 + 1] = (Math.random() * 2 - 1) * 10;
    bgPos[i * 3 + 2] = -4 - Math.random() * 20;
    bgRand[i] = Math.random();
  }
  bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
  bgGeo.setAttribute('aRand', new THREE.BufferAttribute(bgRand, 1));
  const bgU = {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uPR: uniforms.uPR,
    uTintA: { value: new THREE.Color('#e3a857') },
    uTintB: { value: new THREE.Color('#6f8fbc') },
    uBgOpacity: { value: 0.7 }
  };
  const bgMat = new THREE.ShaderMaterial({
    uniforms: bgU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aRand;
      uniform float uTime, uScroll, uPR;
      varying float vA;
      varying float vMix;
      void main() {
        vec3 p = position;
        float depth = clamp((-p.z - 4.0) / 20.0, 0.0, 1.0);
        float spread = mix(1.0, 1.9, depth);
        float speed = mix(1.0, 0.35, depth);
        /* Drifts upward on its own, and rushes past as you scroll:
           moving down the page moves you forward through time. */
        float Y = 10.0 * spread;
        float y = p.y * spread + uTime * 0.12 * speed + uScroll * 0.004 * speed;
        y = mod(y + Y, 2.0 * Y) - Y;
        float x = p.x * spread + sin(y * 0.25 + uTime * 0.15 + aRand * 6.0) * 0.8;
        vec4 mv = modelViewMatrix * vec4(x, y, p.z, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aRand * 1.8) * uPR * (44.0 / -mv.z);
        vA = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.3 + aRand * 40.0))) * mix(1.0, 0.45, depth);
        vMix = aRand;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTintA, uTintB;
      uniform float uBgOpacity;
      varying float vA;
      varying float vMix;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(mix(uTintA, uTintB, vMix), a * vA * uBgOpacity);
      }`
  });
  const stream = new THREE.Points(bgGeo, bgMat);
  stream.frustumCulled = false;
  scene.add(stream);
  const tintA = new THREE.Color('#e3a857');
  const tintB = new THREE.Color('#6f8fbc');

  /* ---------- Glow ----------
     A bloom pass makes the dense parts of each shape glow, the way
     light scatters in a lens. Desktop only: it is several full-screen
     passes, too much fill rate for most phones. */

  let composer = null;
  let bloom = null;
  if (!small) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    /* No colour-space output pass: the particle colours are already
       written as screen colours, and converting them again washes the
       scene out. Threshold high enough that only dense, bright parts
       of a shape glow, not the faint background stream. */
    bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.45, 0.45);
    composer.addPass(bloom);
  }

  /* ---------- Adaptive quality ----------
     Watch real frame times. If the device is struggling (under about
     45 fps for two seconds), step down: first drop the glow, then
     render at a lower pixel ratio. Never steps back up, so it cannot
     flicker between levels. */

  const perf = { acc: 0, frames: 0, level: 0 };
  function adapt(dt) {
    if (perf.level >= 2) { return; }
    perf.acc += dt; perf.frames++;
    if (perf.acc < 2) { return; }
    const avg = perf.acc / perf.frames;
    perf.acc = 0; perf.frames = 0;
    if (avg <= 1 / 45) { return; }
    perf.level++;
    if (perf.level === 1 && composer) {
      composer = null;
    } else {
      uniforms.uPR.value = 1;
      place();
      perf.level = 2;
    }
  }

  /* ---------- Layout ---------- */

  const layout = { x: 0, y: 0, scale: 1, halfW: 1, halfH: 1 };
  function place() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(uniforms.uPR.value);
    renderer.setSize(w, h, false);
    if (composer) { composer.setPixelRatio(uniforms.uPR.value); composer.setSize(w, h); }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    layout.halfH = Math.tan((camera.fov * Math.PI / 180) / 2) * camera.position.z;
    layout.halfW = layout.halfH * camera.aspect;
    if (w >= 900) {
      layout.x = 2.55 * Math.min(1.25, (w / h) / 1.6);
      layout.y = 0;
      layout.scale = 1;
    } else {
      layout.scale = Math.min(0.85, (layout.halfW * 0.94) / 2.9);
      layout.x = 0;
      layout.y = layout.halfH * 0.5;
    }
  }
  place();
  window.addEventListener('resize', place, { passive: true });

  /* ---------- Morphing ---------- */

  let current = 'dna';
  let formedAt = 0;
  let mixTween = null;

  function snapshot() {
    const t = uniforms.uMix.value;
    for (let i = 0; i < N; i++) {
      let m = Math.min(1, Math.max(0, (t - rand[i] * 0.3) / 0.7));
      m = m * m * (3 - 2 * m);
      const k = i * 3;
      from[k] += (to[k] - from[k]) * m;
      from[k + 1] += (to[k + 1] - from[k + 1]) * m;
      from[k + 2] += (to[k + 2] - from[k + 2]) * m;
      cFrom[k] += (cTo[k] - cFrom[k]) * m;
      cFrom[k + 1] += (cTo[k + 1] - cFrom[k + 1]) * m;
      cFrom[k + 2] += (cTo[k + 2] - cFrom[k + 2]) * m;
      pFrom[i] = m > 0.5 ? pTo[i] : pFrom[i];
    }
  }

  function morphTo(name, opts) {
    const s = shapes[name];
    if (!s || name === current) { return; }
    snapshot();
    uniforms.uModeFrom.value = uniforms.uModeTo.value;
    uniforms.uFitFrom.value.copy(uniforms.uFitTo.value);
    current = name;
    to.set(s.pos);
    cTo.set(s.col);
    pTo.set(s.part);
    uniforms.uModeTo.value = MODES[name];
    uniforms.uFitTo.value.fromArray(s.fit);
    ['position', 'aTo', 'aColFrom', 'aColTo', 'aPartFrom', 'aPartTo'].forEach((k) => { geo.attributes[k].needsUpdate = true; });
    uniforms.uMix.value = 0;
    formedAt = Infinity;
    if (mixTween) { mixTween.kill(); }
    const dim = (opts && opts.dim) || 0.85;
    const tint = TINTS[name] || TINTS.dust;
    tintA.set(tint[0]); tintB.set(tint[1]);
    if (reduceMotion || !gsap) {
      uniforms.uMix.value = 1;
      uniforms.uOpacity.value = dim;
      return;
    }
    mixTween = gsap.to(uniforms.uMix, {
      value: 1, duration: 2.1, ease: 'power2.inOut',
      onComplete: () => { formedAt = clock.elapsedTime; }
    });
    gsap.to(uniforms.uOpacity, { value: dim, duration: 1.2, overwrite: true });
    if (bloom) { gsap.to(bloom, { strength: dim < 0.6 ? 0.2 : 0.5, duration: 1.2, overwrite: true }); }
  }

  /* ---------- Pointer ---------- */

  if (finePointer && !reduceMotion) {
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hit = new THREE.Vector3();
    const ndc = new THREE.Vector2();
    window.addEventListener('pointermove', (e) => {
      ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) { uniforms.uMouse.value.copy(hit); }
      uniforms.uMouseOn.value = 1;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { uniforms.uMouseOn.value = 0; });
  }

  /* ---------- Travel: where the whole shape goes once formed ---------- */

  function ease(x) { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }
  function angleTo(cur, target, k) {
    let d = target - cur;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return cur + d * k;
  }

  /* A wandering path, as a function of time, kept inside the screen. */
  function wander(t, sx, sy, sz, ax, ay) {
    return [
      Math.sin(t * sx) * ax + Math.sin(t * sx * 2.3 + 1.7) * ax * 0.25,
      Math.sin(t * sy + 0.8) * ay + Math.sin(t * sy * 1.7) * ay * 0.2,
      Math.sin(t * sz) * 1.4
    ];
  }

  const clock = new THREE.Clock();
  let spin = 0;
  let flap = 0;
  let running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); loop(); }
  });

  function loop() {
    if (!running) { return; }
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = clock.elapsedTime;
    if (!reduceMotion) {
      uniforms.uTime.value += dt;
      bgU.uTime.value += dt;
      spin += dt * 0.16;
    }
    bgU.uScroll.value = window.scrollY;
    bgU.uTintA.value.lerp(tintA, 0.02);
    bgU.uTintB.value.lerp(tintB, 0.02);

    /* Where the shape wants to be this frame. */
    let tx = layout.x, ty = layout.y, tz = 0, ts = layout.scale;
    let yaw = null, pitch = 0.12, roll = 0, flapTarget = 0;
    const tf = reduceMotion ? -1 : now - formedAt;
    const AX = layout.halfW * 0.62, AY = layout.halfH * 0.45;

    if (current === 'fly') {
      pitch = 0.62;
      const k = ease((tf - 1.0) / 1.6);
      if (k > 0) {
        const ft = tf - 1.0;
        const p = wander(ft, 0.33, 0.57, 0.45, AX, AY);
        const q = wander(ft + 0.05, 0.33, 0.57, 0.45, AX, AY);
        tx = layout.x + (p[0] - layout.x) * k;
        ty = layout.y + (p[1] + Math.sin(ft * 9) * 0.06 - layout.y) * k;
        tz = p[2] * k;
        ts = layout.scale + (0.42 - layout.scale) * k;
        const vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2];
        yaw = Math.atan2(-vz, vx);
        /* Rotation z is applied in the fly's own frame: nose up when
           climbing, nose down when diving, whichever way it faces. */
        roll = Math.max(-0.45, Math.min(0.45, vy * 6));
        pitch = 0.45;
        flapTarget = 1;
      } else {
        yaw = Math.sin(spin * 1.4) * 0.45 - 0.35;
      }
    } else if (current === 'bacterium') {
      const k = ease((tf - 0.8) / 2.0);
      const ft = Math.max(0, tf - 0.8);
      const p = wander(ft, 0.18, 0.29, 0.23, AX * 0.9, AY);
      const q = wander(ft + 0.05, 0.18, 0.29, 0.23, AX * 0.9, AY);
      tx = layout.x + (p[0] - layout.x) * k;
      ty = layout.y + (p[1] - layout.y) * k;
      tz = p[2] * k;
      ts = layout.scale + (0.55 - layout.scale) * k;
      yaw = k > 0.05 ? Math.atan2(-(q[2] - p[2]), q[0] - p[0]) : spin;
      roll = k * Math.max(-0.4, Math.min(0.4, (q[1] - p[1]) * 8));
    } else if (current === 'virus') {
      const k = ease((tf - 0.6) / 2.2);
      const ft = Math.max(0, tf - 0.6);
      const p = wander(ft, 0.21, 0.29, 0.17, AX * 0.85, AY);
      tx = layout.x + (p[0] - layout.x) * k;
      ty = layout.y + (p[1] - layout.y) * k;
      tz = p[2] * k;
      ts = layout.scale + (0.68 - layout.scale) * k;
      pitch = 0.12 + Math.sin(now * 0.4) * 0.6 * k;
      roll = Math.sin(now * 0.3) * 0.5 * k;
    } else if (current === 'cow') {
      yaw = Math.sin(spin * 0.8) * 0.25 - 0.4;
      pitch = 0.18;
    } else if (current === 'pangenome') {
      yaw = Math.sin(spin * 1.4) * 0.35 - 0.15;
      pitch = 0.18;
    }

    const follow = (current === 'fly' || current === 'bacterium' || current === 'virus') ? 0.06 : 0.08;
    group.position.x += (tx - group.position.x) * follow;
    group.position.y += (ty - group.position.y) * follow;
    group.position.z += (tz - group.position.z) * follow;
    const sc = group.scale.x + (ts - group.scale.x) * 0.05;
    group.scale.setScalar(sc);
    group.rotation.y = angleTo(group.rotation.y, yaw === null ? spin : yaw, 0.05);
    group.rotation.x += (pitch - group.rotation.x) * 0.05;
    group.rotation.z += (roll - group.rotation.z) * 0.05;
    flap += (flapTarget - flap) * 0.08;
    uniforms.uFlap.value = flap;

    if (composer) { composer.render(dt); } else { renderer.render(scene, camera); }
    if (!reduceMotion) { adapt(dt); }
    requestAnimationFrame(loop);
  }

  loop();
  canvas.classList.add('is-on');
  return { morphTo };
}

/* ---------- Sections drive the shape ---------- */

function wireSections() {
  if (!ScrollTrigger) { return; }
  document.querySelectorAll('[data-shape]').forEach((el) => {
    const shape = el.getAttribute('data-shape');
    const dim = parseFloat(el.getAttribute('data-dim') || '0.85');
    ScrollTrigger.create({
      trigger: el,
      start: 'top 55%',
      end: 'bottom 55%',
      onToggle: (self) => {
        if (self.isActive && engine) { engine.morphTo(shape, { dim }); }
      }
    });
  });
}

/* ---------- The year that follows you through the journey ---------- */

function wireYear() {
  const mark = document.getElementById('yearmark');
  const label = mark ? mark.querySelector('.yearmark__v') : null;
  const meter = document.getElementById('meterFill');
  const chapters = document.querySelectorAll('.chapter');
  if (!mark || !ScrollTrigger || !chapters.length) { return; }

  ScrollTrigger.create({
    trigger: '#journey',
    start: 'top 60%',
    end: 'bottom 40%',
    onToggle: (self) => mark.classList.toggle('is-on', self.isActive)
  });

  chapters.forEach((ch, i) => {
    ScrollTrigger.create({
      trigger: ch,
      start: 'top 55%',
      end: 'bottom 55%',
      onToggle: (self) => {
        if (!self.isActive) { return; }
        const y = ch.getAttribute('data-year');
        if (label.textContent !== y) {
          if (gsap && !reduceMotion) {
            gsap.fromTo(label, { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: 'power3.out' });
          }
          label.textContent = y;
        }
        if (meter) { meter.style.transform = 'scaleY(' + ((i + 1) / chapters.length) + ')'; }
      }
    });
  });
}

/* ---------- Text arrives as you reach it ----------
   Entrances use a strong ease-out and short staggers (30 to 80 ms
   between items, uneven so they read as one motion, not a queue).
   With reduced motion the content still fades in, but nothing moves. */


function wireReveals() {
  if (!gsap || !ScrollTrigger) { return; }
  document.documentElement.classList.add('js-anim');
  const lift = reduceMotion ? 0 : 1;

  /* Hero: one entrance for the group. Name first, then the line under
     it, then the buttons, overlapping so it never feels like a queue. */
  const hero = document.querySelector('.hero__copy');
  if (hero) {
    const tl = gsap.timeline({ defaults: { ease: EASE_OUT } });
    tl.fromTo(hero.querySelector('.kicker'), { opacity: 0, y: 10 * lift }, { opacity: 1, y: 0, duration: 0.7 }, 0.1)
      .fromTo(hero.querySelectorAll('.w'), { yPercent: 110 * lift, opacity: reduceMotion ? 0 : 1 }, { yPercent: 0, opacity: 1, duration: 1.2, stagger: 0.07 }, 0.15)
      .fromTo(hero.querySelector('.hero__sub'), { opacity: 0, y: 14 * lift }, { opacity: 1, y: 0, duration: 0.9 }, 0.45)
      .fromTo(hero.querySelectorAll('.btn'), { opacity: 0, y: 12 * lift }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.06 }, 0.6);
  }

  /* Single blocks: headings, chapter cards, the contact copy. */
  gsap.utils.toArray('.rv').forEach((el) => {
    if (el.matches('.skillgrid, .publist')) { return; }
    gsap.fromTo(el, { opacity: 0, y: 28 * lift }, {
      opacity: 1, y: 0, duration: 0.9, ease: EASE_OUT,
      scrollTrigger: { trigger: el, start: 'top 88%', once: true }
    });
  });

  /* Lists: items arrive together with a short stagger. */
  ['.skillgrid > div', '.publist > li'].forEach((sel) => {
    const items = document.querySelectorAll(sel);
    if (!items.length) { return; }
    gsap.set(items, { opacity: 0, y: 18 * lift });
    items[0].parentElement.style.opacity = 1;
    ScrollTrigger.batch(items, {
      start: 'top 90%',
      once: true,
      onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: 0.8, ease: EASE_OUT, stagger: 0.06 })
    });
  });

  /* Work cards: as a card slides up, its contents settle in a beat
     later: the number first (the thing to remember), then the words. */
  document.querySelectorAll('.scard').forEach((card) => {
    const parts = [card.querySelector('.scard__stat'), card.querySelector('.scard__label'),
      card.querySelector('.scard__meta'), card.querySelector('.scard__h'), card.querySelector('.scard__p'),
      card.querySelector('.tags'), card.querySelector('.scard__text .link')].filter(Boolean);
    gsap.fromTo(parts, { opacity: 0, y: 16 * lift }, {
      opacity: 1, y: 0, duration: 0.8, ease: EASE_OUT, stagger: 0.05,
      scrollTrigger: { trigger: card, start: 'top 75%', once: true }
    });
  });

  /* Trigger positions depend on text height, so measure again once the
     web fonts have arrived (they change line breaks). */
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => ScrollTrigger.refresh());
  }
}

/* ---------- Work: a stack of cards ----------
   Each card is sticky, so the next one slides up over it. As it is
   covered, the card underneath settles back: it shrinks a touch and
   darkens, so the pile reads as depth. */

function wireStack() {
  const cards = Array.prototype.slice.call(document.querySelectorAll('.scard'));
  if (!cards.length || !gsap || !ScrollTrigger || reduceMotion) { return; }
  cards.forEach((card, i) => {
    const next = cards[i + 1];
    if (!next) { return; }
    const inner = card.querySelector('.scard__in');
    gsap.to(inner, {
      scale: 0.92,
      '--shade': 0.6,
      ease: 'none',
      scrollTrigger: {
        trigger: next,
        start: 'top bottom',
        end: 'top ' + (parseFloat(getComputedStyle(next).top) || 100) + 'px',
        scrub: true
      }
    });
  });
}
