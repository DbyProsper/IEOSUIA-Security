// Original night city illustration, drawn once at each viewport size on two depth planes.
(()=>{
  const byId=id=>document.getElementById(id);
  const hero=document.querySelector('.hero'),sky=byId('sky'),city=byId('city'),canvas=byId('shield');
  const ctx=canvas.getContext('2d'),tau=Math.PI*2;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let paused=reduced.matches,visible=true,drag,angle=-.32,tilt=.07,speed=0,frame=0,last=0,t=0;
  function skyline(layer,near){
    const w=layer.width=1800,h=layer.height=Math.round(1800*hero.clientHeight/hero.clientWidth);
    const c=layer.getContext('2d');
    let seed=near?53:112;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    function glow(x,y,r,color){
      const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;
      c.fillRect(x-r,y-r,2*r,2*r);
    }
    if(!near){
      glow(w*.74,h*.75,w*.43,'#51d6a484');
      for(let i=0;i<460;i++){
        const x=random()*w,y=random()*h;
        c.fillStyle='#bcffe484';c.fillRect(x,y,1.3,1.3);
        if(i%24===0) glow(x,y,7,'#b4ff91cc');
      }
    }
    // Distant towers, window grids, antennae and rooftop warning lights.
    const unit=Math.min(h/850,1.9);
    for(let x=0;x<w;){
      const width=(near?50:22)+random()*(near?104:56);
      const edge=Math.max(0,Math.abs(x/w-.735)-.1);
      const top=h-((near?36:135)+random()**2*(near?180:230)+edge*470)*unit;
      const split=x+width*.28;
      c.fillStyle=near?'#061916':'#10483f';c.fillRect(x,top,width,h-top);
      c.fillStyle=near?'#0c2822':'#16544b';c.fillRect(x,top,width*.28,h-top);
      c.fillRect(x+9,top-7,width*.4,7);
      if(random()>.65){
        c.fillRect(split,top-39,2,40);glow(split,top-39,9,'#ddff9e');
      }
      const stride=near?10:6;
      for(let y=top+6;y<h;y+=stride){
        const lit=random();
        for(let j=x+3;j<x+width-stride;j+=stride){
          if(random()>.62*lit)continue;
          c.globalAlpha=random()*.62;
          c.fillStyle=random()>.83?'#ffe199':'#8efed7';
          c.fillRect(j,y,stride*.55,stride*.36);
        }
      }
      c.globalAlpha=1;x+=width+random()*7;
    }
    if(near){
      for(let i=0;i<44;i++){
        c.lineWidth=random()*2+.4;c.strokeStyle=i%7?'#52edb850':'#f8ff9d99';
        c.beginPath();c.moveTo(730+i*12,h);c.bezierCurveTo(1200,h-90,1690,h-55,1840,h-180+i*2);c.stroke();
      }
    }
  }
  function resize(){
    skyline(sky,false);skyline(city,true);
    canvas.width=canvas.height=Math.min(1450,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2)));
    draw();parallax();
  }
  function parallax(){
    const offset=paused?0:Math.min(scrollY,hero.offsetHeight);
    sky.style.transform='translateY('+offset*.31+'px)';
    city.style.transform='translateY('+offset*.1+'px)';
  }
  // A symmetric curved shield outline with separate metal, enamel and luminous bevels.
  const half=[[0,-165],[23,-153],[52,-141],[87,-130],[125,-121],[141,-117],[141,-28]];
  for(let i=1;i<=22;i++){
    const u=i/22;
    half.push([141*(1-u*u),-28+270*u-64*u*u]);
  }
  const contour=half.concat(half.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
  // Ease toward the pointer separately from the spin so dragging stays precise.
  let x=0,y=0,aimX=0,aimY=0;
  function center(){aimX=aimY=0}
  function draw(){
    const s=canvas.width/530;
    ctx.setTransform(s,0,0,s,canvas.width/2,canvas.height/2);
    ctx.clearRect(-265,-265,530,530);
    ctx.save();
    ctx.translate(x,y);
    const yaw=angle+(paused||drag?0:.14*Math.sin(t*.72));
    const pitch=tilt+(paused||drag?0:.04*Math.cos(t*.84));
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
    const float=paused?0:7*Math.sin(t*1.65);
    function project([x,y,z]){
      const depth=z*cy-x*sy,k=800/(800-depth*cx-y*sx);
      return [(x*cy+z*sy)*k,(y*cx-depth*sx)*k+float-10];
    }
    function polygon(points,fill,stroke,line=1){
      ctx.beginPath();
      for(const v of points)ctx.lineTo(...project(v));
      ctx.closePath();
      if(fill){ctx.fillStyle=fill;ctx.fill()}
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke()}
    }
    function gradient(colors,offset=0,reverse=false){
      const g=ctx.createLinearGradient(-125+offset,reverse?130:-150,125+offset,reverse?-150:150);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
    }
    function ring(size,z){return contour.map(([x,y])=>[x*size,y*size,z])}
    function sides(a,b,material){
      const faces=a.map((p,i)=>{
        const j=(i+1)%a.length;
        return [p,a[j],b[j],b[i]];
      });
      const depth=face=>face.reduce((sum,[x,y,z])=>sum+(z*cy-x*sy)*cx+y*sx,0);
      for(const face of faces.sort((f,g)=>depth(f)-depth(g)))polygon(face,material,material,.65);
    }
    const shift=sy*100+sx*70;
    const metal=gradient(['#263b36','#ecfff6','#5b9181','#152d2a','#d6fff6','#567d6a','#0d3129','#ebfffc','#75ae92'],shift);
    const rim=gradient(['#fff','#acffc0','#238c6c','#cbff92','#effffc','#527d61'],shift,true);
    const luminous=gradient(['#effff4','#96f797','#eaffa1','#74db86','#f3ffc6'],shift);
    const sign=cy>=0?1:-1;
    const edge=ring(1,15*sign);
    ctx.shadowBlur=22*s;ctx.shadowColor='#65ff934a';polygon(edge,'#09291e');ctx.shadowBlur=0;
    sides(ring(1,-15*sign),edge,metal);
    sides(ring(1,-3),ring(1,3),luminous);
    polygon(edge,metal,'#f0fff7',1);
    const layer=(size,z,fill,stroke,width)=>polygon(ring(size,z*sign),fill,stroke,width);
    layer(.968,20,'#09221b',rim,2);
    layer(.947,22,metal,'#0a2418',3);
    ctx.shadowColor='#95ff80';ctx.shadowBlur=12*s;
    layer(.901,25,'#061912','#ccff98',3);
    ctx.shadowBlur=0;
    layer(.865,26,gradient(['#1d372b','#d2ffe7','#466657','#00130f','#70ae91'],shift,true),rim,1);
    layer(.826,30,gradient(['#0a281f','#3a8b6f','#0a362d','#041d17','#0b4836','#397858'],shift),'#091814',2);
    // Subtle central fold and cut facets on the face.
    polygon([...ring(.825,30).slice(0,half.length),[0,0,36*sign]],'#00191460');
    layer(.78,31,null,'#bcffac66',1);
    for(let i=0;i<2;i++){
      const y=i*55-74;
      const chev=[[-68,y+56],[0,y-3],[68,y+56],[68,y+92],[0,y+35],[-68,y+92]];
      const front=chev.map(([x,v])=>[x,v,48*sign]),base=chev.map(([x,v])=>[x,v,35*sign]);
      ctx.shadowBlur=10*s;ctx.shadowColor='#031e13';polygon(base,'#021812');ctx.shadowBlur=0;
      sides(base,front,metal);
      polygon(front,luminous,'#edffdb',1.4);
      polygon([front[1],front[2],front[3],front[4]],'#00713733');
    }
    ctx.restore();
    ctx.strokeStyle='#bbffac99';ctx.lineWidth=.9;
    for(let i=0;i<3;i++){
      ctx.beginPath();ctx.ellipse(0,205,65+i*26+float,6+i*4,0,0,tau);ctx.stroke();
    }
    const light=ctx.createRadialGradient(0,0,0,0,0,100);
    light.addColorStop(0,'#bbff98');light.addColorStop(1,'transparent');
    ctx.save();ctx.translate(0,205);ctx.scale(1,.14);ctx.fillStyle=light;ctx.fillRect(-100,-100,200,200);ctx.restore();
  }
  function tick(now){
    frame=0;
    if(!visible||document.hidden)return;
    const dt=Math.min((now-last)/1000,.05);
    if(dt>=.03){
      t+=dt;last=now;
      const blend=1-Math.exp(-7*dt);
      x+=(aimX-x)*blend;
      y+=(aimY-y)*blend;
      if(!drag){angle+=speed*dt;speed*=Math.exp(-2.7*dt)}
      draw();
    }
    if(!paused||Math.abs(speed)>.015)frame=requestAnimationFrame(tick);
  }
  function wake(){if(!frame)frame=requestAnimationFrame(tick)}
  function motion(value){
    paused=value;speed=0;
    center();x=y=0;
    document.documentElement.classList.toggle('paused',value);
    const btn=byId('motion');
    btn.title=value?'Resume motion':'Pause motion';btn.setAttribute('aria-label',btn.title);
    btn.textContent=value?'▶':'Ⅱ';draw();parallax();wake();
  }
  byId('motion').onclick=()=>motion(!paused);
  byId('spin').onclick=()=>{if(paused){angle+=Math.PI/4;draw()}else{speed=16;wake()}};
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    drag=e;speed=0;canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!paused && e.pointerType==='mouse'){
      aimX=(e.offsetX/canvas.clientWidth-.5)*36;
      aimY=(e.offsetY/canvas.clientHeight-.5)*28;
    }
    if(!drag||drag.pointerId!==e.pointerId)return;
    const d=(e.clientX-drag.clientX)*7/canvas.clientWidth;
    angle+=d;tilt=Math.max(-.8,Math.min(.8,tilt+(e.clientY-drag.clientY)*.006));
    speed=paused?0:Math.max(-12,Math.min(12,d*1000/Math.max(10,e.timeStamp-drag.timeStamp)));
    drag=e;draw();
  };
  canvas.onpointerleave=center;
  canvas.onlostpointercapture=()=>{drag=null;center();wake()};
  canvas.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;
    e.preventDefault();speed=0;
    if(e.key==='Home'){center();x=y=0;angle=-.32;tilt=.07}
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight')angle+=e.key==='ArrowLeft'?-.28:.28;
    else tilt=Math.max(-.8,Math.min(.8,tilt+(e.key==='ArrowUp'?-.15:.15)));
    draw();
  };
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)wake()}).observe(hero);
  new ResizeObserver(resize).observe(hero);
  document.addEventListener('visibilitychange',wake);
  reduced.onchange=()=>motion(reduced.matches);
  addEventListener('scroll',parallax,{passive:true});
  motion(paused);
})();
