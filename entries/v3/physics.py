"""SI-aware educational spectrometer model; public API uses nm, mm and cm.
No third-party dependencies. See MODEL.md for approximations.
"""
import math
import random
import json
from pathlib import Path

REFERENCES = json.loads((Path(__file__).parent / 'data/reference_spectra.json').read_text(encoding='utf-8'))
DEFAULTS = dict(density=600, slit=0.05, illumination=10, distance=20,
                order=1, pixels=1024, detector=100, center=75, focal=100,
                wavelength=550, temperature=5500, separation=0.3,
                noise=0, source='mercury', pair=[589.0,589.6],
                custom=[[450,1],[550,0.8],[650,0.6]], model='gaussian')
LIMITS = dict(density=(300,1000),slit=(0.05,1),illumination=(1,30),
              distance=(10,30),pixels=(256,2048),detector=(1,400),
              center=(-500,500),focal=(20,500),wavelength=(380,780),
              temperature=(2000,10000),separation=(0.05,1),noise=(0,0.2))

def parameters(raw):
    if not isinstance(raw,dict): raise ValueError('参数须为JSON对象')
    p = dict(DEFAULTS)
    for key,(lo,hi) in LIMITS.items():
        value = float(raw.get(key,p[key]))
        if not math.isfinite(value) or not lo <= value <= hi:
            raise ValueError(f'{key} 必须在 {lo}—{hi} 之间')
        p[key] = value
    if p['pixels'] != int(p['pixels']): raise ValueError('像素数必须为整数')
    p['pixels'] = int(p['pixels'])
    p['model']=raw.get('model','gaussian')
    if p['model'] not in ('gaussian','finite'): raise ValueError('未知光学模型')
    order = float(raw.get('order',1))
    if order not in (-2,-1,0,1,2):
        raise ValueError('级次只能为 0、±1、±2')
    p['order'] = int(order)
    p['source'] = raw.get('source','mercury')
    if p['source'] not in list(REFERENCES)+['mono','continuous','custom','pair']:
        raise ValueError('未知光源类型')
    for key in ('custom','pair'):
        items = raw.get(key,p[key])
        if key == 'pair':
            if not isinstance(items,list) or len(items)!=2: raise ValueError('需要两个波长')
            items = [float(v) for v in items]
            if any(not math.isfinite(v) or not 380<=v<=780 for v in items): raise ValueError('双线波长须在380—780 nm')
        else:
            if not isinstance(items,list) or not 1<=len(items)<=40: raise ValueError('自定义谱线数量为1—40')
            parsed = []
            for v in items:
                if not isinstance(v,list) or len(v)!=2 or isinstance(v[0],bool) or isinstance(v[1],bool):
                    raise ValueError('自定义格式为 [[波长,强度],...]；波长380—780，强度0—10且非零')
                try:
                    w, a = float(v[0]), float(v[1])
                except (TypeError, ValueError) as exc:
                    raise ValueError('自定义格式为 [[波长,强度],...]；波长380—780，强度0—10且非零') from exc
                if not math.isfinite(w+a) or not 380<=w<=780 or not 0<a<=10:
                    raise ValueError('自定义格式为 [[波长,强度],...]；波长380—780，强度0—10且非零')
                parsed.append([w,a])
            items = parsed
        p[key]=items
    return p

def position(w,p,order=None):
    m = p['order'] if order is None else order
    s = m*w*p['density']*1e-6
    if abs(s)>=1: return None
    return p['distance']*10*s/math.sqrt(1-s*s)

def dispersion(w,p):
    s = p['order']*w*p['density']*1e-6
    if p['order']==0 or abs(s)>=1: return None
    return abs(p['distance']*10*p['order']*p['density']*1e-6/(1-s*s)**1.5)

def resolution(w,p):
    r=abs(p['order'])*p['density']*p['illumination']
    dx=dispersion(w,p)
    if not r or dx is None: return dict(R=r,grating_nm=None,slit_nm=None,pixel_nm=None,effective_nm=None)
    gr=w/r
    sl=p['slit']*(p['distance']*10)/p['focal']/dx
    if p.get('model')=='finite':
        sl=p['slit']/p['focal']/(abs(p['order'])*p['density']*1e-6)
    px=p['detector']/p['pixels']/dx
    # FWHM-equivalent pixel box variance, not a Rayleigh resolution claim.
    effective=math.sqrt(gr*gr+sl*sl+(2.35482*px/math.sqrt(12))**2)
    if p.get('model')=='finite':
        effective=math.sqrt((0.8859*gr)**2+(2.35482*sl/math.sqrt(12))**2+(2.35482*px/math.sqrt(12))**2)
    return dict(R=r,grating_nm=gr,slit_nm=sl,pixel_nm=px,effective_nm=effective)

def source_lines(p):
    kind=p['source']
    if kind in REFERENCES: return REFERENCES[kind]['lines']
    if kind=='mono': return [[p['wavelength'],1]]
    if kind=='pair': return [[v,1] for v in p['pair']]
    if kind=='custom': return p['custom']
    # Planck spectral radiance per wavelength bin. Wavelength quadrature spacing = 1nm.
    values=[[float(w),1/(w*1e-9)**5/math.expm1(0.01438776877/(w*1e-9*p['temperature']))] for w in range(380,781)]
    maximum=max(a for _,a in values)
    return [[w,a/maximum] for w,a in values]

def detector(p,lines,noise=0):
    if p.get('model')=='finite' or p.get('source')=='continuous':
        from advanced import optical_detector
        return optical_detector(p,lines,noise)
    n=p['pixels']; step=p['detector']/n
    xx=[p['center']-p['detector']/2+(i+0.5)*step for i in range(n)]
    yy=[0.0]*n
    for w,a in lines:
        x0=position(w,p)
        if x0 is None: continue
        rr=resolution(w,p); dx=dispersion(w,p)
        if dx:
            sigma=math.hypot(rr['grating_nm']*dx,p['slit']*p['distance']*10/p['focal'])/2.35482
        else: sigma=p['slit']*p['distance']*10/p['focal']/2.35482
        # Gaussian integral over each pixel (erf), preserving line flux.
        left=max(0,int((x0-8*sigma-(xx[0]-step/2))/step))
        right=min(n,int((x0+8*sigma-(xx[0]-step/2))/step)+1)
        for i in range(left,right):
            yy[i]+=a*0.5*(math.erf((xx[i]+step/2-x0)/(math.sqrt(2)*sigma))-math.erf((xx[i]-step/2-x0)/(math.sqrt(2)*sigma)))
    # Do not amplify negligible off-detector Gaussian tails to full brightness.
    if sum(yy)<sum(a for _,a in lines)*1e-6: yy=[0.0]*n
    raw=yy[:]; scale=max(yy,default=0)
    if scale>0: yy=[v/scale for v in yy]
    if noise: yy=[max(0,v+random.gauss(0,noise)) for v in yy]
    ww=[x/math.hypot(x,p['distance']*10)/(p['order']*p['density']*1e-6) if p['order'] else None for x in xx]
    return dict(x_mm=xx,wavelength_nm=ww,intensity=yy,raw_intensity=raw,received_weight=sum(raw),normalization_scale=scale)

def peaks(data,p):
    y=data['intensity']; found=[]
    for i in range(1,len(y)-1):
        w=data['wavelength_nm'][i]
        if w is not None and 380<=w<=780 and y[i]>0.08 and y[i]>y[i-1] and y[i]>=y[i+1]:
            found.append(dict(wavelength_nm=w,intensity=y[i],pixel=i))
    kept=[]
    for peak in sorted(found,key=lambda a:-a['intensity']):
        tolerance=max(0.1,(resolution(peak['wavelength_nm'],p)['effective_nm'] or 1)*0.6)
        if all(abs(peak['wavelength_nm']-v['wavelength_nm'])>tolerance for v in kept): kept.append(peak)
    return sorted(kept[:40],key=lambda a:a['wavelength_nm'])

def reference_templates(p):
    return {key:detector({**p,'source':key,'noise':0},ref['lines'],0)['intensity'] for key,ref in REFERENCES.items()}

def identify(data,p,templates=None):
    visible=[i for i,w in enumerate(data['wavelength_nm']) if w is not None and 380<=w<=780]
    observed=[data['intensity'][i] for i in visible]
    if not visible or max(observed,default=0)<0.08: return dict(label='无法识别：无有效可见光信号',scores=[],peaks=[])
    obs_sq=sum(a*a for a in observed)
    scores=[]
    for key,ref in REFERENCES.items():
        full=templates[key] if templates is not None and key in templates else detector({**p,'source':key,'noise':0},ref['lines'],0)['intensity']
        model=[full[i] for i in visible]
        denom=math.sqrt(sum(a*a for a in model)*obs_sq)
        score=sum(a*b for a,b in zip(model,observed))/denom if denom else 0
        scores.append(dict(id=key,name=ref['name'],score=score))
    scores.sort(key=lambda a:-a['score'])
    margin=scores[0]['score']-scores[1]['score']
    label=scores[0]['name'] if scores[0]['score']>=0.8 and margin>=0.05 else '未知或存在歧义'
    return dict(label=label,scores=scores,margin=margin,peaks=peaks(data,p),
                method='同参数仪器响应模板的余弦相似度；阈值0.8且领先0.05。分数不是概率，阈值未经实验标定。')

def simulate(p,do_identify=True):
    lines=source_lines(p); data=detector(p,lines,p['noise']); rows=[]
    for w,a in lines:
        if p['source']=='continuous': break
        for m in sorted(set([-1,0,1,p['order']])):
            x=position(w,p,m)
            rows.append(dict(wavelength=w,intensity=a,order=m,x_mm=x,
                             angle_deg=math.degrees(math.asin(m*w*p['density']*1e-6)) if x is not None else None,
                             captured=x is not None and abs(x-p['center'])<=p['detector']/2))
    bounds=[position(w,p) for w in (380,780)]
    coverage=all(x is not None and abs(x-p['center'])<=p['detector']/2 for x in bounds) and p['order']!=0
    rr=resolution(p['wavelength'],p)
    pair_mid=sum(p['pair'])/2; pr=resolution(pair_mid,p)
    gap=abs(p['pair'][1]-p['pair'][0]); pw=pr['effective_nm']
    # Equal Gaussian peaks develop two continuous maxima above 2 sigma.
    two_peak=pw is not None and gap>2*pw/2.35482
    pair_visible=all((x:=position(w,p)) is not None and abs(x-p['center'])<p['detector']/2 for w in p['pair']) and p['order']!=0
    warnings=[]
    if not coverage: warnings.append('当前探测器不能完整覆盖380—780 nm；请调节中心、宽度、线密度或距离。')
    if p['order']==0: warnings.append('零级光叠加于原点，不能按位置反演波长或进行光谱识别。')
    if p['source']=='continuous': warnings.append('连续谱按像素波长边界积分，采用光谱相对仪器响应缓慢变化的近似；不用于窄吸收线或边缘展宽研究。')
    if p.get('model')=='finite': warnings.append('改进模型：局部sinc²主峰及旁瓣、有限狭缝角度积分；截断±20个第一零点间隔，不含多级次叠加。等效峰宽仅为比较指标，不是实测FWHM；高斯双峰条件不适用。')
    if any(position(w,p) is None for w,_ in lines): warnings.append('部分波长的所选级次不存在或趋于掠射，已从探测器计算中排除。')
    analysis=None
    if p['source']=='pair':
        from research import analyze_pair
        analysis=analyze_pair(p,data)
    return dict(parameters=p,data=data,lines=lines,positions=rows,resolution=rr,coverage=coverage,curve_analysis=analysis,
                pair=dict(gap_nm=gap,**pr,theoretical=pr['grating_nm'] is not None and gap>=pr['grating_nm'],
                          gaussian_two_peak=two_peak if p.get('model')!='finite' else None,captured=pair_visible,
                          sampled_peaks=len(peaks(data,p)) if p['source']=='pair' else None),
                recognition=identify(data,p) if do_identify and p['order'] else None,warnings=warnings)

def double_slit(p):
    lam=p['wavelength']*1e-9; L=p['distance']/100; a=p['separation']/1000
    spacing=lam*L/a*1000
    xx=[-10+i*20/1200 for i in range(1201)]
    yy=[math.cos(math.pi*a*(x/1000)/math.hypot(L,x/1000)/lam)**2 for x in xx]
    return dict(spacing_mm=spacing,x_mm=xx,intensity=yy,approximation='间距公式采用远场小角近似；曲线使用sinθ=x/√(L²+x²)，等振幅双点缝，不含单缝包络。')

def compare(p):
    variants=[('宽范围',dict(density=300,slit=0.1,illumination=10)),
              ('均衡',dict(density=600,slit=0.05,illumination=15)),
              ('高线密度',dict(density=1000,slit=0.05,illumination=25))]
    rows=[]
    for name,patch in variants:
        q={**p,**patch}; bounds=[position(w,q) for w in (380,780)]
        rr=resolution(p['wavelength'],q)
        full=q['order']!=0 and all(x is not None and abs(x-q['center'])<=q['detector']/2 for x in bounds)
        rows.append(dict(name=name,parameters=q,coverage=full,required_span_mm=abs(bounds[1]-bounds[0]) if None not in bounds else None,
                         throughput_proxy=q['slit']/0.05,**rr))
    candidates=[r for r in rows if r['coverage'] and r['effective_nm'] is not None]
    best=min(candidates,key=lambda r:r['effective_nm'])['name'] if candidates else None
    return dict(rows=rows,recommendation=f'在完整可见光覆盖约束下，{best}方案的估算峰宽最小。' if best else '三组方案均未覆盖完整可见光；先扩大探测器范围或调整位置。',
                note='仅比较这三组候选；光通量代理=狭缝宽度/0.05mm，假设照明和接收条件一致，未模拟效率、像差及真实光度。')
