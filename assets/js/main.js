/* ============================================================
   Bhavya Kaushal - portfolio runtime

   The backdrop is a 180-frame WebP sequence extracted from a 4K
   source clip and painted to a canvas fixed behind every section,
   the same role the CSS letter-helix played on the original site.
   Scroll position drives the frame index through ScrollTrigger
   across the whole document, so the helix rests on its first frame
   at the top of the page and turns continuously from there.

   Smoothness comes from three things working together:
     1. ScrollSmoother eases the page scroll itself.
     2. The playhead is a floating point value, not an integer, and
        adjacent frames are cross-faded. 180 frames over ~7900px is
        one frame every 44px, which reads as a 12fps stutter if you
        snap to whole frames.
     3. A light scrub adds inertia on top of the eased scroll.

   A frame sequence is used rather than a <video> with currentTime
   because seeking a compressed video on every scroll tick stutters
   badly on iOS Safari and on any keyframe-sparse encode.
   ============================================================ */

(function () {
  'use strict';

  var FRAME_COUNT = 180;

  /* Reloading part-way down restores the scroll position before
     anything has been measured. Always start at the top. */
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasGsap = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  var hasSmoother = typeof window.ScrollSmoother !== 'undefined';

  var canvas = document.getElementById('helix');
  var ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
  var loader = document.getElementById('loader');
  var loaderFill = document.getElementById('loaderFill');
  var loaderPct = document.getElementById('loaderPct');

  /* Phones take the 900px set, 5.7MB against 27MB. */
  var useSmall = window.innerWidth < 900;
  var dir = useSmall ? 'sm' : 'lg';

  var frames = new Array(FRAME_COUNT);
  var loadedCount = 0;
  var lastF = -1;
  var revealed = false;
  var smoother = null;

  function framePath(i) {
    var n = String(i + 1);
    while (n.length < 3) { n = '0' + n; }
    return './assets/frames/' + dir + '/f_' + n + '.webp';
  }

  /* ---------- Canvas ---------------------------------------- */

  function sizeCanvas() {
    if (!canvas) { return; }
    /* Capped low on purpose. Every painted frame is two full-canvas
       drawImage calls plus the vignette, so fill rate is the budget
       that decides whether the background stays at 60fps. The helix
       is soft particle imagery and survives this happily. */
    var dpr = Math.min(window.devicePixelRatio || 1, 1.4);
    var w = window.innerWidth;
    var h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }
  }

  /* Centred, as on the original. Content panels carry their own
     backdrop blur, so the helix is drawn at close to 1:1. */
  function geometry(img) {
    var cw = canvas.width;
    var ch = canvas.height;
    var iw = img.naturalWidth;
    var ih = img.naturalHeight;

    var dw, dh;
    if (cw / ch > iw / ih) { dw = cw; dh = cw * ih / iw; }
    else { dh = ch; dw = ch * iw / ih; }

    /* Portrait viewports would otherwise scale a 16:9 frame up
       enormously to cover the height. Drawing it as a band keeps it
       near native resolution instead. */
    var portrait = ch > cw;
    if (portrait) {
      dw = cw * 1.25;
      dh = dw * ih / iw;
    } else {
      dw *= 1.06;
      dh *= 1.06;
    }

    var targetY = portrait ? 0.42 : 0.5;
    var dx = 0.5 * cw - 0.5 * dw;
    var dy = targetY * ch - 0.5 * dh;

    if (!portrait) {
      dx = Math.max(cw - dw, Math.min(0, dx));
      dy = Math.max(ch - dh, Math.min(0, dy));
    }

    return { dx: dx, dy: dy, dw: dw, dh: dh, cw: cw, ch: ch, portrait: portrait };
  }

  /* Falls back to the nearest decoded frame so scrubbing never
     blanks while the tail of the sequence is still arriving. */
  function nearestLoaded(i) {
    var img = frames[i];
    if (img && img.complete && img.naturalWidth) { return img; }
    for (var b = i - 1; b >= 0; b--) {
      img = frames[b];
      if (img && img.complete && img.naturalWidth) { return img; }
    }
    for (var f = i + 1; f < FRAME_COUNT; f++) {
      img = frames[f];
      if (img && img.complete && img.naturalWidth) { return img; }
    }
    return null;
  }

  function compose(f) {
    if (!ctx) { return; }

    var i0 = Math.floor(f);
    var frac = f - i0;
    var a = nearestLoaded(i0);
    if (!a || !a.naturalWidth) { return; }

    var g = geometry(a);
    ctx.clearRect(0, 0, g.cw, g.ch);
    ctx.drawImage(a, g.dx, g.dy, g.dw, g.dh);

    /* Cross-fade into the next frame. Skipped at the ends of the
       interval, where it would cost a full redraw for nothing. */
    if (frac > 0.04 && i0 + 1 < FRAME_COUNT) {
      var b = nearestLoaded(i0 + 1);
      if (b && b !== a && b.naturalWidth) {
        ctx.globalAlpha = frac;
        ctx.drawImage(b, g.dx, g.dy, g.dw, g.dh);
        ctx.globalAlpha = 1;
      }
    }

    /* Everything below is erased out of the canvas with
       destination-out rather than layered over it as blended DOM
       elements. One composited layer instead of two, and the alpha
       maths is the same result. */
    var prev = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'destination-out';

    /* The clip's background is dark teal rather than true black, so
       under `screen` a band's edges show as a seam against the page.
       Feather them away. */
    if (g.portrait) {
      var fade = Math.min(g.dh * 0.4, g.ch * 0.22);

      var top = ctx.createLinearGradient(0, g.dy, 0, g.dy + fade);
      top.addColorStop(0, 'rgba(0,0,0,1)');
      top.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = top;
      ctx.fillRect(0, g.dy, g.cw, fade);

      var bot = ctx.createLinearGradient(0, g.dy + g.dh - fade, 0, g.dy + g.dh);
      bot.addColorStop(0, 'rgba(0,0,0,0)');
      bot.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = bot;
      ctx.fillRect(0, g.dy + g.dh - fade, g.cw, fade);
    }

    /* Edge vignette. Lighter in portrait, where the vertical scrim
       below already does most of the darkening and the two stacking
       would bury the helix. */
    var rad = ctx.createRadialGradient(
      g.cw * 0.5, g.ch * 0.48, Math.min(g.cw, g.ch) * 0.2,
      g.cw * 0.5, g.ch * 0.48, Math.max(g.cw, g.ch) * 0.7);
    rad.addColorStop(0, 'rgba(0,0,0,0)');
    rad.addColorStop(1, g.portrait ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.62)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, g.cw, g.ch);

    /* Panels alternate left and right with the helix down the middle,
       so both edges are dimmed where copy sits and the centre band
       keeps full strength. That band is where the rotation reads. */
    if (!g.portrait) {
      var lin = ctx.createLinearGradient(0, 0, g.cw, 0);
      lin.addColorStop(0.00, 'rgba(0,0,0,0.94)');
      lin.addColorStop(0.20, 'rgba(0,0,0,0.86)');
      lin.addColorStop(0.37, 'rgba(0,0,0,0.34)');
      lin.addColorStop(0.46, 'rgba(0,0,0,0)');
      lin.addColorStop(0.54, 'rgba(0,0,0,0)');
      lin.addColorStop(0.63, 'rgba(0,0,0,0.34)');
      lin.addColorStop(0.80, 'rgba(0,0,0,0.86)');
      lin.addColorStop(1.00, 'rgba(0,0,0,0.94)');
      ctx.fillStyle = lin;
      ctx.fillRect(0, 0, g.cw, g.ch);
    } else {
      var vert = ctx.createLinearGradient(0, 0, 0, g.ch);
      vert.addColorStop(0.30, 'rgba(0,0,0,0)');
      vert.addColorStop(0.60, 'rgba(0,0,0,0.62)');
      vert.addColorStop(0.88, 'rgba(0,0,0,0.94)');
      ctx.fillStyle = vert;
      ctx.fillRect(0, 0, g.cw, g.ch);
    }

    ctx.globalCompositeOperation = prev;
  }

  function renderFrame(f) {
    f = Math.max(0, Math.min(FRAME_COUNT - 1, f));
    /* Sub-pixel movement is not worth a repaint, but the threshold
       is small enough that the cross-fade still reads as continuous. */
    if (Math.abs(f - lastF) < 0.012) { return; }
    lastF = f;
    compose(f);
  }

  function repaint() { compose(lastF < 0 ? 0 : lastF); }

  /* ---------- Loading -------------------------------------- */

  function setProgress(pct) {
    if (loaderFill) { loaderFill.style.width = pct + '%'; }
    if (loaderPct) { loaderPct.textContent = String(pct); }
  }

  function loadFrame(i) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = framePath(i);
      frames[i] = img;
    });
  }

  function reveal() {
    if (revealed) { return; }
    revealed = true;
    setProgress(100);
    document.body.classList.remove('is-loading');
    if (loader) {
      loader.classList.add('is-done');
      window.setTimeout(function () {
        if (loader && loader.parentNode) { loader.parentNode.removeChild(loader); }
      }, 800);
    }
    if (hasGsap) { window.ScrollTrigger.refresh(); }
  }

  function loadAll() {
    var done = 0;
    var settled = false;

    /* The page opens once the first stretch of the helix is in. The
       rest keeps streaming behind it, and nearestLoaded() covers any
       frame that has not arrived yet, so nobody waits for all 180. */
    var READY_AT = 24;

    function tick() {
      done++;
      loadedCount = done;
      setProgress(Math.min(99, Math.round(Math.min(done / READY_AT, 1) * 100)));
      if (done === 1) { renderFrame(0); }
      if (done >= READY_AT && !settled) { settled = true; reveal(); }
    }

    loadFrame(0).then(function () {
      tick();
      for (var i = 1; i < FRAME_COUNT; i++) {
        loadFrame(i).then(tick);
      }
    });

    /* A slow connection should not trap the visitor behind the
       loader. Release once the first frame is in, and never hold
       the page longer than a few seconds. */
    window.setTimeout(function () {
      if (!settled && loadedCount > 0) { settled = true; reveal(); }
    }, 2500);
    window.setTimeout(function () {
      if (!settled) { settled = true; reveal(); }
    }, 5000);
  }

  /* ---------- Scroll wiring -------------------------------- */

  var SECTIONS = ['home', 'about', 'skills', 'projects', 'publications', 'experience', 'contact'];

  function wireAnchors() {
    var links = document.querySelectorAll('a[href^="#"]');
    Array.prototype.forEach.call(links, function (a) {
      a.addEventListener('click', function (e) {
        var href = a.getAttribute('href');
        if (!href || href.length < 2) { return; }
        var target = document.querySelector(href);
        if (!target) { return; }
        e.preventDefault();
        if (smoother) { smoother.scrollTo(target, true, 'top top'); }
        else { target.scrollIntoView({ behavior: 'smooth' }); }
      });
    });
  }

  function buildScroll() {
    var gsap = window.gsap;
    var ScrollTrigger = window.ScrollTrigger;
    gsap.registerPlugin(ScrollTrigger);

    if (hasSmoother) {
      gsap.registerPlugin(window.ScrollSmoother);
      smoother = window.ScrollSmoother.create({
        wrapper: '#smooth-wrapper',
        content: '#smooth-content',
        smooth: 1.5,
        /* Touch devices already have native momentum. Layering
           ScrollSmoother on top of it feels laggy, not smooth. */
        smoothTouch: 0,
        effects: false,
        ignoreMobileResize: true
      });
    }

    /* Frame index as a scrubbed floating point value. No snapping:
       the cross-fade in compose() is what removes the stepping. */
    var playhead = { f: 0 };
    gsap.to(playhead, {
      f: FRAME_COUNT - 1,
      ease: 'none',
      onUpdate: function () { renderFrame(playhead.f); },
      scrollTrigger: {
        trigger: '#smooth-content',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.6,
        invalidateOnRefresh: true
      }
    });

    SECTIONS.forEach(function (id) {
      var section = document.getElementById(id);
      var link = document.querySelector('[data-nav="' + id + '"]');
      if (!section || !link) { return; }
      ScrollTrigger.create({
        trigger: section,
        start: 'top 45%',
        end: 'bottom 45%',
        onToggle: function (self) { link.classList.toggle('is-active', self.isActive); }
      });
    });

    document.documentElement.classList.add('js-anim');

    /* Panels are pushed out of the helix to their own side. A left
       panel starts displaced toward the centre and travels left into
       place, a right panel does the mirror, so both read as coming
       out from behind the spine rather than flying in off-screen.

       Scrubbed rather than fired once, so the motion tracks the
       scroll both ways and a panel's state is a pure function of
       position. That also means a panel can never be stranded
       invisible by an anchor jump the way a one-shot trigger can. */
    gsap.utils.toArray('.reveal').forEach(function (el) {
      var stacked = window.matchMedia('(max-width: 899px)').matches;
      var fromRight = el.classList.contains('side--r');
      var travel = stacked ? 46 : 200;

      gsap.fromTo(el,
        {
          opacity: 0,
          x: fromRight ? -travel : travel,
          scale: 0.95,
          /* Swings open from the spine. The parent carries the
             perspective that turns this into depth. */
          rotationY: stacked ? 0 : (fromRight ? -13 : 13),
          transformOrigin: fromRight ? 'left center' : 'right center'
        },
        {
          opacity: 1,
          x: 0,
          scale: 1,
          rotationY: 0,
          /* Quadratic, not cubic. Cubic covers most of the travel in
             the first half of the range and then creeps, which reads
             as a pop rather than an emergence. */
          ease: 'power1.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 95%',
            end: 'top 45%',
            scrub: 0.9,
            invalidateOnRefresh: true
          }
        });
    });

    /* The canvas is sized off the viewport, so it must be redrawn
       whenever ScrollTrigger recalculates for a resize. */
    ScrollTrigger.addEventListener('refreshInit', function () {
      sizeCanvas();
      repaint();
    });

    /* Type has to wait for the webfont. Splitting against fallback
       metrics gives line breaks that jump the moment Geist lands. */
    /* ScrollProgress. */
    gsap.to('#progressBar', {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: '#smooth-content',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.3
      }
    });

    animatedGroup('.skills', 0.07);
    animatedGroup('.facts', 0.08);
    animatedGroup('.pubs', 0.08);
    animatedGroup('.tl', 0.09);

    initMagnetic();
    initSpotlight();
    initScramble();
    initTextRoll();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        buildText();
        ScrollTrigger.refresh();
      });
    } else {
      buildText();
    }
  }

  /* ---------- Magnetic buttons ----------------------------- */

  /* Port of the motion-primitives Magnetic component. The React
     version drives motion values outside the render cycle for the
     same reason gsap.quickTo is used here: pointer position changes
     every frame, so it must never allocate a tween per move. */
  function initMagnetic() {
    var gsap = window.gsap;
    if (!gsap) { return; }
    /* Pointless without a real cursor, and a touch device would
       leave buttons stuck off-centre after a tap. */
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) { return; }

    var STRENGTH = 0.36;
    var RANGE = 0.9;

    gsap.utils.toArray('.btn').forEach(function (btn) {
      /* Wrapped so GSAP owns the wrapper's transform and the button
         keeps its own :active transform. */
      var wrap = document.createElement('span');
      wrap.className = 'magnetic';
      btn.parentNode.insertBefore(wrap, btn);
      wrap.appendChild(btn);

      var xTo = gsap.quickTo(wrap, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.5)' });
      var yTo = gsap.quickTo(wrap, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.5)' });

      wrap.addEventListener('pointermove', function (e) {
        var r = wrap.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2);
        var dy = e.clientY - (r.top + r.height / 2);
        xTo(dx * STRENGTH * RANGE);
        yTo(dy * STRENGTH * RANGE);
      });

      wrap.addEventListener('pointerleave', function () { xTo(0); yTo(0); });
      /* A click can move focus and swallow pointerleave, which would
         strand the button off-centre. */
      wrap.addEventListener('blur', function () { xTo(0); yTo(0); }, true);
    });
  }

  /* ---------- Spotlight ------------------------------------ */

  /* Port of the motion-primitives Spotlight. Same 200px default and
     the same idea of tracking the pointer through a spring rather
     than writing to style on every move. */
  function initSpotlight() {
    var gsap = window.gsap;
    if (!gsap) { return; }
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) { return; }

    gsap.utils.toArray('.card--proj, .card--feat').forEach(function (card) {
      var spot = document.createElement('span');
      spot.className = 'spotlight';
      card.appendChild(spot);

      var xTo = gsap.quickTo(spot, 'x', { duration: 0.5, ease: 'power3' });
      var yTo = gsap.quickTo(spot, 'y', { duration: 0.5, ease: 'power3' });

      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        xTo(e.clientX - r.left);
        yTo(e.clientY - r.top);
      });
      card.addEventListener('pointerenter', function () {
        gsap.to(spot, { opacity: 1, duration: 0.3, overwrite: true });
      });
      card.addEventListener('pointerleave', function () {
        gsap.to(spot, { opacity: 0, duration: 0.45, overwrite: true });
      });
    });
  }

  /* ---------- Text scramble -------------------------------- */

  /* Port of the motion-primitives TextScramble, with the noise
     alphabet set to the four bases plus digits. On a genomics site a
     label that resolves out of sequence noise is the one decorative
     idea that actually means something. */
  function initScramble() {
    var gsap = window.gsap;
    if (!gsap) { return; }
    var NOISE = 'ACGTACGT0123456789/';

    gsap.utils.toArray('.num').forEach(function (el) {
      var text = el.textContent;

      /* The visible characters are noise for most of a second, so
         the real label is exposed to assistive tech up front and
         does not depend on the animation finishing. */
      el.setAttribute('aria-label', text);

      var state = { p: 0 };

      window.ScrollTrigger.create({
        trigger: el,
        start: 'top 92%',
        once: true,
        onEnter: function () {
          /* Driven by a GSAP tween rather than setInterval. A tween
             is time-based, so a throttled or backgrounded tab
             resumes at the right point and still completes, and
             onComplete guarantees the label never sticks as noise. */
          gsap.to(state, {
            p: 1,
            duration: 0.85,
            ease: 'none',
            onUpdate: function () {
              var reveal = state.p * text.length;
              var out = '';
              for (var i = 0; i < text.length; i++) {
                var c = text.charAt(i);
                if (i < reveal || c === ' ') { out += c; }
                else { out += NOISE.charAt(Math.floor(Math.random() * NOISE.length)); }
              }
              el.textContent = out;
            },
            onComplete: function () { el.textContent = text; }
          });
        }
      });
    });
  }

  /* ---------- Text roll ------------------------------------ */

  /* Port of the motion-primitives TextRoll. Each character gets a
     duplicate stacked below it; hover slides both up, staggered by
     index through a CSS custom property so no JS runs per frame.
     Only text nodes are wrapped, so the icons inside these links
     are left alone. */
  function initTextRoll() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) { return; }

    document.querySelectorAll('.rail a, .link').forEach(function (el) {
      var nodes = Array.prototype.filter.call(el.childNodes, function (n) {
        return n.nodeType === 3 && n.textContent.trim().length;
      });
      if (!nodes.length) { return; }

      /* The link keeps its plain name for screen readers, and the
         letter cells are hidden from them, so "Home" is never read
         out one character at a time. */
      el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());

      nodes.forEach(function (node) {
        var text = node.textContent;
        var wrap = document.createElement('span');
        wrap.className = 'roll';
        wrap.setAttribute('aria-hidden', 'true');

        for (var i = 0; i < text.length; i++) {
          var ch = text.charAt(i);
          var cell = document.createElement('span');
          cell.className = 'roll__c';
          cell.style.setProperty('--i', String(i));

          /* The duplicate letter is a CSS ::after drawn from data-c,
             so it never enters the page text. Copying, search engines
             and reader modes see "Home", not "HHOOMMEE". */
          var a = document.createElement('span');
          a.className = 'roll__a';

          if (ch === ' ') {
            a.innerHTML = '&nbsp;';
            a.setAttribute('data-c', ' ');
          } else {
            a.textContent = ch;
            a.setAttribute('data-c', ch);
          }

          cell.appendChild(a);
          wrap.appendChild(cell);
        }

        node.parentNode.replaceChild(wrap, node);
      });
    });
  }

  /* ---------- Animated groups ------------------------------ */

  /* Port of the motion-primitives AnimatedGroup, blur-slide preset:
     children stagger in from a small blur and offset. Used for the
     runs of like items, which otherwise arrive as one solid block
     the moment their panel lands. */
  function animatedGroup(selector, stagger) {
    var gsap = window.gsap;
    gsap.utils.toArray(selector).forEach(function (group) {
      var items = group.children;
      if (!items.length) { return; }
      gsap.fromTo(items,
        { opacity: 0, filter: 'blur(4px)', y: 20 },
        {
          opacity: 1,
          filter: 'blur(0px)',
          y: 0,
          duration: 0.7,
          ease: 'power2.out',
          stagger: stagger,
          /* Starts late so the panel has arrived first. */
          scrollTrigger: { trigger: group, start: 'top 86%', once: true }
        });
    });
  }

  /* ---------- Type ----------------------------------------- */

  function buildText() {
    var gsap = window.gsap;
    if (!gsap || typeof window.SplitText === 'undefined') { return; }
    gsap.registerPlugin(window.SplitText);

    /* The opening name resolves character by character out of blur,
       the way motion-primitives' TextEffect does it. Kept for this
       one heading only: it is the loudest moment on the page and
       would be noise if every heading did it. */
    var hero = document.querySelector('.home__h1');
    if (hero) {
      var heroSplit = null;
      try {
        /* Words as well as chars, so a line can only break between
           "Bhavya" and "Kaushal", never inside a word. */
        heroSplit = new window.SplitText(hero, { type: 'words,chars', wordsClass: 'hw', charsClass: 'ch' });
      } catch (e) { heroSplit = null; }

      if (heroSplit && heroSplit.chars && heroSplit.chars.length) {
        gsap.fromTo(heroSplit.chars,
          { opacity: 0, filter: 'blur(10px) brightness(0%)' },
          {
            opacity: 1,
            filter: 'blur(0px) brightness(100%)',
            duration: 0.55,
            ease: 'power2.out',
            stagger: 0.035,
            scrollTrigger: { trigger: hero, start: 'top 92%', once: true }
          });
      }
    }

    /* Section headings sweep up from behind a mask, line by line. */
    gsap.utils.toArray('.sec__h').forEach(function (el) {
      var split;
      try {
        split = new window.SplitText(el, {
          type: 'lines',
          mask: 'lines',
          linesClass: 'split-line'
        });
      } catch (e) {
        return;
      }
      if (!split.lines || !split.lines.length) { return; }

      gsap.fromTo(split.lines,
        { yPercent: 115 },
        {
          yPercent: 0,
          duration: 1.15,
          ease: 'expo.out',
          stagger: 0.085,
          scrollTrigger: { trigger: el, start: 'top 90%', once: true }
        });
    });

    /* Body copy resolves a line at a time out of a light blur. The
       split is reverted the moment the animation finishes, which
       puts the original markup back: no stale line boxes to re-wrap
       badly on resize, and text selection behaves normally again. */
    gsap.utils.toArray('.card > p, .feat__body p, .card__body p, .home__p, .tl__p')
      .forEach(function (el) {
        var split;
        try {
          split = new window.SplitText(el, { type: 'lines', linesClass: 'pline' });
        } catch (e) { return; }
        if (!split.lines || !split.lines.length) { return; }

        gsap.fromTo(split.lines,
          { opacity: 0, filter: 'blur(6px)', y: 14 },
          {
            opacity: 1,
            filter: 'blur(0px)',
            y: 0,
            duration: 0.7,
            ease: 'power2.out',
            stagger: 0.055,
            onComplete: function () { split.revert(); },
            scrollTrigger: { trigger: el, start: 'top 93%', once: true }
          });
      });

    /* Standfirsts get a word-level version of the same idea, which
       reads as a slightly brighter beat than the body around it. */
    gsap.utils.toArray('.sec__lede').forEach(function (el) {
      var split;
      try {
        split = new window.SplitText(el, { type: 'words', wordsClass: 'pword' });
      } catch (e) { return; }
      if (!split.words || !split.words.length) { return; }

      gsap.fromTo(split.words,
        { opacity: 0, filter: 'blur(5px)', y: 12 },
        {
          opacity: 1,
          filter: 'blur(0px)',
          y: 0,
          duration: 0.6,
          ease: 'power2.out',
          stagger: 0.03,
          onComplete: function () { split.revert(); },
          scrollTrigger: { trigger: el, start: 'top 93%', once: true }
        });
    });

    /* The small labels follow the heading up. */
    gsap.utils.toArray('.num, .strip, .kicker').forEach(function (el) {
      gsap.fromTo(el,
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 94%', once: true }
        });
    });

    /* Tag pills tick in behind their panel. */
    gsap.utils.toArray('.tags').forEach(function (list) {
      gsap.fromTo(list.children,
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          ease: 'power2.out',
          stagger: 0.028,
          scrollTrigger: { trigger: list, start: 'top 96%', once: true }
        });
    });
  }

  /* ---------- Boot ----------------------------------------- */

  function init() {
    sizeCanvas();

    if (reduceMotion) {
      /* One representative frame, no sequence download, no scrub,
         no smoothing. */
      loadFrame(0).then(function (img) {
        lastF = 0;
        compose(0);
        reveal();
      });
      wireAnchors();
      window.addEventListener('resize', function () { sizeCanvas(); repaint(); }, { passive: true });
      return;
    }

    document.body.classList.add('is-loading');

    if (hasGsap) {
      buildScroll();
    } else {
      window.addEventListener('resize', function () { sizeCanvas(); repaint(); }, { passive: true });
    }
    wireAnchors();

    loadAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
