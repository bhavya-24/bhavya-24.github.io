const menu = document.querySelector('#menu')
const links = document.querySelector('#links')
function toggleMenu(open) {
  links.classList.toggle('show', open)
  menu.setAttribute('aria-expanded', String(open))
}
menu.onclick = () => toggleMenu(!links.classList.contains('show'))
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && links.classList.contains('show')) {
    toggleMenu(false)
    menu.focus()
  }
})

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const motion = document.querySelector('#motion')
let paused = reduced.matches, visible = true, frame, last = 0
let width, height, radius, phase = 0, pointer = 0, drift = 0
let unwind = 0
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
  const mobile = innerWidth <= 700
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
    ctx.strokeStyle = '#847f74'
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
    ctx.fillStyle='#45433e'
    ctx.fillText(letters,x-side*9,y+4)
  }
  if (!mobile) {
    annotation(width*.29,height*.11,1,'A — T')
    annotation(width*.8,height*.89,-1,'G — C')
  }
}
function resize() {
  ratio = Math.min(devicePixelRatio,2,Math.sqrt(1550000/Math.max(1,canvas.clientWidth*canvas.clientHeight)))
  width = canvas.clientWidth
  height = canvas.clientHeight
  canvas.width = width*ratio
  canvas.height = height*ratio
  pixels = ctx.createImageData(canvas.width,canvas.height)
  ctx.setTransform(ratio,0,0,ratio,0,0)
  radius = Math.min(height*.31,width*.15)
  render()
}
function loop(time) {
  if (time-last >= 14) {
    phase += Math.min(time-last,70)*.00022
    drift += (pointer-drift)*(1-Math.exp(-(time-last)/240))
    last = time
    render()
  }
  frame = requestAnimationFrame(loop)
}
const home=document.querySelector('#home')
const fly=home.querySelector('.flight')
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
canvas.onpointermove = event => {
  pointer = (event.offsetX/width-.5)*1.3
}
canvas.onpointerleave = () => { pointer = 0 }
new ResizeObserver(resize).observe(canvas)
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  syncMotion()
}).observe(canvas)
syncMotion()

if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger)
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    gsap.timeline({defaults:{duration:.94,ease:'power3.out',clearProps:'transform,opacity'}})
      .from('h1 span',{x:i=>(i?1:-1)*Math.min(innerWidth*.055,85),opacity:0,stagger:.07},.08)
      .from('.copy p,.actions',{y:18,opacity:0,stagger:.09},.28)
    const specimen = document.querySelector('.specimen')
    gsap.timeline({scrollTrigger:{trigger:specimen,start:'top 80%',toggleActions:'restart none restart none'}})
      .from(specimen.querySelector('.insect'),{x:-40,y:42,rotation:-22,opacity:0,duration:1.05,ease:'power2.out'})
      .fromTo(specimen.querySelectorAll('.fly-wing'),{rotation:0},{rotation:-43,svgOrigin:'12 -33',duration:.075,repeat:13,yoyo:true,ease:'sine.inOut'},0)
    gsap.from('.art',{opacity:0,duration:1.1,ease:'power2.out'})
    ScrollTrigger.create({
      trigger:'#home',start:'top top',end:'bottom top',
      onUpdate:self=>{ if (!paused) unwind = self.progress }
    })
    gsap.to('.copy',{yPercent:-8,ease:'none',scrollTrigger:{
      trigger:'#home',start:'top top',end:'bottom top',scrub:true
    }})
    return ()=>{ unwind = 0; render() }
  })
}
