const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let canvas = document.querySelector('#home canvas')
const motion = document.querySelector('#motion')
let paused = reduced.matches, visible = true, frame, last = 0
let pointer = 0, unwind = 0, targetUnwind = 0, phase = 0, drift = 0

// Fallback for browsers without WebGL2: the still-formula helix, drawn on the CPU.
// Both the worker and the main thread use the same drawing code.
function helixRenderer(canvas) {
  const ctx = canvas.getContext('2d')
  let width, height, radius, phase, drift, unwind
  let seed = 481
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }

  // Store particles in cylindrical coordinates along the helix axis.
  const dots = []
  for (let i = 0; i < 26000; i++) {
    const distance = random() * 14 - 7
    const angle = random() * Math.PI * 2
    const spread = random() ** .5 * .16 + random() ** 12 * .42
    dots.push([distance, (i%2 ? -1 : 1) + spread*Math.cos(angle), spread*Math.sin(angle),
      (.32 + random() ** 3 * 1.35), i%2, spread > .23 ? .32 : .94])
  }
  for (let i = -35; i <= 35; i++) {
    for (let j = 0; j < 85; j++) {
      const x = random()*2-1
      dots.push([i*(14/71) + (random()-.5)*.052, x, (random()-.5)*.05, .45+random()*.72, x<0, .66])
    }
  }

  // Rasterize into one transparent layer. Subpixel coverage keeps small dots
  // visible between pixels without thousands of individual canvas draw calls.
  let pixels, ratio
  function render() {
    if (!pixels) return
    const mobile = width <= 700
    const W=pixels.width, H=pixels.height
    const data=pixels.data
    data.fill(0)
    const R=radius*ratio
    // Give each particle a position along the full canvas, with a small
    // off-screen margin so it can wrap around without a visible seam.
    const span=W+24
    const travel=(phase*.075+unwind*.16)%1
    const twist=Math.min(18,Math.max(8,width/height*3.65))*(1-unwind*.36)
    const turn=-phase*.8+drift+.45-unwind*1.8
    for (let i=0;i<dots.length;i++) {
      const dot=dots[i], d=dot[0]
      const u=((d+7)/14+travel)%1
      const angle=(u-.5)*twist+turn
      const c=Math.cos(angle), s=Math.sin(angle)
      const z=dot[1]*s+dot[2]*c
      const radial=dot[1]*c-dot[2]*s
      const x=u*span-12
      const y=H*.5+radial*R
      const a=dot[3]*Math.min(R/116,Math.sqrt(W*H/460000))*(1.12+z*.26)
      const edge=a+.5
      if (x < -edge || x > W+edge || y < -edge || y > H+edge) continue
      const opacity=dot[5]*(.82+.26*z)*Math.min(1,a*2)
      const left=Math.max(0,Math.floor(x-edge)),right=Math.min(W,x+edge)
      const bottom=Math.min(H,y+edge)
      for (let row=Math.max(0,Math.floor(y-edge));row<bottom;row++) {
        const dy=row+.5-y
        for (let col=left;col<right;col++) {
          const dx=col+.5-x
          const coverage=edge-Math.sqrt(dx*dx+dy*dy)
          if (coverage<=0) continue
          const k=(row*W+col)*4
          const alpha=Math.min(1,coverage)*opacity
          const next=alpha*255+(1-alpha)*data[k+3]
          const weight=alpha*255/next
          data[k]+=((dot[4]?228:24)-data[k])*weight
          data[k+1]+=((dot[4]?59:24)-data[k+1])*weight
          data[k+2]+=((dot[4]?25:18)-data[k+2])*weight
          data[k+3]=next
        }
      }
    }
    ctx.putImageData(pixels,0,0)
    // Fine registration marks and base-pair annotations.
    ctx.globalAlpha = Math.max(0,1-unwind*4)
    ctx.font = '12px Mono, monospace'
    ctx.lineWidth = .8
    function annotation(x,y,side,letters) {
      ctx.strokeStyle = '#74807b'
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.lineTo(x+side*36,y)
      ctx.lineTo(x+side*66,y+side*30)
      ctx.stroke()
      ctx.fillStyle = '#d94021'
      ctx.beginPath()
      ctx.arc(x+side*66,y+side*30,3,0,7)
      ctx.fill()
      ctx.textAlign = side>0?'right':'left'
      ctx.fillStyle='#2c3b37'
      ctx.fillText(letters,x-side*9,y+4)
    }
    if (!mobile) {
      annotation(width*.29,height*.11,1,'A — T')
      annotation(width*.8,height*.89,-1,'G — C')
    }
  }

  return state => {
    const scale = Math.min(state.dpr, 2, Math.sqrt(1100000 / (state.w * state.h)))
    if (width !== state.w || height !== state.h || scale !== ratio) {
      width = state.w
      height = state.h
      ratio = scale
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      pixels = ctx.createImageData(canvas.width,canvas.height)
      ctx.setTransform(ratio,0,0,ratio,0,0)
      radius = Math.min(height*.31,width*.15)
    }
    phase=state.phase
    drift=state.drift
    unwind=state.unwind
    render()
  }
}

// Keep one frame in flight. Slow devices skip stale frames instead of
// accumulating old scroll positions while the visitor moves down the page.
let engine, labels, worker, fallback, busy=false, pending=false, w=0, h=0, artTop=0, fieldH=0
const art=document.querySelector('#home .art')
function paint(dt=0) {
  if (!w || !h) return
  if (engine) {
    engine.draw({w,h,top:artTop,fieldH,dpr:devicePixelRatio,phase,drift,unwind,dt,still:paused})
    const shown=String(Math.max(0,1-unwind*4))
    if (labels.shown!==shown) labels.layer.style.opacity=labels.shown=shown
    return
  }
  if (busy) { pending=true; return }
  pending=false
  const state={w,h,dpr:devicePixelRatio,phase,drift,unwind}
  if (worker) {
    busy=true
    worker.postMessage(state)
  } else fallback(state)
}
function useMainThread() {
  worker?.terminate()
  worker=null
  busy=false
  fallback=helixRenderer(canvas)
  paint()
}
function helixWorker() {
  const surface=new OffscreenCanvas(1,1)
  const draw=helixRenderer(surface)
  // A separate surface lets the page fall back if the worker cannot start.
  self.onmessage=({data})=>{
    draw(data)
    const bitmap=surface.transferToImageBitmap()
    self.postMessage(bitmap,[bitmap])
  }
}
function initHelix() {
  try { engine=helixEngine(canvas) } catch (error) { console.warn('Particle engine unavailable:',error) }
  if (engine) {
    labels={draw:helixLabels(canvas),shown:'1'}
    // Spread the canvas behind the whole first screen, so particles are never boxed in.
    canvas.className='helix-field'
    document.querySelector('#home').prepend(canvas)
    engine.onrestore=()=>paint()
    return
  }
  // A canvas that has held a WebGL context cannot switch to 2D, so start from a clean one.
  const fresh=canvas.cloneNode(false)
  canvas.replaceWith(fresh)
  canvas=fresh
  if (!window.Worker || !window.OffscreenCanvas) {
    useMainThread()
    return
  }
  const source=helixRenderer.toString()+'\n('+helixWorker.toString()+')()'
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
  try {
    worker=new Worker(url,{name:'DNA helix'})
    worker.onerror=useMainThread
    worker.onmessage=({data:bitmap})=>{
      if (canvas.width!==bitmap.width) canvas.width=bitmap.width
      if (canvas.height!==bitmap.height) canvas.height=bitmap.height
      const context=canvas.getContext('2d')
      context.globalCompositeOperation='copy'
      context.drawImage(bitmap,0,0)
      bitmap.close()
      busy=false
      if (pending && visible) paint()
    }
  } catch {
    useMainThread()
  } finally {
    URL.revokeObjectURL(url)
  }
}
initHelix()
function resize() {
  w=art.clientWidth
  h=art.clientHeight
  if (engine) {
    fieldH=canvas.clientHeight
    artTop=art.getBoundingClientRect().top-canvas.getBoundingClientRect().top
  }
  if (engine && w && h) labels.layer=labels.draw(w,h)
  paint()
}
function loop(time) {
  const dt=Math.min(time-last,70)
  if (dt >= (engine?5:worker?14:30)) {
    phase += dt*.00022
    drift += (pointer-drift)*(1-Math.exp(-dt/240))
    unwind += (targetUnwind-unwind)*(1-Math.exp(-dt/85))
    last = time
    if (engine) trackFly(dt)
    paint(dt)
  }
  frame = requestAnimationFrame(loop)
}
const home=document.querySelector('#home')
const fly=home.querySelector('.flight')
// Tell the particles where the fly is, in the section's own coordinates.
function trackFly(dt) {
  const at=fly.getBoundingClientRect(), box=home.getBoundingClientRect()
  engine.follow(at.left+at.width/2-box.left,at.top+at.height/2-box.top,fly.offsetWidth,dt)
}
// A closed curve around the copy with a low pass across the helix.
function flightPath() {
  const w=home.clientWidth,h=home.clientHeight
  const margin=fly.offsetWidth*.56
  const side=Math.max(margin,w*.068)
  const top=Math.max(margin,h*.046)
  const bottom=h-68
  const points=[
    [side,h*.36],[side*1.5,top*1.5],[w*.44,top],[w*.8,top],
    [w-side,h*.22],[w-side*1.2,h*.48],[w-side,h*.72],
    [w*.76,bottom],[w*.55,h*.76],[w*.29,bottom],[side,h*.79]
  ]
  const at=i=>points[(i+points.length)%points.length]
  let path='M'+points[0].join(' ')
  for(let i=0;i<points.length;i++){
    const handles=[0,1].map(j=>[
      at(i)[j]+(at(i+1)[j]-at(i-1)[j])*.13,
      at(i+1)[j]-(at(i+2)[j]-at(i)[j])*.13
    ])
    path+=' C'+[handles[0][0],handles[1][0],handles[0][1],handles[1][1],...at(i+1)].join(' ')
  }
  fly.style.offsetPath='path("'+path+' Z")'
}
new ResizeObserver(flightPath).observe(home)
function syncMotion() {
  home.classList.toggle('resting',paused || !visible)
  cancelAnimationFrame(frame)
  motion.classList.toggle('paused',paused)
  motion.setAttribute('aria-label',paused?'Play DNA and fly animations':'Pause DNA and fly animations')
  if (visible && !paused) frame = requestAnimationFrame(loop)
}
motion.onclick = () => {
  paused = !paused
  syncMotion()
}
reduced.addEventListener('change', () => {
  paused = reduced.matches
  syncMotion()
})
// Listen on the section: the canvas sits behind the text and takes no events itself.
function onHelix(event) {
  const box=home.getBoundingClientRect(), x=event.clientX-box.left, y=event.clientY-box.top
  const top=art.getBoundingClientRect().top-box.top
  return {x,y,inside:y>top && y<top+h}
}
home.addEventListener('pointermove',event => {
  const at=onHelix(event)
  pointer = at.inside?(at.x/Math.max(1,w)-.5)*1.3:0
  engine?.move(at.x,at.y,event.timeStamp)
})
for (const type of ['pointerleave','pointercancel']) home.addEventListener(type,() => { pointer = 0; engine?.leave() })
home.addEventListener('pointerdown',event => {
  const at=onHelix(event)
  if (at.inside) engine?.burst(at.x,at.y)
})
const sizes=new ResizeObserver(resize)
sizes.observe(canvas)
sizes.observe(art)
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  syncMotion()
}).observe(canvas)
syncMotion()


// Hand-written name: a pen traces each letter's outline in writing order, then ink
// floods in. Drawn on an SVG laid exactly over the real heading, which takes back over
// when the ink is dry, so the text stays real, selectable and indexable.
function writeName() {
  const h1 = document.querySelector('h1')
  const parts = h1.querySelectorAll('span,em,strong')
  parts.forEach(p => p.style.visibility = 'hidden')
  const reveal = () => { parts.forEach(p => p.style.visibility = ''); svg && svg.remove() }
  let svg
  const fontsIn = Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))])
  fontsIn.then(() => {
    const box = h1.getBoundingClientRect()
    const NS = 'http://www.w3.org/2000/svg'
    svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('class', 'ink')
    svg.setAttribute('width', box.width); svg.setAttribute('height', box.height)
    const baselines = new Map()
    const baseline = el => {
      if (!baselines.has(el)) {
        const m = document.createElement('i')
        m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
        el.appendChild(m); baselines.set(el, m.getBoundingClientRect().top - box.top); m.remove()
      }
      return baselines.get(el)
    }
    const glyphs = []
    const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT)
    let node, word = 0
    while ((node = walk.nextNode())) {
      const el = node.parentElement, cs = getComputedStyle(el)
      for (let i = 0; i < node.length; i++) {
        const ch = node.data[i]
        if (!ch.trim()) { word++; continue }
        const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1)
        const t = document.createElementNS(NS, 'text')
        t.textContent = ch
        t.setAttribute('x', range.getBoundingClientRect().left - box.left)
        t.setAttribute('y', baseline(el))
        const size = parseFloat(cs.fontSize)
        t.style.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        t.style.fontVariationSettings = cs.fontVariationSettings
        t.dataset.ink = el.tagName === 'STRONG' ? 'var(--red)' : 'var(--ink)'
        t.style.fill = t.dataset.ink; t.style.stroke = t.dataset.ink
        t.style.strokeWidth = Math.max(1, size * .011)
        t.style.strokeDasharray = t.style.strokeDashoffset = size * 9
        t.style.fillOpacity = 0
        svg.appendChild(t); glyphs.push({t, word})
      }
    }
    h1.appendChild(svg)
    const tl = gsap.timeline({onComplete: () => gsap.to(svg, {opacity: 0, duration: .3, onStart: () => parts.forEach(p => p.style.visibility = ''), onComplete: reveal})})
    let at = 0, last = 0
    glyphs.forEach(({t, word}, i) => {
      if (word !== last) { at += .13; last = word }
      const dot = i === glyphs.length - 1
      tl.to(t, {strokeDashoffset: 0, duration: dot ? .25 : .62, ease: 'power1.inOut'}, at)
        .to(t, {fillOpacity: 1, duration: .4, ease: 'power2.out'}, at + (dot ? .1 : .34))
        .to(t, {strokeOpacity: 0, duration: .3}, at + (dot ? .2 : .52))
      at += dot ? 0 : .095
    })
  })
  return gsap.timeline().set({}, {}, 2.1)
}

if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger)
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    gsap.timeline({defaults:{duration:.94,ease:'power3.out',clearProps:'transform,opacity'}})
      .add(writeName(), 0)
      .from('.copy p,.actions',{y:18,opacity:0,stagger:.09},1.15)
    const specimen = document.querySelector('.specimen')
    gsap.timeline({scrollTrigger:{trigger:specimen,start:'top 80%',toggleActions:'restart none restart none'}})
      .from(specimen.querySelector('.insect'),{x:-40,y:42,rotation:-22,opacity:0,duration:1.05,ease:'power2.out'})
      .fromTo(specimen.querySelectorAll('.fly-wing'),{rotation:0},{rotation:-43,svgOrigin:'12 -33',duration:.075,repeat:13,yoyo:true,ease:'sine.inOut'},0)
    gsap.from('#home canvas',{opacity:0,duration:1.1,ease:'power2.out'})
    ScrollTrigger.create({
      trigger:'#home',start:'top top',end:'bottom top',
      onUpdate:self=>{ targetUnwind = self.progress }
    })
    gsap.to('.art,.helix-field',{opacity:0.28,ease:'sine.inOut',immediateRender:false,
      startAt:{opacity:1},scrollTrigger:{trigger:'#work',start:'top 56%',end:'top 12%',scrub:true}})
    return ()=>{ targetUnwind = unwind = 0; paint() }
  })
}

// Cursor light: eases toward the pointer, sleeps when it has caught up.
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced.matches) {
  const glow = document.createElement('div')
  glow.className = 'spotlight'
  glow.setAttribute('aria-hidden', 'true')
  document.body.appendChild(glow)
  let tx = innerWidth / 2, ty = innerHeight / 3, x = tx, y = ty, running = false
  const step = () => {
    x += (tx - x) * 0.08; y += (ty - y) * 0.08
    glow.style.transform = `translate3d(${x}px,${y}px,0)`
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.5) requestAnimationFrame(step)
    else running = false
  }
  addEventListener('pointermove', e => {
    tx = e.clientX; ty = e.clientY
    glow.classList.add('on')
    if (!running) { running = true; requestAnimationFrame(step) }
  }, { passive: true })
  document.documentElement.addEventListener('pointerleave', () => glow.classList.remove('on'))
  reduced.addEventListener('change', () => { if (reduced.matches) glow.remove() })
}
