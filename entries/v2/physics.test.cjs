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

function bootV2UiHarness(){
 const fullScript=readFileSync(join(__dirname,'index.html'),'utf8').split('<script>').at(-1).split('</script>')[0];
 const byId=new Map();
 const exported=[];
 const pendingRafs=new Map();
 let nextRafId=1;

 function makeCtx(){
  return {
   scale(){},fillRect(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},
   stroke(){},fill(){},save(){},restore(){},setLineDash(){},fillText(){},
   createLinearGradient(){return {addColorStop(){}}},
   font:'',fillStyle:'',strokeStyle:'',lineWidth:1,textAlign:'left',globalAlpha:1
  };
 }

 function registerSubtree(node){
  if(node.id)byId.set(node.id,node);
  for(const child of node.children)registerSubtree(child);
 }
 function unregisterSubtree(node){
  if(node.id&&byId.get(node.id)===node)byId.delete(node.id);
  for(const child of node.children)unregisterSubtree(child);
 }

 function parseIdsFromHtml(html,parent){
  const re=/<([a-z0-9-]+)\b([^>]*)>/gi;
  let m;
  while((m=re.exec(html))){
   const tag=m[1].toLowerCase(), attrs=m[2];
   const idMatch=attrs.match(/\bid="([^"]+)"/);
   if(idMatch){
    const el=createEl(tag,idMatch[1]);
    el.parentElement=parent;
    parent.children.push(el);
    byId.set(el.id,el);
   }
  }
 }

 function createEl(tag,id=''){
  const el={
   tagName:tag.toUpperCase(),
   _id:id,
   get id(){return this._id},
   set id(v){
    if(this._id&&byId.get(this._id)===this)byId.delete(this._id);
    this._id=String(v);
    if(this._id)byId.set(this._id,this);
   },
   children:[],
   parentElement:null,
   hidden:false,
   disabled:false,
   open:true,
   checked:false,
   value:'',
   className:'',
   textContent:'',
   attrs:{},
   style:{setProperty(k,v){this[k]=v}},
   classList:{toggle(){return false}},
   onclick:null,
   onchange:null,
   oninput:null,
   setAttribute(k,v){
    this.attrs[k]=String(v);
    if(k==='id')this.id=v;
    else if(k==='value')this.value=String(v);
    else if(k==='class')this.className=String(v);
    else if(k==='download')this.download=String(v);
    else if(k==='href')this.href=String(v);
   },
   getAttribute(k){return this.attrs[k]??null},
   append(...nodes){
    for(const n of nodes){
     if(typeof n==='string'){this.textContent+=n;continue}
     n.parentElement=this;this.children.push(n);registerSubtree(n);
    }
   },
   prepend(...nodes){
    for(const n of [...nodes].reverse()){
     if(typeof n==='string')continue;
     n.parentElement=this;this.children.unshift(n);registerSubtree(n);
    }
   },
   before(...nodes){
    for(const n of nodes){if(typeof n!=='string')registerSubtree(n)}
   },
   after(...nodes){
    for(const n of nodes){if(typeof n!=='string')registerSubtree(n)}
   },
   remove(){
    if(this.parentElement){
     const idx=this.parentElement.children.indexOf(this);
     if(idx>=0)this.parentElement.children.splice(idx,1);
    }
    unregisterSubtree(this);
   },
   replaceChildren(...nodes){
    for(const c of this.children)unregisterSubtree(c);
    this.children=[];
    this.append(...nodes);
   },
   insertAdjacentHTML(_pos,html){parseIdsFromHtml(html,this)},
   addEventListener(){},
   querySelector(){return createEl('div')},
   querySelectorAll(){return []},
   focus(){},
   scrollIntoView(){},
   checkValidity(){return true},
   getBoundingClientRect(){return {width:640,height:320,left:0,top:0}},
   getContext(){return makeCtx()},
   click(){
    if(this.tagName==='A'&&this.href&&blobStore.has(this.href)){
     exported.push({name:this.download,text:blobStore.get(this.href)});
    }
   },
   get innerHTML(){return this._html||''},
   set innerHTML(html){
    for(const c of this.children)unregisterSubtree(c);
    this.children=[];
    this._html=String(html);
    parseIdsFromHtml(this._html,this);
   }
  };
  if(id)byId.set(id,el);
  return el;
 }

 const staticIds=[
  'chartTitle','chartCard','probe','cursor','chart','strip','bench3d','bench','cameraTools','benchHint',
  'select3d','select2d','waveguideLab','wave3d','wave','waveCameraTools','waveHint',
  'waveSelect3d','waveSelect2d','export','paramTitle','controls','nav','intro','actions',
  'benchMetrics','optics','results','benchNote','waveLive','guide','helpTitle','helpCopy',
  'helpNext','help','paramPanel'
 ];
 const root=createEl('body');
 for(const id of staticIds){
  const el=createEl(id==='chart'||id==='strip'||id==='bench'||id==='wave'||id==='bench3d'||id==='wave3d'?'canvas':'div',id);
  el.parentElement=root;
  root.children.push(el);
 }
 const chartParent=createEl('div');
 byId.get('chart').parentElement=chartParent;
 byId.get('help').showModal=()=>{};

 const blobStore=new Map();
 let nextBlobId=1;
 class MockBlob{constructor(parts){this.text=parts.join('')}}
 const mockURL={
  createObjectURL(blob){const u='blob:mock-'+(nextBlobId++);blobStore.set(u,blob.text);return u},
  revokeObjectURL(u){blobStore.delete(u)}
 };
 const mockDocument={
  getElementById(id){return byId.get(id)??null},
  createElement(tag){return createEl(tag)},
  querySelectorAll(){return []},
  fullscreenEnabled:false,
  fullscreenElement:null,
  addEventListener(){}
 };
 const mockWindow={addEventListener(){}};
 const mockConsole={...console,warn(){}};
 const requestAnimationFrame=cb=>{const id=nextRafId++;pendingRafs.set(id,cb);return id};
 const cancelAnimationFrame=id=>{pendingRafs.delete(id)};
 const setTimeoutStub=()=>0;
 const clearTimeoutStub=()=>{};
 const matchMedia=()=>({matches:false,addEventListener(){}});
 const OpticalEngine={
  Vector3:class{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}},
  WebGLRenderer:class{constructor(){throw new Error('no webgl in node')}}
 };

 new Function(
  'document','window','console','requestAnimationFrame','cancelAnimationFrame','setTimeout','clearTimeout','matchMedia','devicePixelRatio','Blob','URL','OpticalEngine',
  fullScript
 )(mockDocument,mockWindow,mockConsole,requestAnimationFrame,cancelAnimationFrame,setTimeoutStub,clearTimeoutStub,matchMedia,1,MockBlob,mockURL,OpticalEngine);

 function parseCsv(text){
  const lines=text.replace(/^\ufeff/,'').split('\r\n');
  const parseRow=line=>line.split(',').map(cell=>cell.replace(/^"|"$/g,'').replaceAll('""','"'));
  const headers=parseRow(lines[0]);
  return lines.slice(1).filter(Boolean).map(line=>{
   const vals=parseRow(line);
   return Object.fromEntries(headers.map((h,i)=>[h,vals[i]]));
  });
 }

 return {
  $:id=>byId.get(id)??null,
  exported,
  pendingRafs,
  parseCsv,
  setSlider(id,value){
   const el=byId.get(id);
   assert.ok(el,`expected slider #${id}`);
   el.value=String(value);
   el.oninput();
  },
  switchMode(index){
   byId.get('nav').children[index].onclick();
  }
 };
}

test('RAF 间隔内导出双缝曲线、光栅各级/局部衍射、双线与工程覆盖均与新参数原子一致',()=>{
 const ui=bootV2UiHarness();

 // 1) 双缝干涉：λ 从 532 调到 650，RAF 未执行就导出 curve.csv
 ui.switchMode(0);
 ui.setSlider('p-lambda',650);
 assert.equal(ui.pendingRafs.size,1);
 ui.$('export').onclick();
 assert.equal(ui.pendingRafs.size,0);
 assert.equal(ui.exported.length,1);
 assert.equal(ui.exported[0].name,'curve.csv');
 const slitRows=ui.parseCsv(ui.exported[0].text);
 const near02=slitRows.reduce((best,r)=>Math.abs(Number(r.position_mm)-0.2)<Math.abs(Number(best.position_mm)-0.2)?r:best);
 assert.equal(Number(near02.source_wavelength_nm),650);
 const x02=Number(near02.position_mm);
 const expectedNew=Math.cos(Math.PI*base.sep*x02/Math.hypot(x02,base.L)/(650/1e6))**2;
 const staleOld=Math.cos(Math.PI*base.sep*x02/Math.hypot(x02,base.L)/(532/1e6))**2;
 assert.ok(Math.abs(Number(near02.relative_intensity)-expectedNew)<1e-9);
 assert.ok(Math.abs(Number(near02.relative_intensity)-staleOld)>0.1);

 // 2) 光栅单色：λ 从 650 调到 500，RAF 未执行就点击旧 ordersCsv / fineCsv
 ui.switchMode(1);
 const sourceSelect=ui.$('actions').children[0].children[0];
 sourceSelect.value='mono';
 sourceSelect.onchange();
 const oldOrdersBtn=ui.$('ordersCsv');
 const oldFineBtn=ui.$('fineCsv');
 ui.setSlider('p-lambda',500);
 assert.equal(ui.pendingRafs.size,1);
 oldOrdersBtn.onclick();
 assert.equal(ui.pendingRafs.size,0);
 const ordersCsv=ui.exported.at(-1);
 assert.equal(ordersCsv.name,'orders.csv');
 const m1Row=ui.parseCsv(ordersCsv.text).find(r=>Number(r.order)===1);
 assert.equal(Number(m1Row.lambda_nm),500);
 assert.ok(Math.abs(Number(m1Row.x_mm)-position(500,{...base,lambda:500},1).x)<1e-9);

 // fineCsv 在参数切换导致截止时不应导出旧采样
 const maxOrderSelect=ui.$('maxOrder');
 maxOrderSelect.value='3';
 maxOrderSelect.onchange();
 const scanOrderSelect=ui.$('scanOrder');
 scanOrderSelect.value='3';
 scanOrderSelect.onchange({target:scanOrderSelect});
 const fineBeforeCutoff=ui.$('fineCsv');
 assert.ok(fineBeforeCutoff);
 const exportedBeforeCutoff=ui.exported.length;
 ui.setSlider('p-lambda',780);
 assert.equal(ui.pendingRafs.size,1);
 fineBeforeCutoff.onclick();
 assert.equal(ui.pendingRafs.size,0);
 assert.equal(ui.$('fineCsv'),null);
 assert.equal(ui.exported.length,exportedBeforeCutoff);

 // 3) 双线分辨：g 从 600 调到 800，RAF 未执行就点击旧 full 按钮
 ui.switchMode(2);
 const oldFullBtn=ui.$('full');
 ui.setSlider('p-g',800);
 assert.equal(ui.pendingRafs.size,1);
 oldFullBtn.onclick();
 assert.equal(ui.pendingRafs.size,0);
 const doubletCsv=ui.exported.at(-1);
 assert.equal(doubletCsv.name,'doublet.csv');
 const doubletRows=ui.parseCsv(doubletCsv.text);
 assert.equal(Number(doubletRows[0].lines_per_mm),800);
 const expectedDoublet=resolve(pairs[3],{...base,g:800},true).data;
 assert.ok(Math.abs(Number(doubletRows[0].position_mm)-expectedDoublet[0].x)<1e-9);
 assert.ok(Math.abs(Number(doubletRows[500].relative_intensity)-expectedDoublet[500].y)<1e-9);

 // 4) 工程与验证：L 从 150 调到 300，RAF 未执行就点击旧 coverage-csv
 ui.switchMode(4);
 const oldCovBtn=ui.$('coverage-csv');
 ui.setSlider('p-L',300);
 assert.equal(ui.pendingRafs.size,1);
 oldCovBtn.onclick();
 assert.equal(ui.pendingRafs.size,0);
 const covCsv=ui.exported.at(-1);
 assert.equal(covCsv.name,'coverage.csv');
 const covRow=ui.parseCsv(covCsv.text)[0];
 const expectedRec=designVisible({...base,g:800,L:300});
 assert.equal(Number(covRow.distance_mm),300);
 assert.equal(Number(covRow.lines_per_mm),expectedRec.params.g);
 assert.equal(Number(covRow.center_nm),expectedRec.params.center);
});

test('RAF 间隔内盲测失效不抛 TypeError，波导导出不混用旧采样与新参数',()=>{
 const ui=bootV2UiHarness();

 // 1) 盲测结果可见时调参数，RAF 前触发 scores / reveal / export 不抛异常且不导出过期数据
 ui.switchMode(3);
 const collectBtn=ui.$('actions').children.at(-1);
 collectBtn.onclick();
 const oldScoresBtn=ui.$('scores');
 const oldRevealBtn=ui.$('reveal');
 assert.ok(oldScoresBtn&&oldRevealBtn);
 assert.equal(ui.$('chartCard').hidden,false);

 ui.setSlider('p-g',700);
 assert.equal(ui.pendingRafs.size,1);
 assert.doesNotThrow(()=>oldScoresBtn.onclick());
 assert.equal(ui.pendingRafs.size,0);
 assert.equal(ui.$('scores'),null);
 assert.equal(ui.$('chartCard').hidden,true);
 assert.equal(ui.exported.length,0);

 // 再次采集后测试 reveal 与 export 在 RAF 间隔内的安全行为
 collectBtn.onclick();
 const oldRevealBtn2=ui.$('reveal');
 ui.setSlider('p-slit',0.2);
 assert.doesNotThrow(()=>oldRevealBtn2.onclick());
 assert.equal(ui.$('reveal'),null);
 assert.equal(ui.exported.length,0);

 collectBtn.onclick();
 ui.setSlider('p-slit',0.3);
 assert.doesNotThrow(()=>ui.$('export').onclick());
 assert.equal(ui.$('chartCard').hidden,true);
 assert.equal(ui.exported.length,0);

 // 噪声实验按钮在 RAF 间隔内不导出旧参数结果
 ui.$('noiseRun').onclick();
 const oldNoiseCsv=ui.$('noiseCsv');
 assert.ok(oldNoiseCsv);
 ui.setSlider('p-g',800);
 oldNoiseCsv.onclick();
 assert.equal(ui.$('noiseCsv'),null);
 assert.equal(ui.exported.length,0);

 // 2) AR 光波导：angle 和 gap 调整后 RAF 前点击 pathCsv / wave-csv 与新参数一致
 ui.switchMode(5);
 const oldPathBtn=ui.$('pathCsv');
 ui.setSlider('p-angle',-45);
 assert.equal(ui.pendingRafs.size,1);
 oldPathBtn.onclick();
 assert.equal(ui.pendingRafs.size,0);
 const pathCsv=ui.exported.at(-1);
 assert.equal(pathCsv.name,'ray-path.csv');
 const pathRows=ui.parseCsv(pathCsv.text);
 const blueTrace=traceWaveguide(450,{...base,angle:-45});
 assert.equal(Number(pathRows[0].incidence_deg),-45);
 assert.equal(pathRows[0].status,blueTrace.status);
 assert.ok(Math.abs(Number(pathRows[0].x0_mm)-blueTrace.segments[0].from.x)<1e-9);

 const oldWaveBtn=ui.$('wave-csv');
 ui.setSlider('p-gap',500);
 assert.equal(ui.pendingRafs.size,1);
 oldWaveBtn.onclick();
 assert.equal(ui.pendingRafs.size,0);
 const waveCsv=ui.exported.at(-1);
 assert.equal(waveCsv.name,'waveguide.csv');
 const waveRows=ui.parseCsv(waveCsv.text);
 const rowAtNeg45=waveRows.find(r=>Number(r.incidence_deg)===-45);
 assert.equal(Number(rowAtNeg45.period_nm),500);
 assert.equal(rowAtNeg45.blue,coupling(450,-45,{...base,angle:-45,gap:500}).status);
});

