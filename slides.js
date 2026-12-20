// Animate each illustration once on entry, then leave it still for reading.
function illustrate(slide) {
  if (reduced.matches || !window.gsap) return
  const timeline = gsap.timeline({defaults:{ease:'power3.out'}})
  function animate(selector, props, at) {
    const nodes = slide.querySelectorAll(selector)
    if (nodes.length) timeline.from(nodes, {clearProps:'transform,opacity,strokeDasharray,strokeDashoffset',...props}, at)
  }
  animate('.story > *',{y:25,opacity:0,duration:.72,stagger:.07},.1)
  animate('.grow',{scale:0,rotation:-18,transformOrigin:'center',duration:.95,stagger:{amount:.65}},.12)
  animate('.rise',{y:38,opacity:0,duration:.82,stagger:{amount:.5}},.24)
  animate('.calibration',{scaleX:0,opacity:0,duration:.88},.14)
  animate('.trace',{opacity:0,scale:.05,transformOrigin:'left center',duration:.85,stagger:{amount:.7}},.14)
  animate('.pan',{x:i=>-35*(i+1),duration:3.5,ease:'sine.inOut'},0)
  animate('.board,.bench',{scale:1.12,duration:1.8,ease:'power2.out'},0)
  animate('.sensor-design',{y:-55,rotation:-8,opacity:0,duration:.85},.38)
  animate('.fold-line',{rotation:-24,scale:.35,transformOrigin:'center',opacity:0,duration:1.15,stagger:.036},.1)
  const head = slide.querySelector('.playhead')
  if (head) timeline.fromTo(head,{x:0},{x:532,duration:3.4,ease:'none'},.4)
  if (slide.querySelector('.aperture')) {
    timeline.from(slide.querySelector('.aperture'),{rotation:-115,svgOrigin:'0 0',duration:1.4},.3)
      .to(slide.querySelector('.pupil'),{scale:.16,svgOrigin:'0 0',duration:.26,repeat:1,yoyo:true},1.15)
      .to(slide.querySelector('.flash'),{opacity:.74,duration:.09,repeat:1,yoyo:true},1.37)
  }
  if (slide.querySelector('.cape')) {
    timeline.from(slide.querySelector('.cape'),{x:105,duration:3.6,ease:'sine.inOut'},0)
      .from(slide.querySelector('.sunset'),{y:-52,duration:3.8,ease:'sine.inOut'},0)
      .from(slide.querySelector('.birds'),{x:-110,y:32,duration:4,ease:'none'},0)
      .from(slide.querySelector('.beam'),{scaleX:0,svgOrigin:'438 174',duration:1.3},1.85)
  }
  if (slide.querySelector('.mouse')) {
    const part = selector=>slide.querySelector(selector)
    timeline.from(part('.rodent'),{x:-58,opacity:0,duration:.75},.05)
      .to(part('.mouse-head'),{rotation:-7,svgOrigin:'370 265',duration:.42,repeat:1,yoyo:true,ease:'sine.inOut'},.65)
      .to(part('.mouse-ear'),{rotation:12,svgOrigin:'390 217',duration:.15,repeat:3,yoyo:true},.84)
      .to(part('.whiskers'),{rotation:-8,svgOrigin:'494 272',duration:.12,repeat:7,yoyo:true,ease:'sine.inOut'},.61)
      .to(part('.mouse-eye'),{scaleY:.08,svgOrigin:'448 231',duration:.085,repeat:1,yoyo:true},1.67)
      .to(part('.mouse-tail'),{rotation:-10,svgOrigin:'193 307',duration:.86,repeat:3,yoyo:true,ease:'sine.inOut'},.15)
  }
  if (slide.querySelector('.crab')) {
    timeline.from(slide.querySelector('.crab'),{x:-52,y:35,rotation:-15,svgOrigin:'300 220',opacity:0,duration:1.6},.05)
      .to(slide.querySelector('.telson'),{rotation:9,svgOrigin:'300 306',duration:.68,repeat:3,yoyo:true,ease:'sine.inOut'},.18)
  }
  return timeline
}

for (const deck of document.querySelectorAll('.deck')) {
  const slides = [...deck.querySelectorAll('.slide')]
  const viewport = deck.querySelector('.window')
  const choices = deck.querySelector('.choices')
  const status = deck.querySelector('.sr')
  const names = slides.map(slide=>slide.querySelector('h3').textContent)
  let current = 0, transition, artwork, start
  const tabs = slides.map((slide,i)=>{
    const button = document.createElement('button')
    button.textContent = String(i+1).padStart(2,'0')
    button.setAttribute('aria-label','Show '+names[i])
    button.title = names[i]
    button.onclick = ()=>show(i)
    choices.append(button)
    slide.hidden = i !== 0
    slide.setAttribute('aria-label',(i+1)+' of '+slides.length)
    return button
  })
  tabs[0].setAttribute('aria-current','true')
  deck.classList.add('ready')
  const observer = new IntersectionObserver(entries=>{
    if (entries.some(entry=>entry.isIntersecting)) {
      artwork = illustrate(slides[current])
      observer.disconnect()
    }
  },{rootMargin:'0px 0px -18% 0px'})
  observer.observe(viewport)

  function finish() {
    transition?.progress(1)
    artwork?.progress(1)
  }
  function show(index) {
    const next = (index + slides.length) % slides.length
    if (next === current) return
    observer.disconnect()
    finish()
    const outgoing = slides[current], incoming = slides[next]
    const dir = index > current ? 1 : -1
    tabs[current].removeAttribute('aria-current')
    current = next
    tabs[next].setAttribute('aria-current','true')
    status.textContent = names[next]+' — '+(next+1)+' of '+slides.length
    const oldHeight = outgoing.offsetHeight
    incoming.hidden = false
    outgoing.setAttribute('aria-hidden','true')
    function settle() {
      outgoing.hidden = true
      outgoing.removeAttribute('aria-hidden')
      outgoing.style.cssText = incoming.style.cssText = viewport.style.cssText = ''
      if (oldHeight!==incoming.offsetHeight) requestAnimationFrame(()=>window.ScrollTrigger?.refresh())
    }
    if (reduced.matches || !window.gsap) return settle()
    outgoing.style.position = 'absolute'
    transition = gsap.timeline({defaults:{duration:.78,ease:'power3.inOut'},onComplete:settle})
      .fromTo(viewport,{height:oldHeight},{height:incoming.offsetHeight},0)
      .to(outgoing,{xPercent:-105*dir,opacity:0},0)
      .fromTo(incoming,{xPercent:105*dir},{xPercent:0},0)
    artwork = illustrate(incoming)
  }
  if (deck.closest('#projects')) {
    for (const link of document.querySelectorAll('[data-project]')) {
      link.addEventListener('click',event=>{
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) show(Number(link.dataset.project)-1)
      })
    }
  }
  deck.addEventListener('replay-artwork',()=>{
    observer.disconnect()
    finish()
    artwork = illustrate(slides[current])
  })
  deck.querySelector('.next').onclick = ()=>show(current+1)
  deck.querySelector('.prev').onclick = ()=>show(current-1)
  deck.addEventListener('keydown',e=>{
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      show(current+(e.key === 'ArrowRight'?1:-1))
    }
  })
  viewport.onpointerdown = e=>{
    if (!e.isPrimary || e.button !== 0 || (e.pointerType==='mouse' && !e.target.closest('.plate'))) return
    start = [e.clientX,e.clientY]
    viewport.setPointerCapture(e.pointerId)
  }
  viewport.onpointercancel = ()=>{start=null}
  viewport.onpointerup = e=>{
    if (!start) return
    const dx = e.clientX-start[0], dy = e.clientY-start[1]
    start = null
    if (Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.3) show(current+(dx<0?1:-1))
  }
  reduced.addEventListener('change',finish)
}
requestAnimationFrame(()=>window.ScrollTrigger?.refresh())
