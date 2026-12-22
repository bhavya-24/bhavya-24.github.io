// Particle engine for the hero DNA helix. WebGL2, no libraries.
// Every particle keeps its own position and velocity on the GPU. Each step it is pulled
// towards its moving place on the helix by a spring, stirred by turbulence, pushed by the
// cursor and by clicks, and let go as the page scrolls. The step runs as transform feedback.
function helixEngine(canvas) {
  const gl = canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,
    powerPreference:'high-performance',failIfMajorPerformanceCaveat:true})
  if (!gl) return null

  // Shared by the current and the previous position, so a particle knows how fast its home moves.
  const step = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aVel;
  layout(location=2) in vec4 aHome;   // place along axis, radial offset, depth offset, flow speed
  layout(location=3) in vec4 aProp;   // size, opacity, looseness, seed
  uniform vec4 uNow, uWas;            // travel, twist, turn, time
  uniform vec4 uBox;                  // span, centre line, radius, dt
  uniform vec4 uPointer;              // x, y, strength, reach
  uniform vec2 uPush;                 // cursor velocity
  uniform vec4 uFly;                  // the fly now, and where its wake ends
  uniform vec4 uAir;                  // its heading, strength, reach
  uniform vec3 uShock;                // x, y, age
  uniform float uUnwind, uAge;
  uniform vec2 uField;                // the whole first screen, which the canvas covers
  uniform int uMode;                  // 0 simulate, 1 sit on the helix, 2 scatter
  out vec3 vPos;
  out vec3 vVel;
  vec3 home(vec4 f) {
    float u = fract(aHome.x + f.x + aHome.w*f.w);
    float a = (u-.5)*f.y + f.z, c = cos(a), s = sin(a);
    return vec3(u*uBox.x-12., uBox.y+(aHome.y*c-aHome.z*s)*uBox.z, (aHome.y*s+aHome.z*c)*uBox.z);
  }
  // Divergence-free flow: particles swirl instead of bunching up.
  vec3 flow(vec3 p, float t) {
    return vec3(sin(p.y*1.7+t)+cos(p.z*2.3-t*.7), sin(p.z*1.9+t*.8)+cos(p.x*1.3+t*.6), sin(p.x*1.6-t*.9)+cos(p.y*2.1+t*.5));
  }
  void main() {
    vec3 h = home(uNow);
    float R = uBox.z, dt = uBox.w, seed = aProp.w, loose = aProp.z;
    if (uMode == 1) { vPos = h; vVel = vec3(0); return; }
    if (uMode == 2) {
      vec3 dir = vec3(sin(seed*91.7), sin(seed*47.3+1.), sin(seed*173.1+2.));
      // Start anywhere on the screen, a little past its edges.
      vec2 any = fract(vec2(seed*917.13+aHome.x*131.7, seed*613.71+aHome.y*57.3));
      vPos = vec3((any*1.16-.08)*uField, dir.z*R*1.4);
      vVel = dir.yzx*R*.6;
      return;
    }
    vec3 p = aPos, v = aVel;
    vec3 jump = h-home(uWas), hv = jump/dt;
    bool wrapped = abs(jump.x) > uBox.x*.5;              // its home went round the end of the axis
    if (wrapped) hv = vec3(0);

    // Assembly runs left to right on load. Scrolling releases particles one by one.
    float built = smoothstep(0.,1., (uAge-.4)*1.1 - h.x/uBox.x*.75 - seed*.25);
    float freed = smoothstep(0.,.3, uUnwind-.22-seed*.42);
    float hold = built*(1.-freed);
    if (wrapped && hold > .5) p += jump;                 // go with it, off screen
    // How deep in the fly's wake this particle is. The wake runs back along its path.
    vec2 trail = uFly.zw-uFly.xy, off = p.xy-uFly.xy;
    float along = clamp(dot(off,trail)/max(dot(trail,trail),1.), 0., 1.);
    vec2 gust = off-trail*along;
    float apart = length(gust)+.001, wide = uAir.w*(1.+along*.35);
    float air = exp(-apart*apart/(wide*wide))*(1.-along*.7)*uAir.z*hold;
    float slack = 1.-air*.72*fract(seed*57.3);           // the strand loosens its grip there

    float k = mix(mix(.4,1.5,freed), mix(70.,9.,loose), hold)*slack;
    float drag = mix(1.4, mix(9.,3.2,loose), hold)*mix(1.,slack,.6);
    vec3 f = (h-p)*k + (hv*hold-v)*drag;

    vec3 q = p/R*1.5;
    f += flow(q+seed*loose*3., uNow.w*.9)*R*mix(mix(.55,3.4,loose), 2.6, 1.-hold);
    f.y -= freed*R*(1.6+2.*seed);

    vec2 d = p.xy-uPointer.xy;
    float len = length(d)+.001, near = exp(-len*len/(uPointer.w*uPointer.w))*uPointer.z;
    vec2 n = d/len;
    f.xy += near*(n*R*46. + vec2(-n.y,n.x)*R*16. + uPush*7.);
    f.z += near*R*26.*(seed-.5);

    // The fly nudges the strands apart, its wings shake them, and the air behind it
    // curls outwards on both sides.
    float side = sign(uAir.x*off.y-uAir.y*off.x);
    float beat = sin(uNow.w*46.+seed*6.283)*(1.-along);
    float give = .35+1.3*fract(seed*57.3);               // some particles are carried far, some barely
    f.xy += air*give*(gust/apart*R*13. + uAir.xy*R*(15.-9.*along) + vec2(-uAir.y,uAir.x)*side*R*(3.+11.*along)
      + vec2(cos(seed*40.),sin(seed*40.))*beat*R*30.);
    f += air*flow(q*2.4+seed*5., uNow.w*3.)*R*9.;
    f.z += air*R*(16.*(seed-.5)+14.*beat);

    vec2 e = p.xy-uShock.xy;
    float r = length(e)+.001, ring = (r-uShock.z*R*7.)/(R*.42);
    f.xy += e/r*exp(-ring*ring)*exp(-uShock.z*4.5)*R*(25.+75.*seed);

    v += f*dt;
    float speed = length(v), top = R*9.;
    if (speed > top) v *= top/speed;
    vPos = p+v*dt;
    vVel = v;
  }`
  const none = `#version 300 es
  precision highp float; void main(){}`

  const look = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aVel;
  layout(location=2) in vec4 aHome;
  layout(location=3) in vec4 aProp;
  uniform vec4 uView;                 // width, height, pixel ratio, radius
  uniform float uSide, uScale, uFade, uAxis;
  out vec4 vColor;
  out float vRadius;
  void main() {
    float z = aPos.z/uView.w;
    // Two passes, far half then near half, so the front strand sits on top.
    if ((z < 0.) != (uSide < 0.)) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; vColor = vec4(0); vRadius = 0.; return; }
    float lens = 1.+z*.05;
    vec2 eye = vec2(uView.x*.5,uAxis), at = (aPos.xy-eye)*lens+eye;
    gl_Position = vec4(at.x/uView.x*2.-1., 1.-at.y/uView.y*2., 0., 1.);
    float a = aProp.x*uScale*uView.z*(1.12+clamp(z,-1.6,1.6)*.3);
    vRadius = a;
    gl_PointSize = 2.*a+2.;
    float red = step(0., -aHome.y);
    float heat = smoothstep(.5,4., length(aVel)/uView.w);
    vec3 cool = mix(vec3(.075,.133,.122), vec3(.894,.231,.098), red);
    vec3 hot  = mix(vec3(.16,.47,.40), vec3(1.,.56,.20), red);
    vec3 col = mix(cool, hot, heat*.85);
    col = mix(col, vec3(.86,.89,.84), clamp(-z,0.,1.)*.24);      // air between far strand and eye
    float o = aProp.y*(.8+.24*clamp(z,-1.2,1.2))*min(1.,a*2.)*uFade;
    vColor = vec4(col*o, o);
  }`
  const dot = `#version 300 es
  precision highp float;
  in vec4 vColor;
  in float vRadius;
  out vec4 color;
  void main() {
    float d = length(gl_PointCoord-.5)*(2.*vRadius+2.);
    color = vColor*clamp(vRadius+.5-d, 0., 1.);
  }`

  function program(vertex, fragment, feedback) {
    const p = gl.createProgram()
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source.trim())
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader))
      gl.attachShader(p,shader)
    }
    if (feedback) gl.transformFeedbackVaryings(p,feedback,gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p,gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p))
    const at = {}
    for (let i=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)-1;i>=0;i--) {
      const {name} = gl.getActiveUniform(p,i)
      at[name] = gl.getUniformLocation(p,name)
    }
    return {p,at}
  }

  // Strands, base pairs and loose dust, interleaved at random so that drawing
  // fewer particles thins the whole helix evenly.
  const total = matchMedia('(max-width:700px)').matches ? 30000 : 64000
  const seeds = new Float32Array(total*8)
  let s = 481
  const random = () => (s = s*16807%2147483647)/2147483647
  for (let i=0;i<total;i++) {
    const kind = random(), o = i*8, angle = random()*Math.PI*2, side = random()<.5?-1:1
    let u = random(), y, z, flow = 0, size, alpha, loose
    if (kind < .2) {                                   // base pairs
      u = (Math.floor(random()*71)+.5+(random()-.5)*.26)/71
      y = random()*2-1; z = (random()-.5)*.05
      size = .42+random()*.62; alpha = .62; loose = random()*.12
    } else if (kind < .88) {                           // backbones
      const spread = random()**.5*.16
      y = side+spread*Math.cos(angle); z = spread*Math.sin(angle)
      size = .3+random()**3*1.3; alpha = .92; loose = random()**3*.3
      if (random()<.12) { flow = .006+random()*.014; size += .25 }   // current running along the strand
    } else {                                           // dust shed by the strands
      const spread = .2+random()**2*.5
      y = side+spread*Math.cos(angle); z = spread*Math.sin(angle)
      size = .3+random()**4*1.5; alpha = .42; loose = .55+random()*.45
      flow = (random()-.4)*.012
    }
    seeds.set([u,y,z,flow,size,alpha,loose,random()],o)
  }

  let sim, view, arrays, targets, now, alive, quality, slow, age, was, mode
  function build() {
    sim = program(step,none,['vPos','vVel'])
    view = program(look,dot)
    const fixed = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER,fixed)
    gl.bufferData(gl.ARRAY_BUFFER,seeds,gl.STATIC_DRAW)
    arrays = []; targets = []
    for (let i=0;i<2;i++) {
      const state = gl.createBuffer()
      const array = gl.createVertexArray()
      gl.bindVertexArray(array)
      gl.bindBuffer(gl.ARRAY_BUFFER,state)
      gl.bufferData(gl.ARRAY_BUFFER,total*24,gl.DYNAMIC_COPY)
      gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0)
      gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12)
      gl.bindBuffer(gl.ARRAY_BUFFER,fixed)
      gl.vertexAttribPointer(2,4,gl.FLOAT,false,32,0)
      gl.vertexAttribPointer(3,4,gl.FLOAT,false,32,16)
      for (let j=0;j<4;j++) gl.enableVertexAttribArray(j)
      gl.bindBuffer(gl.ARRAY_BUFFER,null)
      const target = gl.createTransformFeedback()
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,target)
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,state)
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null)
      arrays.push(array); targets.push(target)
    }
    gl.bindVertexArray(null)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    now = 0; age = 0; was = null; mode = 2; alive = true; quality = 1; slow = 0
  }
  build()

  const cursor = {x:0,y:0,vx:0,vy:0,on:0,power:0}
  const shock = {x:0,y:0,age:9}
  const fly = {x:0,y:0,tx:0,ty:0,dx:1,dy:0,size:0,on:0}
  let time = 0

  // Draw one frame. The canvas is w by fieldH; the helix lies in a band of height h that
  // starts at `top`. `still` places every particle on the helix with no motion.
  function draw({w,h,top=0,fieldH=h,dpr,phase,drift,unwind,dt=0,still=false}) {
    if (!alive) return
    const ratio = Math.min(dpr,2)
    const W = Math.round(w*ratio), H = Math.round(fieldH*ratio)
    if (canvas.width!==W || canvas.height!==H) { canvas.width=W; canvas.height=H }
    const R = Math.min(h*.31,w*.15)

    // Thin the helix on a device that cannot hold about 40 frames a second.
    if (dt>26 && dt<70) slow++; else slow = Math.max(0,slow-.5)
    if (slow>45 && quality>.3) { quality*=.7; slow=0 }
    const count = Math.floor(total*quality)

    const seconds = Math.min(.033,Math.max(.001,dt/1000))
    if (!still) { time += seconds; age += seconds; shock.age += seconds }
    cursor.power += (cursor.on-cursor.power)*(1-Math.exp(-seconds*7))
    cursor.vx *= Math.exp(-seconds*8); cursor.vy *= Math.exp(-seconds*8)

    const twist = Math.min(18,Math.max(8,w/h*3.65))*(1-unwind*.36)
    const place = [phase*.075+unwind*.16, twist, -phase*.8+drift+.45-unwind*1.8, time]
    if (!was) was = place

    function advance(kind) {
      gl.useProgram(sim.p)
      gl.uniform4fv(sim.at.uNow,place)
      gl.uniform4fv(sim.at.uWas,was)
      gl.uniform4f(sim.at.uBox,w+24,top+h/2,R,seconds)
      gl.uniform2f(sim.at.uField,w,fieldH)
      gl.uniform4f(sim.at.uPointer,cursor.x,cursor.y,cursor.power,R*.62)
      gl.uniform4f(sim.at.uFly,fly.x,fly.y,fly.tx,fly.ty)
      gl.uniform4f(sim.at.uAir,fly.dx,fly.dy,fly.on,Math.max(fly.size*.72,R*.34))
      gl.uniform2f(sim.at.uPush,cursor.vx,cursor.vy)
      gl.uniform3f(sim.at.uShock,shock.x,shock.y,shock.age)
      gl.uniform1f(sim.at.uUnwind,unwind)
      gl.uniform1f(sim.at.uAge,age)
      gl.uniform1i(sim.at.uMode,kind)
      gl.enable(gl.RASTERIZER_DISCARD)
      gl.bindVertexArray(arrays[now])
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,targets[1-now])
      gl.beginTransformFeedback(gl.POINTS)
      gl.drawArrays(gl.POINTS,0,total)
      gl.endTransformFeedback()
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK,null)
      gl.disable(gl.RASTERIZER_DISCARD)
      now = 1-now
    }
    if (still) { advance(1); mode = 0; age = 9 }
    else {
      if (mode===2) { advance(2); mode = 0 }
      advance(0)
    }
    was = place

    gl.viewport(0,0,W,H)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(view.p)
    gl.uniform4f(view.at.uView,w,fieldH,ratio,R)
    gl.uniform1f(view.at.uAxis,top+h/2)
    gl.uniform1f(view.at.uScale,Math.min(1.25,Math.max(.62,Math.min(R/116,Math.sqrt(w*h/460000))))*(1+(1-quality)*.35))
    gl.uniform1f(view.at.uFade,1-Math.max(0,unwind-.7)*1.6)
    gl.bindVertexArray(arrays[now])
    for (const half of [-1,1]) {
      gl.uniform1f(view.at.uSide,half)
      gl.drawArrays(gl.POINTS,0,count)
    }
    gl.bindVertexArray(null)
  }

  let onRestore = () => {}
  canvas.addEventListener('webglcontextlost',event => { event.preventDefault(); alive = false })
  canvas.addEventListener('webglcontextrestored',() => { build(); onRestore() })

  let seen = 0
  return {
    draw,
    particles:total,
    move(x,y,stamp) {
      const gap = Math.max(8,stamp-seen)/1000
      if (cursor.on && gap<.12) {
        const cap = v => Math.max(-1400,Math.min(1400,v))
        cursor.vx += (cap((x-cursor.x)/gap)-cursor.vx)*.4
        cursor.vy += (cap((y-cursor.y)/gap)-cursor.vy)*.4
      }
      cursor.x = x; cursor.y = y; cursor.on = 1; seen = stamp
    },
    leave() { cursor.on = 0 },
    // Follow the fly: its heading comes from its movement, and the wake's end trails behind it.
    follow(x,y,size,dt) {
      const vx = x-fly.x, vy = y-fly.y, moved = Math.hypot(vx,vy)
      if (!fly.on || moved>240) { fly.tx = x; fly.ty = y }
      else if (moved>.05) {
        const turn = 1-Math.exp(-dt/90)
        fly.dx += (vx/moved-fly.dx)*turn; fly.dy += (vy/moved-fly.dy)*turn
      }
      fly.x = x; fly.y = y; fly.size = size; fly.on = 1
      const lag = 1-Math.exp(-dt/650)
      fly.tx += (x-fly.tx)*lag; fly.ty += (y-fly.ty)*lag
    },
    burst(x,y) { shock.x = x; shock.y = y; shock.age = 0 },
    set onrestore(fn) { onRestore = fn }
  }
}

// The A-T and G-C callouts sit on their own small layer above the particles.
function helixLabels(canvas) {
  const layer = document.createElement('canvas')
  layer.className = 'helix-labels'
  layer.setAttribute('aria-hidden','true')
  canvas.after(layer)
  const ctx = layer.getContext('2d')
  return function draw(width,height) {
    const ratio = Math.min(devicePixelRatio,2)
    layer.width = Math.round(width*ratio); layer.height = Math.round(height*ratio)
    if (width<=700) return layer
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.font = '12px Mono, monospace'
    ctx.lineWidth = .8
    for (const [x,y,side,letters] of [[width*.29,height*.11,1,'A — T'],[width*.8,height*.89,-1,'G — C']]) {
      ctx.strokeStyle = '#74807b'
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+side*36,y); ctx.lineTo(x+side*66,y+side*30); ctx.stroke()
      ctx.fillStyle = '#d94021'
      ctx.beginPath(); ctx.arc(x+side*66,y+side*30,3,0,7); ctx.fill()
      ctx.textAlign = side>0?'right':'left'
      ctx.fillStyle = '#2c3b37'
      ctx.fillText(letters,x-side*9,y+4)
    }
    return layer
  }
}
