'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=3)=>v===null||v===undefined?'—':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:n});
const fields=[['wavelength','参考 / 单色波长 · nm',380,780,1],['density','光栅线密度 · 条/mm',300,1000,10],['slit','狭缝宽度 · mm',.05,1,.01],['illumination','有效照明宽度 · mm',1,30,.5],['distance','光栅—屏距离 · cm',10,30,.5],['focal','准直透镜焦距 · mm',20,500,10],['detector','探测器宽度 · mm',1,400,1],['center','探测器中心位置 · mm',-500,500,1],['pixels','探测器像素数',256,2048,1],['temperature','连续谱温度 · K',2000,10000,100],['separation','双缝间距 · mm',.05,1,.01],['noise','读出噪声标准差 · 相对值',0,.2,.005]];
const modeFieldKeys=new Set(['wavelength','temperature','separation']);
const wavelengthTabs=new Set(['slit','engineering','stage1','research']);
let config,current,slitData,comparison,unknown=null,revision=0,currentRevision=-1,timer,resizeTimer,tab='spectrum',busy=false;
let lastValidCustom=[[450,1],[550,0.8],[650,0.6]],lastValidNumbers={};
function hasFreshResult(){return Boolean(current)&&currentRevision===revision;}
let records=[];try{records=JSON.parse(localStorage.getItem('spectra.records.v1')||'[]');if(!Array.isArray(records))records=[];}catch{records=[];}
function status(t,error=false){$('#status').textContent=t;$('#status').style.color=error?'#a43727':'#4e737a';}
async function api(path,body){const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await res.json();if(!res.ok)throw Error(data.error||'计算失败');return data;}
function cloneCustom(arr){return arr.map(([w,a])=>[Number(w),Number(a)]);}
function parseCustomSpectrum(raw){
 let parsed;
 try{parsed=JSON.parse(raw);}catch(e){return {ok:false,error:'JSON 语法错误：'+e.message};}
 if(!Array.isArray(parsed)||parsed.length<1||parsed.length>40)return {ok:false,error:'自定义谱线须为包含 1—40 组 [波长, 相对强度] 的 JSON 数组。'};
 const items=[];
 for(const entry of parsed){
  if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='number'||typeof entry[1]!=='number'||!Number.isFinite(entry[0])||!Number.isFinite(entry[1])||entry[0]<380||entry[0]>780||entry[1]<=0||entry[1]>10){
   return {ok:false,error:'每组须为 [波长, 相对强度]；波长范围 380—780 nm，相对强度在 (0, 10] 内。'};
  }
  items.push([entry[0],entry[1]]);
 }
 return {ok:true,value:items};
}
function setCustomError(msg){
 const box=$('#custom-error'),ta=$('#controls')?.elements?.custom;
 if(!box)return;
 box.textContent=msg||'';
 box.hidden=!msg;
 if(ta){if(msg)ta.setAttribute('aria-invalid','true');else ta.removeAttribute('aria-invalid');}
}
function recordValidNumbers(){
 const f=$('#controls');if(!f)return;
 fields.forEach(([k])=>{const el=f.elements[k];if(el&&el.checkValidity()){const v=Number(el.value);if(Number.isFinite(v))lastValidNumbers[k]=v;}});
}
function updateControlVisibility(){
 const f=$('#controls');if(!f)return;
 recordValidNumbers();
 const source=f.elements.source?.value||'mercury';
 const visibility={
  temperature:source==='continuous',
  custom:source==='custom',
  separation:tab==='slit',
  wavelength:source==='mono'||wavelengthTabs.has(tab)
 };
 let anyVisible=false;
 for(const [key,visible] of Object.entries(visibility)){
  const container=f.querySelector(`[data-field="${key}"]`);
  if(container)container.hidden=!visible;
  if(visible)anyVisible=true;
  if(!visible&&modeFieldKeys.has(key)){
   const el=f.elements[key];
   if(el&&!el.checkValidity()){
    const fallback=lastValidNumbers[key]??config?.defaults?.[key];
    if(fallback!==undefined)el.value=fallback;
   }
  }
 }
 const modeGroup=$('#mode-controls');
 if(modeGroup)modeGroup.hidden=!anyVisible;
 if(source==='custom'){
  const res=parseCustomSpectrum(f.elements.custom.value);
  setCustomError(res.ok?'':res.error);
  if(res.ok)lastValidCustom=cloneCustom(res.value);
 }else{
  setCustomError('');
 }
}
function unknownParamsChanged(){
 if(!unknown||!unknown.parameters)return false;
 const f=$('#controls');if(!f)return false;
 for(const [k,orig] of Object.entries(unknown.parameters)){
  let cur;
  if(k==='model')cur=f.elements.model?.value||'gaussian';
  else if(k==='order')cur=Number(f.elements.order.value);
  else if(f.elements[k])cur=Number(f.elements[k].value);
  else continue;
  if(cur!==orig)return true;
 }
 return false;
}
function updateUnknownNote(){
 const note=$('#unknown-note');
 if(!note||!unknown)return;
 const base=unknown.baseNote||(unknown.answer?'本样本标签：'+unknown.answer.answer+'。这不是准确率测试结果。':'未知样本已生成（各线强度在参考值±15%内变化）；可揭示标签。');
 if(unknownParamsChanged()){
  note.textContent=base+' 注意：左侧参数已修改，当前显示的未知样本仍基于生成时的参数。';
  note.classList.add('warning');
 }else{
  note.textContent=base;
  note.classList.remove('warning');
 }
}
function clearUnknown(noteText=''){
 unknown=null;
 $('#reveal').disabled=true;
 const note=$('#unknown-note');
 if(note){note.textContent=noteText;note.classList.remove('warning');}
}
function params(){
 const f=$('#controls');const p={};
 fields.forEach(([k])=>p[k]=Number(f.elements[k].value));
 p.model=f.elements.model?.value||'gaussian';
 p.source=f.elements.source.value;
 p.order=Number(f.elements.order.value);
 if(p.source==='custom'){
  const res=parseCustomSpectrum(f.elements.custom.value);
  if(!res.ok){setCustomError(res.error);throw Error(res.error);}
  setCustomError('');
  lastValidCustom=cloneCustom(res.value);
  p.custom=cloneCustom(res.value);
 }else{
  setCustomError('');
  p.custom=cloneCustom(lastValidCustom);
 }
 p.pair=[Number($('#lambda1').value),Number($('#lambda2').value)];
 return p;
}
function setParams(p){
 const f=$('#controls');
 fields.forEach(([k])=>{if(p[k]!==undefined){f.elements[k].value=p[k];if(Number.isFinite(Number(p[k])))lastValidNumbers[k]=Number(p[k]);}});
 if(f.elements.model)f.elements.model.value=p.model||'gaussian';
 if(p.source)f.elements.source.value=p.source;
 if(p.order!==undefined)f.elements.order.value=p.order;
 if(p.custom){
  f.elements.custom.value=JSON.stringify(p.custom);
  const res=parseCustomSpectrum(f.elements.custom.value);
  if(res.ok)lastValidCustom=cloneCustom(res.value);
 }
 if(p.pair){$('#lambda1').value=p.pair[0];$('#lambda2').value=p.pair[1];}
 updateControlVisibility();
 updateUnknownNote();
}
function table(headers,rows){return '<table><thead><tr>'+headers.map(h=>`<th>${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>`<td>${esc(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';}
const TABLE_WRAP_LABELS={positions:'谱线与衍射级次数据表',references:'参考光谱数据表',comparison:'三种仪器方案比较表','out-validation':'独立理论算例与离散峰位验证结果表','out-optimize':'带约束的参数搜索候选方案表','out-scan':'双谱线单变量扫描结果表','out-calibration':'波长标定与独立验证残差表','research-design':'多目标设计候选方案表','research-imported_spectrum':'导入光谱候选峰表','research-calibration_fit':'波长标定拟合与独立验证表','research-recognition_study':'均衡识别测试与混淆矩阵结果表'};
function nearestHeadingText(el){for(let cur=el;cur&&cur!==document.body;cur=cur.parentElement){for(let prev=cur.previousElementSibling;prev;prev=prev.previousElementSibling){if(/^H[23]$/.test(prev.tagName)){const t=prev.textContent.trim();if(t)return t;}const nested=prev.querySelectorAll('h2,h3');if(nested.length){const t=nested[nested.length-1].textContent.trim();if(t)return t;}}}return '';}
function enhanceScrollableTables(root=document){const scope=root||document;const nodes=scope.matches?.('.table-wrap')?[scope]:[...(scope.querySelectorAll?.('.table-wrap')||[])];nodes.forEach(el=>{if(!el.hasAttribute('tabindex'))el.setAttribute('tabindex','0');if(!el.hasAttribute('role'))el.setAttribute('role','region');if(!el.getAttribute('aria-label')?.trim()){const label=(el.id&&TABLE_WRAP_LABELS[el.id])||nearestHeadingText(el)||'可滚动数据表';el.setAttribute('aria-label',label);}});}
function canvas(id){const c=$(id),dpr=window.devicePixelRatio||1,w=c.clientWidth||800,h=Number(c.getAttribute('height'))||280;c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);c.style.height=h+'px';const ctx=c.getContext('2d');ctx.scale(dpr,dpr);return {ctx,w,h};}
// Preserve CSS height separately; backing-store resizing must not multiply height on redraw.
$$('canvas').forEach(c=>c.dataset.height=c.getAttribute('height'));
function surface(id){const c=$(id);c.setAttribute('height',c.dataset.height);return canvas(id);}
function rgb(w){if(w===null||w<380||w>780)return [60,70,85];let r=0,g=0,b=0;if(w<440){r=(440-w)/60;b=1;}else if(w<490){g=(w-440)/50;b=1;}else if(w<510){g=1;b=(510-w)/20;}else if(w<580){r=(w-510)/70;g=1;}else if(w<645){r=1;g=(645-w)/65;}else r=1;const a=w<420?.3+.7*(w-380)/40:w>700?.3+.7*(780-w)/80:1;return [r,g,b].map(v=>Math.round(255*Math.pow(Math.max(0,v*a),.8)));}
function chart(id,data,axis='position'){
 const {ctx,w,h}=surface(id),pad={l:64,r:20,t:22,b:48};ctx.fillStyle='#fbfdfd';ctx.fillRect(0,0,w,h);
 let points=data.intensity.map((y,i)=>[axis==='wavelength'?data.wavelength_nm?.[i]:data.x_mm[i],y]).filter(p=>p[0]!==null&&Number.isFinite(p[0])&&(axis!=='wavelength'||p[0]>=380&&p[0]<=780));
 if(points.length<2){ctx.fillStyle='#6b7b87';ctx.fillText('当前范围内没有可绘制数据',25,45);return;}
 points.sort((a,b)=>a[0]-b[0]);const xmin=points[0][0],xmax=points.at(-1)[0],ymax=Math.max(1,...points.map(p=>p[1]))*1.06;
 const X=x=>pad.l+(x-xmin)/(xmax-xmin||1)*(w-pad.l-pad.r),Y=y=>h-pad.b-y/ymax*(h-pad.t-pad.b);
 ctx.font='11px Segoe UI';ctx.textAlign='right';for(let i=0;i<=4;i++){let y=ymax*i/4;ctx.strokeStyle='#e2eaeb';ctx.beginPath();ctx.moveTo(pad.l,Y(y));ctx.lineTo(w-pad.r,Y(y));ctx.stroke();ctx.fillStyle='#637c87';ctx.fillText(fmt(y,2),pad.l-8,Y(y)+4);}
 ctx.textAlign='center';for(let i=0;i<=5;i++){let x=xmin+(xmax-xmin)*i/5;ctx.fillText(fmt(x,2),X(x),h-pad.b+20);}
 ctx.fillText(axis==='wavelength'?'反演波长 / nm':'探测器位置 / mm',w/2,h-8);ctx.textAlign='left';ctx.fillText('相对光强',6,13);
 ctx.strokeStyle='#078b8d';ctx.lineWidth=1.7;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y)));ctx.stroke();
}
function stripe(id,data,mono=null){const {ctx,w,h}=surface(id);ctx.fillStyle='#07131f';ctx.fillRect(0,0,w,h);const max=Math.max(1,...data.intensity);data.intensity.forEach((v,i)=>{let col=mono||rgb(data.wavelength_nm?.[i]);if(!col)col=[170,210,230];ctx.fillStyle=`rgb(${col.map(c=>Math.round(c*Math.min(1,v/max))).join(',')})`;ctx.fillRect(i*w/data.intensity.length,0,w/data.intensity.length+1,h);});}
function optics(){const {ctx,w,h}=surface('#optics');const nodes=[['光源',.07],['入射狭缝',.24],['准直透镜',.43],['光栅',.64],['探测器',.91]];ctx.fillStyle='#f5fafa';ctx.fillRect(0,0,w,h);const y=95;ctx.strokeStyle='#b6dadd';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w*.07,y);ctx.lineTo(w*.92,y);ctx.stroke();for(let k=-2;k<=2;k++){ctx.strokeStyle=['#8b78dd','#4294df','#31aa94','#d1bc4d','#de8860'][k+2];ctx.beginPath();ctx.moveTo(w*.07,y);ctx.lineTo(w*.24,y+k*3);ctx.lineTo(w*.43,y+k*12);ctx.lineTo(w*.64,y+k*12);ctx.lineTo(w*.91,y+k*24);ctx.stroke();}ctx.font='12px Microsoft YaHei';ctx.textAlign='center';nodes.forEach(([name,x],i)=>{ctx.fillStyle='#385b6a';ctx.fillText(name,w*x,30);ctx.fillStyle=i===3?'#0a868c':'#315d70';ctx.fillRect(w*x-4,y-33,8,66);});}
function renderRecognition(r,data){$('#recognition-result').innerHTML=r?`<h3>识别结果：${esc(r.label)}</h3>`+table(['候选类别','余弦相似度'],r.scores.map(v=>[v.name,fmt(v.score,4)]))+`<p class="muted">${esc(r.method||'当前信号不足，无法匹配。')}</p><h3>提取峰值</h3>`+table(['波长 / nm','相对光强','像素'],r.peaks.map(v=>[fmt(v.wavelength_nm),fmt(v.intensity),v.pixel])):'<p>零级光无法用于光谱识别，请选择非零级次。</p>';if(data)chart('#recognition-chart',data,'wavelength');}
function render(){if(!current)return;const r=current.resolution;
 $('#metrics').innerHTML=[['理论分辨本领 R',fmt(r.R),'R = |m|N'],['光栅理论 Δλ',fmt(r.grating_nm,4)+' nm','参考波长处'],['估算等效峰宽',fmt(r.effective_nm,4)+' nm','狭缝 + 光栅 + 像素'],['可见光完整覆盖',current.coverage?'已覆盖':'未覆盖','380—780 nm']].map(([l,v,n])=>`<div class="metric"><span>${l}</span><strong>${v}</strong><span>${n}</span></div>`).join('');
 $('#warnings').innerHTML=current.warnings.map(w=>`<div class="warning">${esc(w)}</div>`).join('');
 if(tab==='spectrum'){optics();stripe('#stripe',current.data);chart('#chart',current.data,$('#axis').value);$('#positions').innerHTML=table(['波长 / nm','级次','角度 / °','位置 / mm','落入探测器'],current.positions.map(v=>[fmt(v.wavelength),v.order,fmt(v.angle_deg),fmt(v.x_mm),v.captured?'是':'否']));}
 if(tab==='slit'&&slitData){$('#slit-result').textContent='小角近似条纹间距 Δx = λL/a = '+fmt(slitData.spacing_mm,5)+' mm';$('#slit-note').textContent=slitData.approximation;chart('#slit-chart',slitData);stripe('#slit-stripe',slitData,rgb(current.parameters.wavelength));}
 if(tab==='resolution'){const p=current.pair;$('#pair-result').innerHTML=table(['指标','结果'],[['双线间距',fmt(p.gap_nm,4)+' nm'],['光栅理论最小间隔',fmt(p.grating_nm,4)+' nm'],['理论瑞利条件',p.theoretical?'满足':'不满足'],['估算等效峰宽',fmt(p.effective_nm,4)+' nm'],['高斯连续曲线双峰条件',p.gaussian_two_peak===null?'不适用':p.gaussian_two_peak?'满足':'不满足'],['两线落入探测器',p.captured?'是':'否'],['采样曲线可见峰数',p.sampled_peaks??'请使用双谱线光源']] );chart('#pair-chart',current.data,'wavelength');}
 if(tab==='recognition'){const sample=unknown||current;renderRecognition(sample.recognition,sample.data);}
 if(tab==='engineering'&&comparison){$('#comparison').innerHTML=table(['方案','线密度','狭缝 mm','照明 mm','理论 R','等效峰宽 nm','所需跨度 mm','完整覆盖','通量代理'],comparison.rows.map(r=>[r.name,r.parameters.density,r.parameters.slit,r.parameters.illumination,fmt(r.R),fmt(r.effective_nm,4),fmt(r.required_span_mm),r.coverage?'是':'否',fmt(r.throughput_proxy)]));$('#comparison-note').textContent=comparison.recommendation+' '+comparison.note;}
 if(tab==='records')renderRecords();
 enhanceScrollableTables(document);
}
async function refresh(){const id=++revision;updateControlVisibility();updateUnknownNote();status('正在计算…');try{if(!$('#controls').reportValidity())throw Error('请按参数范围输入有效值');const p=params();const [a,b,c]=await Promise.all([api('simulate',{parameters:p}),api('double-slit',{parameters:p}),api('compare',{parameters:p})]);if(id!==revision)return;current=a;slitData=b;comparison=c;currentRevision=id;render();status('计算完成 · '+new Date().toLocaleTimeString());}catch(e){if(id===revision)status(e.message,true);}}
function selectTab(name){tab=name;$$('nav button').forEach(b=>{const active=b.dataset.tab===name;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});$$('.panel').forEach(p=>p.hidden=p.id!==name);$('#title').textContent=$(`nav button[data-tab="${name}"]`).textContent.slice(3);updateControlVisibility();render();}
function download(name,content,type='application/json'){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function persist(){try{localStorage.setItem('spectra.records.v1',JSON.stringify(records));}catch{status('浏览器存储空间不足，请导出记录 JSON 后清理。',true);}}
function renderRecords(){$('#record-list').innerHTML=records.length?records.map((r,i)=>`<div class="card"><strong>${esc(r.time)} · ${esc(r.tab)}</strong><p>${esc(r.note||'无备注')}</p><p class="muted">${esc(r.result?.parameters?.source||'未知样本')} · ${esc(r.result?.parameters?.density)} 条/mm</p><button data-load="${i}" class="secondary">恢复参数</button> <button data-export="${i}" class="secondary">导出该条 JSON</button> <button data-delete="${i}" class="secondary">删除</button></div>`).join(''):'<p>暂无记录。完成一次计算后点击“记录当前实验”。</p>';}
function focus(center,width){$('#controls').elements.center.value=center;$('#controls').elements.detector.value=width;updateUnknownNote();refresh();}
function pos(w,p){const s=p.order*w*p.density*1e-6;return Math.abs(s)<1?p.distance*10*s/Math.sqrt(1-s*s):null;}
async function boot(){
 enhanceScrollableTables(document);
 try{const res=await fetch('/api/config');if(!res.ok)throw Error('无法读取配置');config=await res.json();}catch(e){status('无法连接 Python 服务，请通过启动脚本运行，不能直接打开 HTML。',true);return;}
 if(Array.isArray(config.defaults?.custom))lastValidCustom=cloneCustom(config.defaults.custom);
 const fieldHtml=([k,l,min,max])=>`<label data-field="${k}">${l}<input name="${k}" type="number" min="${min}" max="${max}" step="${k==='pixels'?1:'any'}" required></label>`;
 $('#inputs').innerHTML=fields.filter(([k])=>!modeFieldKeys.has(k)).map(fieldHtml).join('');
 $('#mode-inputs').innerHTML=fields.filter(([k])=>modeFieldKeys.has(k)).map(fieldHtml).join('');
 setParams(config.defaults);
 $('#references').innerHTML=table(['参考类别','波长 / nm','数据说明'],Object.values(config.references).map(r=>[r.name,r.lines.map(v=>v[0]).join('、'),'空气波长近似；教学相对强度']))+'<p class="muted">来源：'+Object.values(config.references).map(r=>`<a href="${esc(r.source)}" target="_blank" rel="noopener">NIST · ${esc(r.name)}</a>`).join(' / ')+'。仅保留部分特征线，不是完整原子光谱数据库。</p>';
 $('#pairs').innerHTML=[[500,550],[500,510],[500,502],[589,589.6]].map(p=>`<button data-pair="${p.join(',')}" class="secondary">${p.join(' / ')} nm</button>`).join('');
 $$('nav button').forEach(b=>b.onclick=()=>selectTab(b.dataset.tab));
 $('#controls').oninput=()=>{updateControlVisibility();updateUnknownNote();++revision;clearTimeout(timer);timer=setTimeout(refresh,350);};
 $('#controls').addEventListener('change',()=>{updateControlVisibility();updateUnknownNote();});
 $('#controls').onsubmit=e=>e.preventDefault();
 $('#reset').onclick=()=>{if(unknown){if(!confirm('当前存在未知样本，恢复初始参数将清除该未知样本。是否继续？'))return;clearUnknown('');}setParams(config.defaults);refresh();};$('#axis').onchange=render;
 $('#pairs').onclick=e=>{if(!e.target.dataset.pair)return;const p=e.target.dataset.pair.split(',').map(Number);$('#lambda1').value=p[0];$('#lambda2').value=p[1];$('#controls').elements.source.value='pair';updateControlVisibility();refresh();};
 $('#apply-pair').onclick=()=>{$('#controls').elements.source.value='pair';updateControlVisibility();refresh();};
 $('#lambda1').oninput=$('#lambda2').oninput=()=>{++revision;clearTimeout(timer);timer=setTimeout(()=>{$('#controls').elements.source.value='pair';updateControlVisibility();refresh();},400);};
 $('#focus-pair').onclick=()=>{try{const p=params();const xs=p.pair.map(w=>pos(w,p));if(!p.order||xs.includes(null))throw Error('请选择存在的非零级次');const center=(xs[0]+xs[1])/2;const width=Math.max(2,Math.abs(xs[1]-xs[0])*2+2);if(width>400||Math.abs(center)>500)throw Error('双线超出可调探测器范围');focus(center,width);}catch(e){status(e.message,true);}};
 $('#coverage').onclick=()=>{try{const p=params();const xs=[pos(380,p),pos(780,p)];if(!p.order||xs.includes(null))throw Error('当前级次无法覆盖完整可见光');const center=(xs[0]+xs[1])/2,width=Math.abs(xs[1]-xs[0])*1.05;if(width>400||Math.abs(center)>500)throw Error('所需范围过大，请降低线密度或距离');focus(Number(center.toFixed(4)),Number(Math.max(1,width).toFixed(4)));}catch(e){status(e.message,true);}};
 $('#compare').onclick=refresh;
 $('#unknown').onclick=async()=>{if(!hasFreshResult()||busy)return;if(unknown&&!unknown.answer&&!confirm('当前未知样本尚未揭示标签，确定生成新样本并替换吗？'))return;busy=true;const id=revision;$('#unknown').disabled=true;try{const u=await api('unknown',{parameters:params()});if(id!==revision)return;unknown=u;unknown.baseNote='未知样本已生成（各线强度在参考值±15%内变化）；可揭示标签。';$('#reveal').disabled=false;updateUnknownNote();renderRecognition(u.recognition,u.data);}catch(e){status(e.message,true);}finally{busy=false;$('#unknown').disabled=false;}};
 $('#reveal').onclick=async()=>{if(!unknown)return;const token=unknown.token;try{const r=await api('reveal',{token});if(unknown?.token!==token)return;unknown.answer=r;unknown.baseNote='本样本标签：'+r.answer+'。这不是准确率测试结果。';updateUnknownNote();}catch(e){status(e.message,true);}};
 $('#known').onclick=()=>{clearUnknown('当前输入光源识别');render();};
 $('#csv').onclick=()=>{const data=tab==='slit'?slitData:(tab==='recognition'&&unknown?unknown:current)?.data;if(!hasFreshResult()||!data)return status('请等待有效计算完成。',true);const p=unknown&&tab==='recognition'?unknown.parameters:current.parameters;const rows=[['# parameters',JSON.stringify(p)],['# dataset',tab==='slit'?'double_slit':unknown&&tab==='recognition'?'unknown_sample':'detector'],['index','x_mm','wavelength_nm','relative_intensity']];data.intensity.forEach((v,i)=>rows.push([i,data.x_mm[i],data.wavelength_nm?.[i]??'',v]));download('spectrum-'+Date.now()+'.csv','\ufeff'+rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');};
 $('#save').onclick=()=>{if(!hasFreshResult()){status('请等待有效计算完成。',true);return false;}records.unshift({schema:'spectra.record.v1',time:new Date().toISOString(),tab,note:$('#record-note').value,result:current,doubleSlit:slitData,comparison,unknown:tab==='recognition'?unknown:null});persist();renderRecords();status('已记录参数、曲线与计算结果。');return true;};
 $('#download-records').onclick=()=>download('spectra-records.json',JSON.stringify(records,null,2));
 $('#clear-records').onclick=()=>{if(confirm('清空本浏览器全部实验记录？建议先导出。')){records=[];persist();renderRecords();}};
 $('#import-button').onclick=()=>$('#import-records').click();$('#import-records').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>20000000)throw Error('记录文件不能超过20MB');const arr=JSON.parse(await f.text());if(!Array.isArray(arr)||!arr.every(r=>r.schema==='spectra.record.v1'&&r.result?.parameters&&r.result?.data&&typeof r.time==='string'))throw Error('记录格式无效');records=[...arr,...records];persist();renderRecords();status('记录已导入。');}catch(e){status(e.message,true);}e.target.value='';};
 $('#record-list').onclick=e=>{if(e.target.dataset.load!==undefined){const r=records[Number(e.target.dataset.load)];setParams(r.result.parameters);selectTab('spectrum');refresh();status('已恢复参数；带噪声曲线会重新生成，原数据保留于记录。');}if(e.target.dataset.export!==undefined)download('spectra-record.json',JSON.stringify([records[Number(e.target.dataset.export)]],null,2));if(e.target.dataset.delete!==undefined){records.splice(Number(e.target.dataset.delete),1);persist();renderRecords();}};
 window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(render,150);});await refresh();
}
boot().catch(e=>status(e.message,true));
