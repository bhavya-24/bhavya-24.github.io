/* ============================================================
   Bhavya Kaushal - journey runtime

   One fixed WebGL canvas behind the page draws a cloud of points.
   Each section of the page names a shape (data-shape). When a
   section comes into view the cloud morphs into that shape: every
   particle travels from where it is now to its place in the new
   shape, through a short turbulent swirl, so the work visibly
   changes form the way the career did.

   The morph runs in the vertex shader. The CPU only rewrites the
   start and end buffers when a new morph begins.
   ============================================================ */

import * as THREE from './vendor/three.module.min.js';
import { makeShapes } from './shapes.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const small = window.innerWidth < 900;

/* ---------- Text and layout work even without WebGL ---------- */

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
if (gsap && ScrollTrigger) { gsap.registerPlugin(ScrollTrigger); }

const canvas = document.getElementById('gl');
let engine = null;
try { engine = startEngine(); } catch (e) { engine = null; }
if (!engine) { document.documentElement.classList.add('no-gl'); }

wireSections();
wireYear();
wireReveals();

/* ---------- Engine ---------- */

function startEngine() {
  if (!canvas) { return null; }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!renderer.getContext()) { return null; }

  const N = small ? 15000 : 32000;
  const shapes = makeShapes(N);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  const geo = new THREE.BufferGeometry();
  const from = new Float32Array(shapes.dna.pos);
  const to = new Float32Array(shapes.dna.pos);
  const cFrom = new Float32Array(shapes.dna.col);
  const cTo = new Float32Array(shapes.dna.col);
  const rand = new Float32Array(N);
  for (let i = 0; i < N; i++) { rand[i] = Math.random(); }

  geo.setAttribute('position', new THREE.BufferAttribute(from, 3));
  geo.setAttribute('aTo', new THREE.BufferAttribute(to, 3));
  geo.setAttribute('aColFrom', new THREE.BufferAttribute(cFrom, 3));
  geo.setAttribute('aColTo', new THREE.BufferAttribute(cTo, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));

  const uniforms = {
    uMix: { value: 1 },
    uTime: { value: 0 },
    uSize: { value: small ? 2.3 : 2.0 },
    uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uScatter: { value: 1.1 },
    uOpacity: { value: 0.85 },
    uMouse: { value: new THREE.Vector3(99, 99, 0) },
    uMouseOn: { value: 0 }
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
      attribute float aRand;
      uniform float uMix, uTime, uSize, uPR, uScatter, uMouseOn;
      uniform vec3 uMouse;
      varying vec3 vCol;
      varying float vFade;

      void main() {
        /* Particles leave at slightly different moments, so a morph
           reads as a flock rather than one rigid slide. */
        float m = clamp((uMix - aRand * 0.3) / 0.7, 0.0, 1.0);
        m = m * m * (3.0 - 2.0 * m);
        vec3 p = mix(position, aTo, m);

        /* The swirl peaks halfway through a morph and is zero at
           rest, apart from a faint breathing that keeps the shape
           alive. */
        float bump = sin(3.14159 * m);
        vec3 n = vec3(
          sin(p.y * 1.7 + uTime * 0.55 + aRand * 6.28),
          sin(p.z * 1.9 + uTime * 0.45 + aRand * 12.1),
          sin(p.x * 1.5 + uTime * 0.6 + aRand * 3.7));
        p += n * (bump * uScatter + 0.018);

        vec4 world = modelMatrix * vec4(p, 1.0);

        /* The pointer parts the cloud a little. */
        vec2 d = world.xy - uMouse.xy;
        float dist = length(d) + 1e-4;
        world.xy += (d / dist) * uMouseOn * 0.55 * exp(-dist * dist * 1.6);

        vec4 mv = viewMatrix * world;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPR * (0.55 + aRand * 0.9) * (9.0 / -mv.z);
        vCol = mix(aColFrom, aColTo, m);
        vFade = 0.55 + 0.45 * aRand;
      }`,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      varying vec3 vCol;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vCol, a * uOpacity * vFade);
      }`
  });

  const points = new THREE.Points(geo, mat);
  const group = new THREE.Group();
  group.add(points);
  scene.add(group);

  let current = 'dna';
  let mixTween = null;

  /* Where the shape sits: to the right of the text on wide screens,
     high and behind the text on phones. */
  const layout = { x: 0, y: 0, scale: 1 };
  function place() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(uniforms.uPR.value);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (w >= 900) {
      layout.x = 2.55 * Math.min(1.25, (w / h) / 1.6);
      layout.y = 0;
      layout.scale = 1;
    } else {
      /* Fit the widest shape (about 2.9 units either side) inside the
         visible width, and lift it into the upper part of the screen
         so the text below stays clear. */
      const halfH = Math.tan((camera.fov * Math.PI / 180) / 2) * camera.position.z;
      const halfW = halfH * camera.aspect;
      layout.scale = Math.min(0.85, (halfW * 0.94) / 2.9);
      layout.x = 0;
      layout.y = halfH * 0.42;
    }
  }
  place();
  window.addEventListener('resize', place, { passive: true });

  /* Snapshot where every particle is right now, so a new morph can
     start from mid-flight without a jump. */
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
    }
  }

  function morphTo(name, opts) {
    const s = shapes[name];
    if (!s || name === current) { return; }
    current = name;
    snapshot();
    to.set(s.pos);
    cTo.set(s.col);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aTo.needsUpdate = true;
    geo.attributes.aColFrom.needsUpdate = true;
    geo.attributes.aColTo.needsUpdate = true;
    uniforms.uMix.value = 0;
    if (mixTween) { mixTween.kill(); }
    const dim = (opts && opts.dim) || 0.85;
    if (reduceMotion || !gsap) {
      uniforms.uMix.value = 1;
      uniforms.uOpacity.value = dim;
      return;
    }
    mixTween = gsap.to(uniforms.uMix, { value: 1, duration: 2.1, ease: 'power2.inOut' });
    gsap.to(uniforms.uOpacity, { value: dim, duration: 1.2, overwrite: true });
  }

  /* Pointer, projected onto the plane the shape sits on. */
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

  /* Render loop. Pauses when the tab is hidden. */
  const clock = new THREE.Clock();
  let spin = 0;
  let running = true;
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { clock.getDelta(); loop(); }
  });

  function loop() {
    if (!running) { return; }
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!reduceMotion) {
      uniforms.uTime.value += dt;
      spin += dt * 0.16;
    }
    /* DNA and the tree turn fully; animals sway so they keep facing
       the viewer and stay recognisable. */
    const animal = current === 'cow' || current === 'fly' || current === 'pangenome';
    const target = animal ? Math.sin(spin * 1.4) * 0.45 - (current === 'pangenome' ? 0.15 : 0.35) : spin;
    /* Shortest way round, so arriving at an animal never unwinds
       several full turns of accumulated spin. */
    let diff = target - group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    group.rotation.y += diff * 0.05;
    /* The fly is seen from a little above, so its flat wings show as
       wings rather than as edge-on lines. */
    const tilt = current === 'fly' ? 0.62 : (animal ? 0.18 : 0.12);
    group.rotation.x += (tilt - group.rotation.x) * 0.05;
    group.position.x += (layout.x - group.position.x) * 0.08;
    group.position.y += (layout.y - group.position.y) * 0.08;
    group.scale.setScalar(layout.scale);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  loop();
  canvas.classList.add('is-on');

  return { morphTo };
}

/* ---------- Sections drive the shape ---------- */

function wireSections() {
  const sections = document.querySelectorAll('[data-shape]');
  if (!ScrollTrigger) {
    return;
  }
  sections.forEach((el) => {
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

/* ---------- Text arrives as you reach it ---------- */

function wireReveals() {
  if (!gsap || !ScrollTrigger || reduceMotion) { return; }
  document.documentElement.classList.add('js-anim');
  gsap.utils.toArray('.rv').forEach((el) => {
    gsap.fromTo(el, { opacity: 0, y: 28 }, {
      opacity: 1, y: 0, duration: 0.9, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true }
    });
  });
  const h1 = document.querySelector('.hero__name');
  if (h1) {
    gsap.fromTo(h1.querySelectorAll('.w'), { yPercent: 110 }, { yPercent: 0, duration: 1.2, ease: 'expo.out', stagger: 0.08, delay: 0.15 });
  }
}
