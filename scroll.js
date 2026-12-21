// Illustrative circular genome tracks and ribbons, with no sample data.
function genomeRenderer(canvas) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const tau = Math.PI*2
  const ink='#172622', red='#df4025', stone='#b5b4a7', teal='#377c72'
  const colors = [ink,red,ink,teal,ink,stone,red,teal]
  function ease(p,a,b) {
    const v=Math.max(0,Math.min(1,(p-a)/(b-a)))
    return v*v*(3-2*v)
  }
  function arc(r,a,b,weight,color) {
    ctx.beginPath()
    ctx.arc(0,0,r,a,b)
    ctx.lineWidth=weight
    ctx.strokeStyle=color
    ctx.stroke()
  }
  return function draw({p,w,h,scale}) {
    const width=Math.round(w*scale), height=Math.round(h*scale)
    if(canvas.width!==width || canvas.height!==height) {
      canvas.width=width
      canvas.height=height
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    const reveal=ease(p,0,.42), open=ease(p,.58,1)
    const unit=Math.min(w*.405,h*.36)
    const radius=unit+(w*.66-unit)*open
    const turn=p*1.52+(1-reveal)*-1.4
    ctx.clearRect(0,0,w,h)
    if(p>=.98) return
    ctx.save()
    ctx.translate(w/2,h/2)
    ctx.rotate(turn)
    ctx.globalAlpha=(1-.42*open)*(1-ease(p,.78,.98))
    // Chromosome bands fan into position from alternating directions.
    for(let i=0;i<24;i++) {
      const a=tau*i/24
      const start=a+(1-reveal)*(i%2 ? .72 : -.72)
      const r=radius+unit*(1-reveal)*(.15+.32*Math.sin(i*5))
      arc(r,start,start+.235,.072*unit,colors[i%8])
      arc(r-.067*unit,start,start+.235,.012*unit,ink)
      for(let k=0;k<8;k++) {
        const b=start+k*.031
        const offset=.125+.034*Math.cos(i*4.3+k*2.7+p*4)
        arc(r-unit*offset,b,b+.024,unit*(.03+.039*(1+Math.sin(i+3*k))),colors[(i+k)%8])
      }
    }
    // Calibration marks orbit independently of the bands.
    ctx.rotate(-p*2.45)
    // Stroke all marks of the same weight together.
    ctx.strokeStyle=ink
    for(const length of [.07,.042,.018]) {
      ctx.beginPath()
      for(let i=0;i<180;i++) {
        if((i%15===0 ? .07 : i%5===0 ? .042 : .018)!==length) continue
        const a=tau*i/180, r=radius+unit*(.064+length/2)
        ctx.moveTo(r*Math.cos(a),r*Math.sin(a))
        ctx.arc(0,0,r,a,a+.003)
      }
      ctx.lineWidth=length*unit
      ctx.stroke()
    }
    ctx.rotate(p*2.45)
    const connect=ease(p,.14,.51)*(1-ease(p,.55,.75))
    if (connect>0) {
      const inner=radius-unit*.235
      for(let i=0;i<23;i++) {
        const a=tau*(i+.35)/24
        const b=a+(.42+.27*Math.sin(i*4.82))*tau
        const band=.024+.082*(.5+.5*Math.sin(i*3.84))
        const point=(angle)=>[inner*Math.cos(angle),inner*Math.sin(angle)]
        const bend=inner*(1-connect)*.62
        ctx.beginPath()
        ctx.moveTo(...point(a))
        ctx.bezierCurveTo(bend,0,0,bend,...point(b))
        ctx.arc(0,0,inner,b,b+band)
        ctx.bezierCurveTo(0,bend,bend,0,...point(a+band))
        ctx.closePath()
        ctx.globalAlpha=connect*.52
        ctx.fillStyle=colors[i%8]
        ctx.fill()
        ctx.strokeStyle=colors[i%8]
        ctx.lineWidth=.8
        ctx.stroke()
      }
    }
    ctx.restore()
  }
}

function genomeWorker() {
  let paint
  self.onmessage=({data})=>{
    if(data.canvas) paint=genomeRenderer(data.canvas)
    else {
      paint(data)
      self.postMessage(null)
    }
  }
}

function genomeArt() {
  const frame=document.querySelector('.genome-frame')
  let canvas=frame.querySelector('canvas')
  const state={p:0}
  let w,h,scale,worker,paint,busy=false,pending=false,transferred=false
  // Keep just the latest scroll position, even on a fast direction change.
  function draw() {
    if(!w || !h) return
    if(busy) { pending=true; return }
    pending=false
    const data={p:state.p,w,h,scale}
    if(worker) {
      busy=true
      worker.postMessage(data)
    } else paint(data)
  }
  function release() {
    worker?.terminate()
    worker=null
    if(transferred) {
      const fresh=canvas.cloneNode(false)
      canvas.replaceWith(fresh)
      canvas=fresh
      transferred=false
    }
  }
  function fallback() {
    release()
    busy=false
    paint=genomeRenderer(canvas)
    draw()
  }
  if(window.Worker && canvas.transferControlToOffscreen) {
    const source=genomeRenderer.toString()+'\n('+genomeWorker.toString()+')()'
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
    try {
      worker=new Worker(url,{name:'Genome tracks'})
      worker.onerror=fallback
      worker.onmessage=()=>{
        busy=false
        if(pending) draw()
      }
      const surface=canvas.transferControlToOffscreen()
      transferred=true
      worker.postMessage({canvas:surface},[surface])
    } catch {
      fallback()
    } finally {
      URL.revokeObjectURL(url)
    }
  } else fallback()
  function fit() {
    const width=frame.clientWidth, height=frame.clientHeight
    const ratio=Math.min(devicePixelRatio,2,Math.sqrt(1500000/(width*height)))
    if(width===w && height===h && ratio===scale) return
    w=width
    h=height
    scale=ratio
    draw()
  }
  fit()
  const observer=new ResizeObserver(fit)
  observer.observe(frame)
  gsap.timeline({scrollTrigger:{
    trigger:'.project-map',start:'top 83%',
    end:()=> 'bottom '+(frame.offsetHeight+parseFloat(getComputedStyle(frame).top))+'px',
    scrub:true
  }})
    .to(state,{p:1,duration:1,ease:'none',onUpdate:draw},0)
    .from('#projects h2',{opacity:0,scale:.68,yPercent:-28,duration:.27,ease:'power2.out'},.71)
    .from('#projects>.label',{opacity:0,y:15,duration:.19},.81)
  return ()=>{observer.disconnect();release()}
}


// Interpolate each printed bar between a row, a travelling wave and a radial fan.
// The lens is the origin, so the final push through the aperture stays centred.
function cameraPop(ctx, progress, unit, cx, cy, reach, ramp) {
  if (progress <= .45 || progress >= .935) return
  const enter = ramp(progress,.45,.625)
  const settle = ramp(progress,.625,.69)
  const press = ramp(progress,.685,.722)-ramp(progress,.722,.762)
  const snap = ramp(progress,.685,.742)
  const shutter = snap-ramp(progress,.742,.808)
  const push = ramp(progress,.78,.934)
  const size = unit/780*(1.11*enter-.11*settle-.045*press) + push**2*reach/57
  const ink='#13221f', paper='#f3f2ea', silver='#cecfc4', orange='#ef502b'
  function box(x,y,w,h,r,color) {
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.roundRect(x,y,w,h,r)
    ctx.fill()
  }
  function disk(x,y,r,color) {
    ctx.fillStyle=color
    ctx.beginPath()
    ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fill()
  }
  ctx.save()
  ctx.translate(cx,cy+unit*.36*(1-enter))
  ctx.rotate((-32+38*enter-6*settle+2*press)*Math.PI/180)
  ctx.scale(size,size)
  if (size*52<reach) {
    // Shutter button, knurled dial, metal top plate and viewfinder.
    box(-219,-147+press*13,62,29,8,ink)
    box(-214,-143+press*13,52,10,4,orange)
    box(148,-149,69,32,5,ink)
    for(let i=0;i<12;i++) box(153+i*5.3,-146,2,19,1,'#797d73')
    box(-262,-125,524,275,28,ink)
    box(-255,-118,510,262,22,silver)
    box(-255,-63,510,189,8,ink)
    ctx.beginPath()
    ctx.moveTo(-124,-108)
    ctx.lineTo(-77,-176)
    ctx.lineTo(77,-176)
    ctx.lineTo(124,-108)
    ctx.fillStyle=ink
    ctx.fill()
    box(-52,-162,104,36,5,paper)
    box(-46,-156,92,24,3,'#64716b')
    box(-42,-153,55,6,3,'#a5bcb3')
    box(-245,-51,64,169,12,'#26332f')
    for(let i=0;i<17;i++) box(-236,-42+i*9,44,3,1,ink)
    box(164,-108,73,32,5,ink)
    box(170,-103,61,22,2,paper)
    for(let i=0;i<10;i++) box(173+i*6,-102,2,20,0,silver)
    disk(-204,-92,14,orange)
    ctx.fillStyle=ink
    ctx.font='bold 17px Mono,monospace'
    ctx.fillText('BK',-176,-86)
    ctx.fillStyle=paper
    ctx.font='14px Mono,monospace'
    ctx.fillText('35 mm',177,100)
    disk(0,0,157,ink)
    disk(0,0,150,paper)
    disk(0,0,145,ink)
    ctx.save()
    ctx.rotate(enter*.62+snap*.35+push*.6)
    for(let i=0;i<96;i++) {
      box(-1,-139,2,i%8?6:12,0,i%8?'#969588':orange)
      ctx.rotate(Math.PI/48)
    }
    ctx.restore()
    disk(0,0,119,'#7d7d72')
    disk(0,0,116,ink)
    ctx.save()
    ctx.rotate(enter*1.25+snap*.85+push*.72)
    for(let i=0;i<8;i++) {
      ctx.rotate(Math.PI/4)
      ctx.beginPath()
      ctx.arc(0,0,109,-Math.PI/2,-Math.PI/4)
      ctx.lineTo(4+shutter*32,6+shutter*20)
      ctx.lineTo(-24,20)
      ctx.closePath()
      ctx.fillStyle=i%2?orange:'#cb3b20'
      ctx.fill()
      ctx.strokeStyle=ink
      ctx.lineWidth=2
      ctx.stroke()
    }
    ctx.restore()
  }
  disk(0,0,64-56*shutter,ink)
  ctx.globalAlpha=(1-shutter)*(1-ramp(progress,.782,.84))
  disk(-19,-24,11,'#84918a')
  disk(-5,-37,4,paper)
  ctx.globalAlpha=1
  // A brief glint from the flash unit, confined to the camera.
  const burst=ramp(progress,.712,.741)-ramp(progress,.741,.792)
  if (burst>0) {
    ctx.translate(201,-92)
    ctx.scale(burst,burst)
    ctx.beginPath()
    for(let i=0;i<16;i++){
      const r=i%2?20:(i%4?58:103)
      ctx.lineTo(r*Math.cos(i*Math.PI/8),r*Math.sin(i*Math.PI/8))
    }
    ctx.closePath()
    ctx.fillStyle=paper
    ctx.fill()
  }
  ctx.restore()
}


function sequenceArt(stage=document.querySelector('.interlude .stage'),manual=false) {
  const canvas = stage.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const type = stage.querySelector('.type-pair')
  const caption = stage.querySelector('.caption')
  const palette = ['#10201c','#e94728','#10201c','#d0ccbd','#10201c','#e94728']
  const blend = (a,b,t)=>a+(b-a)*t
  function ramp(t,from,to) {
    const k = Math.max(0,Math.min(1,(t-from)/(to-from)))
    return k*k*(3-2*k)
  }
  let w,h,last = 0
  const section=document.querySelector('#creative')
  const heading=section.querySelector('h2')
  const label=section.querySelector('.label')
  const words=[...heading.children]
  const layout={release:0}
  let origins=[]
  // On scroll the real section heading starts inside the lens. Only timed
  // playback needs its own title because it covers the whole page.
  function measureTitle() {
    const textSize=parseFloat(getComputedStyle(heading).fontSize)
    const scale=Math.min(w*.12,h*.23)/textSize
    origins=words.map((word,i)=>({
      x:w/2-heading.offsetLeft-word.offsetLeft-word.offsetWidth/2,
      y:-h/2-heading.offsetTop-word.offsetTop-word.offsetHeight/2,
      row:(i ? 1 : -1)*textSize*.46,
      scale
    }))
  }
  function placeTitle() {
    const arrival=ramp(last,.865,.99)
    // Move the words apart horizontally before bringing them onto one line.
    const remaining=1-ramp(layout.release,0,.7)
    const stack=1-ramp(layout.release,.64,1)
    heading.style.opacity=Math.max(arrival,layout.release)
    label.style.opacity=ramp(layout.release,.72,1)
    words.forEach((word,i)=>{
      const origin=origins[i]
      const x=(origin.x+(i?1:-1)*w*.26*(1-arrival))*remaining
      const scale=1+(origin.scale-1)*remaining
      const y=origin.y*(1-layout.release)+origin.row*scale*stack
      word.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')'
    })
    words[1].style.color='rgb(255,'+Math.round(247-158*remaining)+','+Math.round(241-185*remaining)+')'
  }
  function draw(p) {
    last=p
    const progress=p
    p=Math.min(1,p*1.32)
    const count = w<650 ? 48 : 92
    const pitch = w/count
    const unit = Math.min(w,h*.84)
    const amplitude = unit*.19
    const fold = ramp(p,.26,.68)
    const close = ramp(p,.69,.99)
    const wave = ramp(p,0,.25)*(1-fold)
    const radius = unit*(.26-.12*close)
    const cx=w/2, cy=h*.49
    const sweep = p*4.5
    ctx.clearRect(0,0,w,h)
    caption.style.setProperty('--position',progress)
    caption.style.opacity=1-ramp(p,.71,.84)
    if (manual) {
      const arrival=ramp(progress,.865,.99)
      type.style.opacity=arrival
      type.firstElementChild.style.transform='translateX('+(-38*(1-arrival))+'%)'
      type.lastElementChild.style.transform='translateX('+(38*(1-arrival))+'%)'
    } else placeTitle()

    for (let i=0;i<count;i++) {
      const u=(i+.5)/count
      const theta = (u-.5)*Math.PI*2+sweep
      const beat = u*10-p*13
      const x = blend(w*u,cx+radius*Math.sin(theta),fold)
      const y = cy+wave*amplitude*Math.sin(beat)-fold*radius*Math.cos(theta)
      const length = unit*blend(.05+.12*Math.abs(Math.sin(i*15.47))+
        wave*(.19+.09*Math.cos(beat*2)),.37+.09*Math.sin(5*theta-sweep*3),fold)
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(wave*.58*Math.cos(beat)+fold*(theta+.73+close*1.4))
      ctx.fillStyle=palette[i%palette.length]
      const thickness=blend(pitch*.69,unit*1.45/count,fold)
      ctx.fillRect(-thickness/2,-length/2,thickness,length)
      ctx.restore()
    }
    const reach=Math.hypot(cx,h-cy)*1.025
    ctx.fillStyle=progress>=.935?'#13221f':'#eb4626'
    ctx.beginPath()
    ctx.arc(cx,cy,ramp(progress,.46,.71)*reach,0,Math.PI*2)
    ctx.fill()
    cameraPop(ctx,progress,unit,cx,cy,reach,ramp)
  }
  function fit() {
    w=stage.clientWidth
    h=stage.clientHeight
    const ratio = Math.min(devicePixelRatio,2,Math.sqrt(1800000/(w*h)))
    canvas.width=w*ratio
    canvas.height=h*ratio
    ctx.setTransform(ratio,0,0,ratio,0,0)
    if (!manual) measureTitle()
    draw(last)
  }
  fit()
  const observer=new ResizeObserver(fit)
  observer.observe(stage)
  if (manual) return {draw,dispose:()=>observer.disconnect()}
  observer.observe(heading)
  const state={progress:0}
  const releasePoint=()=>stage.offsetHeight+parseFloat(getComputedStyle(stage).top)
  gsap.to(state,{progress:1,ease:'none',onUpdate:()=>draw(state.progress),
    scrollTrigger:{id:'creative-art',trigger:'.interlude',start:'top 54%',
      end:()=> 'bottom '+releasePoint()+'px',scrub:.14}})
  ScrollTrigger.create({trigger:section,start:()=> 'top '+releasePoint()+'px',
    end:()=> 'top '+Math.max(0,releasePoint()-h/2-heading.offsetTop-heading.offsetHeight/2)+'px',
    onUpdate:self=>{layout.release=self.progress;placeTitle()},
    onRefresh:self=>{layout.release=self.progress;measureTitle();placeTitle()}})
  return ()=>{
    observer.disconnect()
    for(const word of words) word.removeAttribute('style')
    heading.style.removeProperty('opacity')
    label.style.removeProperty('opacity')
  }
}

// Replay uses the same artwork on a timed clock, independent of scroll speed.
function creativeNavigation() {
  const link=document.querySelector('nav a[href="#creative"]')
  const section=document.querySelector('#creative')
  const button=section.querySelector('.replay')
  const deck=section.querySelector('.deck')
  let stop
  function play(event) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    const nav=event.currentTarget===link
    if (nav && reduced.matches) return
    stop?.()
    const stage=document.querySelector('.interlude .stage').cloneNode(true)
    stage.classList.add('playback')
    stage.setAttribute('aria-hidden','true')
    stage.querySelector('.type-pair').removeAttribute('style')
    document.body.append(stage)
    const art=sequenceArt(stage,true)
    const state={p:0}
    const controller=new AbortController()
    const timeline=gsap.timeline()
    function finish(completed) {
      controller.abort()
      timeline.kill()
      art.dispose()
      stage.remove()
      stop=null
      if (completed) {
        if (nav) button.focus({preventScroll:true})
      }
    }
    stop=()=>finish(false)
    for (const name of ['wheel','touchstart','pointerdown','keydown']) {
      window.addEventListener(name,stop,{signal:controller.signal,capture:true,passive:true})
    }
    reduced.addEventListener('change',stop,{signal:controller.signal})
    timeline.from(stage,{opacity:0,duration:.18})
      .to(state,{p:1,duration:4.1,ease:'power1.inOut',onUpdate:()=>art.draw(state.p)},0)
      .call(()=>deck.dispatchEvent(new Event('replay-artwork')),[],4.55)
      .to(stage.querySelector('.type-pair'),{opacity:0,duration:.25},4.34)
      .to(stage,{opacity:0,duration:.52,ease:'sine.inOut',onComplete:()=>finish(true)},4.64)
  }
  if (link) link.addEventListener('click',play)
  button.addEventListener('click',play)
  if (location.hash==='#creative' && !reduced.matches) {
    window.addEventListener('load',()=>{
      if (location.hash==='#creative' && !stop && !reduced.matches) button.click()
    },{once:true})
  }
}

// Keep each heading's original semantic text and italic styling.
// Keep the static SVG for reduced motion. Animate the same geometry
// on one small surface so scrolling never needs to repaint 36 SVG transforms.
function medalArt() {
  const badge=document.querySelector('.medal')
  const svg=badge.querySelector('svg')
  const surface=document.createElement('canvas')
  surface.width=surface.height=Math.min(960,Math.ceil(badge.clientWidth*devicePixelRatio))
  surface.style.cssText='position:static;display:block;height:auto'
  const ctx=surface.getContext('2d',{willReadFrequently:true})
  const star=new Path2D(svg.querySelector('.medal-star path').getAttribute('d'))
  const rays=[...svg.querySelectorAll('.medal-ray')].map(el=>({
    length:parseFloat(el.getAttribute('d').split('V')[1])-16,
    width:Number(el.getAttribute('stroke-width'))
  }))
  const red=svg.getAttribute('stroke')
  const state={time:0}
  svg.style.display='none'
  badge.append(surface)
  const scale=surface.width/300
  ctx.setTransform(scale,0,0,scale,150*scale,150*scale)
  function ease(t) {
    return 1-(1-Math.max(0,Math.min(1,t)))**2
  }
  function draw() {
    ctx.clearRect(-150,-150,300,300)
    ctx.save()
    ctx.fillStyle=red
    rays.forEach(({length,width},i)=>{
      const extent=ease((state.time-i*.018)/.36)
      if(extent>0) ctx.fillRect(-width/2,-134+length*(1-extent),width,length*extent)
      ctx.rotate(2*Math.PI/rays.length)
    })
    ctx.restore()
    ctx.strokeStyle='#13221f'
    ctx.lineWidth=2
    ctx.beginPath()
    ctx.arc(0,0,81,0,2*Math.PI*ease(state.time/.9))
    ctx.stroke()
    const pop=ease((state.time-.22)/.7)
    if(!pop) return
    ctx.save()
    ctx.rotate((pop-1)*110*Math.PI/180)
    ctx.scale(pop,pop)
    ctx.translate(-150,-150)
    ctx.fillStyle=red
    ctx.fill(star)
    ctx.restore()
  }
  gsap.to(state,{time:1,ease:'none',onUpdate:draw,
    scrollTrigger:{trigger:badge,start:'top 95%',end:'top 50%',scrub:.3}})
  gsap.to(surface,{rotation:100,ease:'none',scrollTrigger:{
    trigger:'#achievements',start:'top bottom',end:'bottom top',scrub:.35}})
  return ()=>{surface.remove();svg.style.removeProperty('display')}
}

function splitTitle(title) {
  const walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT)
  const nodes=[]
  while(walker.nextNode()) nodes.push(walker.currentNode)
  const label=title.innerText.replace(/\s+/g,' ')
  title.setAttribute('aria-label',label)
  for (const node of nodes) {
    const fragment = document.createDocumentFragment()
    for (const word of node.data.split(/(\s+)/)) {
      if (!word.trim()) {fragment.append(word);continue}
      const box=document.createElement('span')
      box.className='word'
      box.ariaHidden='true'
      for (const glyph of word) {
        const letter=document.createElement('span')
        letter.className='letter'
        letter.textContent=glyph
        box.append(letter)
      }
      fragment.append(box)
    }
    node.replaceWith(fragment)
  }
}

if (window.gsap && window.ScrollTrigger) {
  ScrollTrigger.config({ignoreMobileResize:true})
  creativeNavigation()
  for (const group of document.querySelectorAll('.honour-list details')) {
    group.addEventListener('toggle',()=>{
      if(group.open && !reduced.matches) {
        gsap.fromTo(group.querySelectorAll('.honour'),{y:16,opacity:0},
          {y:0,opacity:1,duration:.5,stagger:.055,overwrite:true,clearProps:'transform,opacity'})
      }
      requestAnimationFrame(()=>ScrollTrigger.refresh())
    })
  }
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)',()=>{
    document.body.classList.add('choreography')
    // Advance wheel easing before GSAP samples the scroll position.
    // Keep touch gestures, keyboard input and browser history native.
    const wheel = window.Lenis ? new Lenis({lerp:.095,syncTouch:false}) : null
    const tick = time=>wheel.raf(time*1000)
    if (wheel) {
      wheel.on('scroll',ScrollTrigger.update)
      gsap.ticker.add(tick,false,true)
    }
    gsap.from('.work-copy',{y:22,opacity:0,ease:'power1.out',
      scrollTrigger:{trigger:'#work',start:'top 96%',end:'top 62%',scrub:.12}})
    const families=document.querySelectorAll('.family-link')
    const generations=document.querySelectorAll('.generation')
    gsap.timeline({scrollTrigger:{trigger:'.pedigree',start:'top 96%',end:'center 64%',scrub:.22}})
      .from(generations[0],{opacity:0,y:-14,duration:.35})
      .from([...families].slice(0,4),{strokeDashoffset:1,duration:.5,ease:'none'})
      .from(generations[1],{opacity:0,y:-14,duration:.35})
      .from([...families].slice(4),{strokeDashoffset:1,duration:.5,ease:'none'})
      .from(generations[2],{opacity:0,scale:.7,transformOrigin:'center',duration:.45})
      .from('.pedigree figcaption',{opacity:0,duration:.2})
    const disposeGenome=genomeArt()
    const dispose=sequenceArt()
    const originals=new Map()
    for (const title of document.querySelectorAll('main h2')) {
      if (title.closest('#projects,#creative,#work')) continue
      originals.set(title,title.innerHTML)
      splitTitle(title)
      gsap.from(title.querySelectorAll('.letter'),{
        yPercent:58,rotationX:-56,rotationZ:4,opacity:0,transformOrigin:'0 100%',
        stagger:{amount:.65},ease:'power2.out',duration:.85,
        scrollTrigger:{trigger:title,start:'top 98%',end:'top 65%',scrub:.13}
      })
    }
    for (const deck of document.querySelectorAll('.deck')) {
      const right = deck.closest('#creative')
      gsap.from(deck.querySelector('.window'),{
        opacity:.08,y:22,
        xPercent:right?5:-5,ease:'power1.out',immediateRender:true,
        scrollTrigger:{trigger:deck,start:'top 97%',end:'top 69%',scrub:.14}
      })
    }
    for (const cell of document.querySelectorAll('.skill-cell')) {
      gsap.from(cell,{rotationX:-48,opacity:.1,ease:'power2.out',
        scrollTrigger:{trigger:cell,start:'top 96%',end:'top 76%',scrub:.16}})
    }
    for (const column of document.querySelectorAll('.cv-col')) {
      gsap.to(column,{'--elapsed':1,ease:'none',
        scrollTrigger:{trigger:column,start:'top 85%',end:'bottom 65%',scrub:.2}})
      for (const item of column.querySelectorAll('.cv-item')) {
        gsap.from(item.children,{x:26,opacity:.08,stagger:.14,
          scrollTrigger:{trigger:item,start:'top 90%',end:'top 76%',scrub:.13}})
      }
    }
    const disposeMedal=medalArt()
    for(const item of document.querySelectorAll('.honour-list details')){
      gsap.from(item,{opacity:0,y:22,duration:.58,scrollTrigger:{trigger:item,start:'top 96%',once:true}})
    }
    for (const pub of document.querySelectorAll('.pub')) {
      gsap.timeline({scrollTrigger:{trigger:pub,start:'top 98%',end:'top 77%',scrub:.13}})
        .to(pub,{'--rule':1,duration:.65})
        .from(pub.children,{y:33,opacity:0,stagger:.11,duration:.6},.12)
    }
    gsap.timeline({scrollTrigger:{trigger:'footer',start:'top bottom',end:'bottom bottom',scrub:.2}})
      .fromTo('footer',{'--iris':'0%'},{'--iris':'150%',ease:'power2.out',duration:1})
      .from('footer h2',{xPercent:-35,opacity:0,duration:.55},.21)
      .from('footer .email,footer .end,footer .label',{y:28,opacity:0,duration:.42,stagger:.06},.4)
    ScrollTrigger.sort()
    document.fonts.ready.then(()=>ScrollTrigger.refresh())
    return ()=>{
      if (wheel) {
        gsap.ticker.remove(tick)
        wheel.destroy()
      }
      disposeMedal()
      disposeGenome()
      dispose()
      document.body.classList.remove('choreography')
      originals.forEach((markup,title)=>{
        title.innerHTML=markup
        title.removeAttribute('aria-label')
      })
    }
  })
}
