/* 实时光学观察屏：几何来自物理模型，辉光与移动光点仅为视觉辅助。 */
(function (global) {
  'use strict';
  const S = global.SPEC = global.SPEC || {};
  const FONT = '"Segoe UI", "Microsoft YaHei UI", sans-serif';
  const reduced = global.matchMedia('(prefers-reduced-motion: reduce)');
  let current = null, raf = 0, active = true, visible = true, motion = true;
  let lastPaint = 0, observer = null, paints = 0;

  function paint(canvas, view, phase) {
    const prep = S.plot.prepare(canvas), c = prep.ctx;
    const p = view.p, source = view.source;
    const W = 840, H = 340;
    const bg = c.createLinearGradient(0,0,prep.w,prep.h);
    bg.addColorStop(0,'#091321'); bg.addColorStop(.55,'#060c17'); bg.addColorStop(1,'#0d1123');
    c.fillStyle=bg; c.fillRect(0,0,prep.w,prep.h);
    const fit = Math.min(prep.w/W,prep.h/H);
    c.save(); c.translate((prep.w-W*fit)/2,(prep.h-H*fit)/2); c.scale(fit,fit);
    // 屏幕参考网格，不代表测量刻度。
    c.strokeStyle='#57759713'; c.lineWidth=.6;
    for(let xx=20;xx<W;xx+=32) { c.beginPath();c.moveTo(xx,18);c.lineTo(xx,H-34);c.stroke(); }
    for(let yy=24;yy<H-30;yy+=32) { c.beginPath();c.moveTo(20,yy);c.lineTo(W-20,yy);c.stroke(); }
    const th=p.thetaC, L=p.distanceMm;
    const dir={x:Math.cos(th),y:-Math.sin(th)}, perp={x:-Math.sin(th),y:-Math.cos(th)};
    const dc={x:L*dir.x,y:L*dir.y}, half=p.detectorWidthMm/2;
    const ea={x:dc.x-perp.x*half,y:dc.y-perp.y*half}, eb={x:dc.x+perp.x*half,y:dc.y+perp.y*half};
    const minX=-335, maxX=Math.max(330,ea.x+35,eb.x+35);
    const minY=Math.min(-65,ea.y-25,eb.y-25), maxY=80;
    const scale=Math.min((W-90)/(maxX-minX),(H-110)/(maxY-minY));
    const x=v=>45+(v-minX)*scale, y=v=>40+(v-minY)*scale;
    const axis=y(0), gx=x(0), sx=x(-300), slit=x(-220), lens=x(-125);
    function segment(x1,y1,x2,y2,color,width,dash,glow) {
      c.save(); c.strokeStyle=color; c.lineWidth=width||1.5; c.lineCap='round';
      if(dash)c.setLineDash(dash);
      if(glow){c.shadowColor=color;c.shadowBlur=glow;}
      c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();c.restore();
    }
    function label(text,xx,yy,size,align,color) {
      c.fillStyle=color||'#c3d7ea'; c.font=(size||14)+'px '+FONT;
      c.textAlign=align||'center';c.textBaseline='middle';c.fillText(text,xx,yy);
    }
    function dot(xx,yy,color,r) {
      c.save();c.fillStyle=color;c.shadowColor=color;c.shadowBlur=15;
      c.beginPath();c.arc(xx,yy,r||2.7,0,Math.PI*2);c.fill();c.restore();
    }
    function travel(points,t,color) {
      const lengths=[];let total=0;
      for(let i=1;i<points.length;i++){const d=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);lengths.push(d);total+=d;}
      let distance=((t%1)+1)%1*total;
      for(let i=0;i<lengths.length;i++){
        if(distance<=lengths[i]){const f=lengths[i] ? distance/lengths[i] : 0;dot(points[i][0]+(points[i+1][0]-points[i][0])*f,points[i][1]+(points[i+1][1]-points[i][1])*f,color,2.2);return;}
        distance-=lengths[i];
      }
    }
    const halo=c.createRadialGradient(gx,axis,4,gx,axis,190);
    halo.addColorStop(0,'#168ca429');halo.addColorStop(1,'#168ca400');
    c.fillStyle=halo;c.fillRect(gx-190,axis-190,380,380);
    // 光栅位置参考环。
    c.save();c.strokeStyle='#69dce52a';c.setLineDash([3,8]);
    c.beginPath();c.arc(gx,axis,66,0,Math.PI*2);c.stroke();c.restore();
    segment(sx,axis,x(Math.max(300,L)),axis,'#8ba4be55',1,[5,6]);
    c.fillStyle='#e3f8ff0c';c.beginPath();c.moveTo(slit,axis);c.lineTo(lens,axis-13);c.lineTo(gx,axis-13);c.lineTo(gx,axis+13);c.lineTo(lens,axis+13);c.closePath();c.fill();
    segment(sx+14,axis,slit,axis,'#ddf8ff',2.3,null,14);
    [-12,0,12].forEach(v=>{segment(slit,axis,lens,axis+v,'#b4e9ff85',1.2);segment(lens,axis+v,gx,axis+v,'#b4e9ff85',1.2,null,6);});
    let lams;
    if(source.kind==='line'||source.id==='custom')lams=source.lines.slice().sort((a,b)=>b.I-a.I).slice(0,7).map(l=>l.nm);
    else lams=[420,470,520,570,620,680,730];
    const hits=[];
    lams.forEach(nm=>{
      const pos=S.physics.yForLambda(p,nm,1);if(pos==null||Math.abs(pos)>half)return;
      const hx=x(dc.x+perp.x*pos), hy=y(dc.y+perp.y*pos), rgb=S.sources.wavelengthToRGB(nm);
      const color='rgb('+rgb.r+','+rgb.g+','+rgb.b+')';
      c.save();c.globalAlpha=.045;c.fillStyle=color;c.beginPath();c.moveTo(gx,axis-3);c.lineTo(hx,hy-5);c.lineTo(hx,hy+5);c.lineTo(gx,axis+3);c.closePath();c.fill();c.restore();
      segment(gx,axis,hx,hy,color,2,null,16);
      hits.push({x:hx,y:hy,nm:nm,color:color});
    });
    // 元件的金属、玻璃外观为示意。
    const metal=c.createLinearGradient(0,axis-32,0,axis+32);
    metal.addColorStop(0,'#7c91a7');metal.addColorStop(.2,'#30445d');metal.addColorStop(.8,'#17273c');metal.addColorStop(1,'#4a6077');
    c.fillStyle=metal;c.strokeStyle='#839db7';c.lineWidth=1.2;
    c.beginPath();c.roundRect(sx-24,axis-30,48,60,8);c.fill();c.stroke();
    const glow=c.createRadialGradient(sx,axis,1,sx,axis,36);
    glow.addColorStop(0,'#fff8dfff');glow.addColorStop(.25,'#fff1bc80');glow.addColorStop(1,'#fff1bc00');
    c.fillStyle=glow;c.beginPath();c.arc(sx,axis,36,0,Math.PI*2);c.fill();dot(sx,axis,'#fff1cc',5);
    const gap=Math.max(2,Math.min(8,p.slitWidthMm*9));
    c.fillStyle=metal;c.fillRect(slit-8-gap/2,axis-34,8,68);c.fillRect(slit+gap/2,axis-34,8,68);
    segment(slit-7-gap/2,axis-34,slit-7-gap/2,axis+34,'#a8c2d8',1);
    c.save();c.fillStyle='#5adbe820';c.strokeStyle='#91efff';c.lineWidth=1.8;c.shadowColor='#60dfea';c.shadowBlur=12;
    c.beginPath();c.ellipse(lens,axis,9,42,0,0,Math.PI*2);c.fill();c.stroke();c.restore();
    c.fillStyle='#5fbfd538';c.strokeStyle='#96f2ff';c.fillRect(gx-8,axis-51,16,102);c.strokeRect(gx-8,axis-51,16,102);
    for(let yy=-45;yy<=45;yy+=6)segment(gx-7,axis+yy,gx+7,axis+yy-4,'#90e5f3',1);
    segment(x(ea.x),y(ea.y),x(eb.x),y(eb.y),'#31425d',15);
    segment(x(ea.x),y(ea.y),x(eb.x),y(eb.y),'#afdcf3',2,null,7);
    hits.forEach(ht=>dot(ht.x,ht.y,ht.color,3.5));
    if(phase!=null)hits.forEach((ht,i)=>{
      const path=[[sx+14,axis],[slit,axis],[lens,axis],[gx,axis],[ht.x,ht.y]];
      travel(path,phase+i*.17,ht.color);travel(path,phase+i*.17+.5,ht.color);
    });
    c.strokeStyle='#8fbada88';c.lineWidth=1;c.beginPath();c.arc(gx,axis,34,-th,0);c.stroke();
    label('θc '+(th*180/Math.PI).toFixed(1)+'°',gx+77,axis+18,12);
    label('0 级',x(Math.max(300,L)),axis+17,12);
    label('光源',sx,axis+62);label('入射狭缝',slit,axis+62);label('准直镜',lens,axis+62);label('衍射光栅',gx,axis+78);
    label('探测器 · +1 级',x(dc.x),Math.max(22,Math.min(y(ea.y),y(eb.y))-22),14);
    label('L = '+p.distanceMm+' mm',gx+(x(dc.x)-gx)*.54,axis+(y(dc.y)-axis)*.54-23,12);
    hits.sort((a,b)=>a.y-b.y);let lastY=-100;
    hits.forEach(ht=>{if(ht.y-lastY<20)return;lastY=ht.y;label(ht.nm.toFixed(1)+' nm',ht.x+16,ht.y,12,'left');});
    // 观察屏定位角与实际参数。
    [[16,16,1,1],[W-16,16,-1,1],[16,H-16,1,-1],[W-16,H-16,-1,-1]].forEach(a=>{
      segment(a[0],a[1],a[0]+a[2]*15,a[1],'#72c6e680',1);segment(a[0],a[1],a[0],a[1]+a[3]*15,'#72c6e680',1);
    });
    label('λc = '+p.centerNm+' nm',30,H-21,12,'left','#91adc6');
    label('d sinθ = mλ',W-30,H-21,14,'right','#a1c4dc');
    c.restore();paints++;
  }

  function shouldAnimate(){return current&&active&&visible&&motion&&!reduced.matches&&!document.hidden;}
  function tick(time){raf=0;if(!shouldAnimate())return;if(time-lastPaint>=1000/24){paint(current.canvas,current.view,time/6000);lastPaint=time;}raf=requestAnimationFrame(tick);}
  function sync(){if(shouldAnimate()){if(!raf)raf=requestAnimationFrame(tick);}else if(raf){cancelAnimationFrame(raf);raf=0;}}
  function draw(canvas,view){
    current={canvas:canvas,view:view};
    if(!observer&&'IntersectionObserver' in global){observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();});observer.observe(canvas);}
    paint(canvas,view,shouldAnimate()?performance.now()/6000:null);sync();
  }
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',()=>{if(current)paint(current.canvas,current.view,null);sync();});
  S.bench={
    draw:draw,
    setActive:function(value){active=value;sync();},
    setMotion:function(value){motion=value;if(current)paint(current.canvas,current.view,null);sync();},
    status:function(){return{enabled:motion,running:!!raf,reduced:reduced.matches,visible:visible,paints:paints};}
  };
})(typeof window !== 'undefined' ? window : globalThis);
