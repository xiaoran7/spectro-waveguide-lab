// Run with node entries/v2/physics.test.cjs. Test the offline page's own functions.
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const test=require('node:test');
const source=readFileSync(join(__dirname,'index.html'),'utf8').split('<script>').at(-1);
const engine=source.split('const $=id')[0];
const {base,plans,pairs,position,wavelength,windowX,dispersion,widths,orderRows,gratingScan,profile,resolve,trial,validation,designVisible,coupling,traceWaveguide,visibleCoverage,features,identify,library}=
 new Function(engine+';return {base,plans,pairs,position,wavelength,windowX,dispersion,widths,orderRows,gratingScan,profile,resolve,trial,validation,designVisible,coupling,traceWaveguide,visibleCoverage,features,identify,library}')();
test('±3 级对称，掠射截止，屏上位置与解析解一致',()=>{
 const q={...base,g:300};
 const rows=orderRows(500,q,3);
 assert.equal(rows.length,7);
 assert.equal(rows[0].x,-rows[6].x);
 assert.ok(Math.abs(rows[6].x-q.L*.45/Math.sqrt(1-.45**2))<1e-9);
 assert.equal(position(500,{...q,g:1000},2),null);
 assert.equal(orderRows(780,base,3)[0].status,'截止');
 assert.equal(gratingScan({...base,lambda:780},3,.5).length,0);
});
test('阵列因子首零点与半开口偶数缺级',()=>{
 const zero=gratingScan(base,0,.5);
 assert.equal(zero[300].y,1);
 assert.ok(zero[350].y<1e-20);
 assert.ok(gratingScan(base,2,.5)[300].y<1e-20);
 assert.ok(Math.abs(gratingScan(base,1,.5)[300].y-4/Math.PI**2)<1e-12);
});
test('四组双线 × 三套方案，分量和与独立合成一致',()=>{
 for(const plan of plans)for(const pair of pairs){
  const q={...base,...plan},r=resolve(pair,q,true);
  const full=profile(q,pair.map(l=>[l,1]));
  assert.ok(r.data.every((d,i)=>d.first+d.second===full[i].y&&d.y===full[i].y));
 }
 assert.equal(resolve(pairs[3],{...base,...plans[2]}).ok,true);
 assert.equal(resolve(pairs[3],{...base,D:20,center:380}).inside,false);
});
test('盲测只传位置和光强，空信号拒识',()=>{
 const refs=Object.entries(library).map(([key,r])=>[key,features(profile(base,r.lines),base)]);
 const raw=profile(base,library.Hg.lines).map(({x,y})=>({x,y}));
 assert.equal(identify(raw,refs,base).key,'Hg');
 assert.equal(identify(raw.map(({x})=>({x,y:0})),refs,base).key,'?');
});
test('五组种子低噪声准确率与库外拒识',()=>{
 for(const seed of [42,7,19,217,1001]){
  const rows=trial({...base,seed},true);
  assert.equal(rows.length,20);
  assert.ok(rows.filter(r=>r.actual!=='?'&&r.key===r.actual).length>=12);
  assert.ok(rows.filter(r=>r.actual==='?'&&r.key==='?').length>=4);
 }
});
test('可见光覆盖、误差与 AR 导通',()=>{
 assert.equal(designVisible(base).span,400);
 assert.ok(designVisible({...base,L:300,D:20}).span>214.9);
 assert.ok(validation().length>=5&&validation().every(r=>r.error<=5));
 for(const l of [450,532,635])assert.ok(traceWaveguide(l,base).reflections.length>0);
});
test('AR 波导漏出光路（临界角处及临界角前）正常返回 3 段有限坐标',()=>{
 const cases=[
  [450,Math.asin(1-450/base.gap)*180/Math.PI],
  [450,-20],
  [532,Math.asin(1-532/base.gap)*180/Math.PI],
  [532,-30],
  [635,Math.asin(1-635/base.gap)*180/Math.PI],
  [635,-45]
 ];
 for(const [lambda,angle] of cases){
  const res=traceWaveguide(lambda,{...base,angle});
  assert.equal(res.status,'漏出');
  assert.equal(res.end,'从下表面漏出');
  assert.equal(res.segments.length,3);
  for(const seg of res.segments){
   assert.ok(Number.isFinite(seg.from.x)&&Number.isFinite(seg.from.y));
   assert.ok(Number.isFinite(seg.to.x)&&Number.isFinite(seg.to.y));
  }
 }
});
test('非法正域与倏逝输入安全返回 null 或空数组，保留 m=0 零级衍射',()=>{
 assert.deepEqual(position(532,{g:600,L:150},0),{theta:0,x:0});
 // 12+ invalid-input & evanescent probes across core helpers
 assert.equal(position(0,base),null);
 assert.equal(position(-532,base),null);
 assert.equal(position(532,{...base,g:0}),null);
 assert.equal(position(532,{...base,g:-600}),null);
 assert.equal(position(532,{...base,L:0}),null);
 assert.equal(position(1000,{...base,g:1000},1),null);
 assert.equal(wavelength(50,{...base,g:0}),null);
 assert.equal(wavelength(50,{...base,L:0}),null);
 assert.equal(windowX({...base,g:0}),null);
 assert.equal(windowX({...base,center:2000}),null);
 assert.equal(dispersion(0,base),null);
 assert.equal(dispersion(532,{...base,g:0}),null);
 assert.equal(dispersion(1000,{...base,g:1000}),null);
 assert.equal(dispersion(2000,base),null);
 assert.equal(widths(532,{...base,g:0}),null);
 assert.equal(widths(2000,base),null);
 assert.equal(widths(532,{...base,width:0}),null);
 assert.equal(widths(532,{...base,D:0}),null);
 assert.equal(widths(532,{...base,K:0}),null);
 assert.equal(widths(532,{...base,slit:-0.1}),null);
 assert.ok(widths(532,{...base,slit:0}).eff>0);
 assert.deepEqual(profile({...base,center:2000},[[532,1]]),[]);
 assert.deepEqual(profile({...base,g:0},[[532,1]]),[]);
 assert.equal(resolve([500,2000],base),null);
 assert.equal(resolve([500,550],{...base,center:2000}),null);
 assert.equal(resolve([500,550],{...base,g:0}),null);
});
test('coupling 与 traceWaveguide 拦截零厚度、非有限值及非正域输入',()=>{
 for(const bad of [
  coupling(NaN,0,base),
  coupling(0,0,base),
  coupling(-532,0,base),
  coupling(532,NaN,base),
  coupling(532,0,{...base,gap:0}),
  coupling(532,0,{...base,gap:-400}),
  coupling(532,0,{...base,n:0}),
  coupling(532,0,{...base,n:-1.8}),
  coupling(532,0,{...base,n:NaN}),
  coupling(532,0,{...base,order:NaN})
 ]){
  assert.equal(bad.status,'截止');
  assert.equal(bad.s,null);
 }
 for(const params of [
  {...base,wgThickness:0},
  {...base,wgThickness:NaN},
  {...base,wgThickness:-0.8},
  {...base,wgLength:0},
  {...base,wgLength:NaN},
  {...base,angle:NaN},
  {...base,n:-1.8}
 ]){
  const res=traceWaveguide(532,params);
  assert.equal(res.status,'截止');
  assert.equal(res.s,null);
  assert.equal(res.reflections.length,0);
  assert.equal(res.end,'入射光已截止');
  for(const seg of res.segments){
   assert.ok(Number.isFinite(seg.from.x)&&Number.isFinite(seg.from.y));
   assert.ok(Number.isFinite(seg.to.x)&&Number.isFinite(seg.to.y));
  }
 }
 for(const params of [
  {...base,wgThickness:1e-12},
  {...base,wgThickness:0.005},
  {...base,wgThickness:1e-320},
  {...base,wgLength:1e12}
 ]){
  const res=traceWaveguide(532,params);
  assert.equal(res.status,'截断');
  assert.equal(res.truncated,true);
  assert.equal(res.end,'反射次数超出绘制上限');
  assert.notEqual(res.end,'到达镜片侧边');
  assert.ok(Number.isFinite(res.s)&&Math.abs(res.s)<1);
  assert.equal(res.segments.length,1);
  assert.equal(res.reflections.length,0);
  assert.ok(Number.isFinite(res.segments[0].from.x)&&Number.isFinite(res.segments[0].from.y));
  assert.ok(Number.isFinite(res.segments[0].to.x)&&Number.isFinite(res.segments[0].to.y));
 }
 const withinBudget=traceWaveguide(532,{...base,wgThickness:0.006});
 assert.equal(withinBudget.status,'导通');
 assert.equal(withinBudget.end,'到达镜片侧边');
 assert.ok(withinBudget.reflections.length>0&&withinBudget.reflections.length<2000);
});
test('gratingScan、orderRows、visibleCoverage 与降序 resolve 域保护',()=>{
 assert.deepEqual(gratingScan({...base,width:0},1,.5),[]);
 assert.deepEqual(gratingScan(base,1,NaN),[]);
 assert.deepEqual(gratingScan(base,1,0),[]);
 assert.deepEqual(gratingScan(base,1,-0.5),[]);
 assert.deepEqual(gratingScan({...base,lambda:1000,g:1000},0,.5),[]);
 const evanescentRows=orderRows(532,{...base,center:2000},1);
 assert.equal(evanescentRows.length,3);
 assert.ok(evanescentRows.every(r=>r.status==='窗外'));
 const evanescentCutoffRows=orderRows(780,{...base,center:2000},3);
 assert.equal(evanescentCutoffRows[0].status,'截止');
 assert.equal(evanescentCutoffRows[3].status,'窗外');
 assert.deepEqual(visibleCoverage({...base,center:2000}),{low:null,high:null,span:0,full:false});
 assert.deepEqual(visibleCoverage({...base,g:0}),{low:null,high:null,span:0,full:false});
 assert.deepEqual(visibleCoverage({...base,D:0}),{low:null,high:null,span:0,full:false});
 const asc=resolve([500,550],base);
 const desc=resolve([550,500],base);
 assert.ok(asc&&desc);
 assert.equal(desc.ok,true);
 assert.equal(desc.inside,asc.inside);
 assert.equal(desc.peakCount,asc.peakCount);
 assert.ok(Math.abs(desc.pixels-asc.pixels)<1e-12);
 assert.ok(Math.abs(desc.dip-asc.dip)<1e-12);
});
