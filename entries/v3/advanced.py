"""Stage 1: finite-aperture local model and reproducible numerical experiments.
Public lengths follow physics.py. Standard-library only.
"""
import math
import random
from functools import lru_cache
from datetime import datetime, timezone
import physics as ph

VERSION='stage2-2026.12'

def stamp(result):
    return dict(version=VERSION,created_at=datetime.now(timezone.utc).isoformat(),**result)

def number(raw,key,default,lo,hi):
    v=float(raw.get(key,default))
    if not math.isfinite(v) or not lo<=v<=hi: raise ValueError(f'{key}需在{lo}—{hi}之间')
    return v

# Numerical CDF of a normalized local sinc^2 line, truncated to +-20 zeros.
_STEP=0.005
_GRID=[-20+i*_STEP for i in range(8001)]
_VAL=[(math.sin(math.pi*t)/(math.pi*t))**2 if t else 1 for t in _GRID]
_CDF=[0.0]
for _i in range(1,len(_GRID)):
    _CDF.append(_CDF[-1]+(_VAL[_i-1]+_VAL[_i])*_STEP/2)
_AREA=_CDF[-1]
_CDF=[v/_AREA for v in _CDF]
_ICDF=[0.0]
for _i in range(1,len(_CDF)):
    _ICDF.append(_ICDF[-1]+(_CDF[_i-1]+_CDF[_i])*_STEP/2)

def cdf(t):
    if t<=-20: return 0.0
    if t>=20: return 1.0
    a=(t+20)/_STEP; i=int(a); r=a-i
    return _CDF[i]*(1-r)+_CDF[i+1]*r

def integrated_cdf(t):
    if t<=-20: return 0.0
    if t>=20: return _ICDF[-1]+t-20
    a=(t+20)/_STEP; i=int(a); r=a-i
    # Integrate the piecewise-linear CDF locally.
    return _ICDF[i]+_STEP*(_CDF[i]*r+(_CDF[i+1]-_CDF[i])*r*r/2)

@lru_cache(maxsize=12)
def _kernel_tables(half,step):
    n=math.ceil(2*half/step); step=2*half/n
    vals=[]
    for i in range(n+1):
        t=-half+i*step
        vals.append((math.sin(math.pi*t)/(math.pi*t))**2 if abs(t)>1e-14 else 1.0)
    c=[0.0]
    for i in range(n): c.append(c[-1]+(vals[i]+vals[i+1])*step/2)
    area=c[-1]; c=[v/area for v in c]; integral=[0.0]
    for i in range(n): integral.append(integral[-1]+(c[i]+c[i+1])*step/2)
    return n,step,tuple(c),tuple(integral),area

@lru_cache(maxsize=12)
def kernel(half,step):
    n,step,c,integral,area=_kernel_tables(half,step)
    def evaluate(t):
        if t<=-half: return 0.0
        if t>=half: return integral[-1]+t-half
        a=(t+half)/step; i=min(n-1,int(a)); r=a-i
        return integral[i]+step*(c[i]*r+(c[i+1]-c[i])*r*r/2)
    return evaluate,area

@lru_cache(maxsize=12)
def kernel_cdf(half,step):
    n,step,c,_,_=_kernel_tables(half,step)
    def evaluate(t):
        if t<=-half: return 0.0
        if t>=half: return 1.0
        a=(t+half)/step; i=min(n-1,int(a)); r=a-i
        return c[i]*(1-r)+c[i+1]*r
    return evaluate

def optical_detector(p,lines,noise):
    half=p.get('_kernel_half',20); grid=p.get('_kernel_step',.005)
    integrate,kernel_area=kernel(half,grid)
    n=p['pixels']; step=p['detector']/n; L=p['distance']*10
    edge=p['center']-p['detector']/2
    xx=[edge+(i+.5)*step for i in range(n)]; yy=[0.0]*n
    def wave(x): return x/math.hypot(x,L)/(p['order']*p['density']*1e-6) if p['order'] else None
    ww=[wave(x) for x in xx]
    if p['source']=='continuous' and p['order']:
        def B(w): return w**-5/math.expm1(0.01438776877/(w*1e-9*p['temperature']))
        # Smooth-source approximation: integrate radiance over actual pixel wavelength boundaries.
        for i in range(n):
            a,b=sorted([wave(edge+i*step),wave(edge+(i+1)*step)])
            a=max(380,a); b=min(780,b)
            if a<b: yy[i]=(b-a)*(B(a)+4*B((a+b)/2)+B(b))/6
    else:
        if p['source']=='continuous': lines=[[550,sum(a for _,a in lines)]]
        for w,a in lines:
            x0=ph.position(w,p)
            if x0 is None: continue
            if not p['order']:
                width=p['slit']*L/p['focal']
                for i in range(n): yy[i]+=a*max(0,min(edge+(i+1)*step,width/2)-max(edge+i*step,-width/2))/width
                continue
            width0=ph.dispersion(w,p)*w/(abs(p['order'])*p['density']*p['illumination'])
            # Uniform slit with local angular mapping, including cos(beta)^-3.
            # Convolve analytically using an integrated CDF; no sparse-ray comb artifacts.
            sb=p['order']*w*p['density']*1e-6
            slit_width=L*p['slit']/p['focal']/(1-sb*sb)**1.5
            ratio=slit_width/width0
            def response_cdf(x):
                t=(x-x0)/width0
                return (integrate(t+ratio/2)-integrate(t-ratio/2))/ratio
            support=half*width0+slit_width/2
            first=max(0,math.floor((x0-support-edge)/step))
            last=min(n,math.ceil((x0+support-edge)/step))
            for i in range(first,last):
                yy[i]+=a*max(0,response_cdf(edge+(i+1)*step)-response_cdf(edge+i*step))
        # Do not amplify negligible off-detector tails to full brightness.
        if sum(yy)<sum(a for _,a in lines)*1e-6: yy=[0.0]*n
    raw=yy[:]; scale=max(yy,default=0)
    if scale>0: yy=[v/scale for v in yy]
    if noise: yy=[max(0,v+random.gauss(0,noise)) for v in yy]
    return dict(x_mm=xx,wavelength_nm=ww,intensity=yy,raw_intensity=raw,received_weight=sum(raw),normalization_scale=scale,kernel_area=kernel_area)

def validation(p):
    requested=p.copy()
    p=ph.parameters({'model':p['model']})
    rows=[]
    def add(name,expected,actual,unit,tolerance=0.05):
        err=abs(actual-expected)
        relative=err/abs(expected) if expected else None
        rows.append(dict(name=name,reference=expected,actual=actual,unit=unit,case_parameters=q.copy(),
                         relative_error=relative,absolute_error=err,
                         passed=relative<=tolerance if relative is not None else err<=1e-9))
    for w,g,x in [(400,600,49.44513860581975),(500,600,62.897090203315095),(600,600,77.17436331412897),(500,300,30.343304245450415),(500,1000,115.47005383792516)]:
        q={**p,'distance':20,'density':g,'order':1}
        add(f'光栅位置 λ={w}nm g={g}',x,ph.position(w,q),'mm')
    for w,L,a,expected in [(400,20,.5,.16),(500,20,.5,.2),(600,20,.5,.24),(500,10,.5,.1),(500,20,1,.1)]:
        q={**p,'wavelength':w,'distance':L,'separation':a}
        add(f'双缝间距 λ={w} L={L} a={a}',expected,ph.double_slit(q)['spacing_mm'],'mm')
    q={**p,'density':600,'illumination':10,'order':1}
    add('理论分辨本领',6000,ph.resolution(550,q)['R'],'无量纲')
    add('理论最小间隔',550/6000,ph.resolution(550,q)['grating_nm'],'nm')
    # Independent physical invariant checked from the detector's sampled peak.
    q={**q,'source':'mono','wavelength':500,'center':62.897090203315095,'detector':10,'noise':0}
    data=ph.detector(q,[[500,1]],0); i=max(range(q['pixels']),key=lambda i:data['intensity'][i])
    err=abs(data['x_mm'][i]-62.897090203315095); tol=q['detector']/q['pixels']
    rows.append(dict(name='离散峰位定位',reference=62.897090203315095,actual=data['x_mm'][i],unit='mm',absolute_error=err,relative_error=err/62.897090203315095,passed=err<=tol,absolute_tolerance=tol,case_parameters=q.copy()))
    return stamp(dict(parameters=p,requested_parameters=requested,rows=rows,passed=sum(r['passed'] for r in rows),total=len(rows),
                      note='位置参考值为独立预计算常数；双缝及分辨本领另按解析式核对；离散峰位用实际曲线检验。不代表完整精度认证。'))

def optimize(p,raw):
    lo=number(raw,'low',380,380,779.99); hi=number(raw,'high',780,380.01,780)
    if lo>=hi: raise ValueError('范围下限必须小于上限')
    target=number(raw,'target',1,.001,100)
    if not p['order']: raise ValueError('参数设计需要非零级次')
    rows=[]; examined=0
    for g in (300,600,1000):
        for slit in (.05,.1,.2):
            for width in (5,15,25):
                for focal in (100,250,500):
                    for distance in (10,20,30):
                        examined+=1
                        q={**p,'density':g,'slit':slit,'illumination':width,'focal':focal,'distance':distance}
                        xs=[ph.position(w,q) for w in (lo,hi)]
                        if None in xs: continue
                        center=sum(xs)/2; span=abs(xs[1]-xs[0])
                        if span>q['detector']*.98 or abs(center)>500: continue
                        q['center']=center
                        widths=[ph.resolution(w,q)['effective_nm'] for w in (lo,(lo+hi)/2,hi)]
                        worst=max(widths)
                        rows.append(dict(parameters=q,worst_width_nm=worst,span_mm=span,
                                         throughput_proxy=slit/.05,meets_target=worst<=target))
    rows.sort(key=lambda r:(not r['meets_target'],r['worst_width_nm'],-r['throughput_proxy']))
    chosen=[]
    # Preserve diversity of grating density in the first three candidates.
    for g in (300,600,1000):
        candidate=next((r for r in rows if r['parameters']['density']==g),None)
        if candidate: chosen.append(candidate)
    chosen.sort(key=lambda r:(not r['meets_target'],r['worst_width_nm']))
    return stamp(dict(parameters=p,range_nm=[lo,hi],target_nm=target,examined=examined,feasible=len(rows),candidates=chosen,
                      best=rows[0] if rows else None,note='固定探测器宽度、像素数、级次与模型；搜索243组离散候选。目标采用三点局部等效峰宽指标，不等同于严格瑞利分辨判定。中心自动定位；通量仅为狭缝比值代理。'))

def scan(p,raw):
    key=raw.get('key','slit')
    if key not in ('density','slit','illumination','distance','focal','pixels'): raise ValueError('不支持该扫描参数')
    values=raw.get('values',[.05,.1,.2,.5])
    if not isinstance(values,list) or not 2<=len(values)<=16: raise ValueError('扫描需2—16个参数值')
    if not p['order']: raise ValueError('分辨扫描需要非零级次')
    rows=[]; curves=[]
    for value in values:
        try: q=ph.parameters({**p,key:value,'source':'pair','noise':0})
        except (ValueError,TypeError) as exc:
            rows.append(dict(value=value,valid=False,reason=str(exc)));continue
        centers=[ph.position(w,q) for w in q['pair']]
        if None in centers:
            rows.append(dict(value=value,valid=False,reason='至少一条谱线的级次不存在'));continue
        # Keep detector width and pixel count fixed; only translate to follow the pair.
        q['center']=sum(centers)/2
        if abs(q['center'])>500:
            rows.append(dict(value=value,valid=False,reason='中心位置超出可调范围'));continue
        data=ph.detector(q,ph.source_lines(q),0)
        between=[y for x,y in zip(data['x_mm'],data['intensity']) if min(centers)<=x<=max(centers)]
        rr=ph.resolution(sum(q['pair'])/2,q)
        from research import analyze_pair
        analysis=analyze_pair(q,data)
        captured=all(abs(x-q['center'])<=q['detector']/2 for x in centers)
        rows.append(dict(value=value,valid=True,captured=captured,spatial_gap_mm=abs(centers[1]-centers[0]),
                         valley_relative=min(between) if between else None,peaks=len(ph.peaks(data,q)),analysis=analysis,**rr))
        curves.append(dict(value=value,parameters=q,data=data))
    return stamp(dict(parameters=p,key=key,rows=rows,curves=curves,
                      note='无噪声单变量扫描；自动平移探测器跟随双线，不改变探测器宽度。峰谷指标是两条理论中心之间的最低归一化强度，未证明实际可分辨。'))

def least_squares(points,degree):
    # Modified Gram-Schmidt QR; normalized coordinates prevent large pixel powers.
    xs=[x for x,y in points]; center=sum(xs)/len(xs); scale=max(abs(x-center) for x in xs)
    if scale<=0: raise ValueError('标定像素位置必须不同')
    columns=[[( (x-center)/scale )**j for x in xs] for j in range(degree+1)]
    Q=[]; R=[[0.0]*(degree+1) for _ in range(degree+1)]
    for j,col in enumerate(columns):
        v=col[:]
        for i,q in enumerate(Q):
            R[i][j]=sum(a*b for a,b in zip(q,v));v=[a-R[i][j]*b for a,b in zip(v,q)]
        norm=math.sqrt(sum(a*a for a in v))
        if norm<1e-10: raise ValueError('标定点分布退化，无法稳定拟合')
        R[j][j]=norm; Q.append([a/norm for a in v])
    rhs=[sum(qi*y for qi,(_,y) in zip(q,points)) for q in Q]; coef=[0.0]*(degree+1)
    for j in reversed(range(degree+1)): coef[j]=(rhs[j]-sum(R[j][i]*coef[i] for i in range(j+1,degree+1)))/R[j][j]
    return coef,center,scale

def calibration(p,raw):
    if not p['order']: raise ValueError('零级无法进行波长标定')
    degree=int(number(raw,'degree',2,1,3)); shift=number(raw,'shift',2,-20,20)
    seed=int(number(raw,'seed',42,0,1000000)); jitter=number(raw,'jitter',.1,0,2)
    rng=random.Random(seed)
    # Distinct training and hold-out lines span the same calibration range.
    train=[404.66,435.83,546.07,576.96,667.82,706.52]
    hold=[410.17,486.13,501.57,587.56,656.28]
    edge=p['center']-p['detector']/2; step=p['detector']/p['pixels']
    def prepare(w):
        x=ph.position(w,p)
        if x is None or not edge<=x<=edge+p['detector']: return None
        pixel=(x-edge)/step-.5+shift+rng.gauss(0,jitter)
        if not 0<=pixel<p['pixels']: return None
        return pixel,w
    training=[v for w in train if (v:=prepare(w)) is not None]
    testing=[v for w in hold if (v:=prepare(w)) is not None]
    if len(training)<degree+1 or len(testing)<2: raise ValueError('接收谱线不足，请先将探测器覆盖完整可见光')
    coef,center,scale=least_squares(training,degree)
    def predict(x): return sum(c*((x-center)/scale)**j for j,c in enumerate(coef))
    def rows(points):
        out=[]
        for pixel,w in points:
            x=edge+(pixel+.5)*step
            geometry=x/math.hypot(x,p['distance']*10)/(p['order']*p['density']*1e-6)
            out.append(dict(pixel=pixel,reference_nm=w,predicted_nm=predict(pixel),residual_nm=predict(pixel)-w,geometry_nm=geometry))
        return out
    tr=rows(training); te=rows(testing)
    rmse=math.sqrt(sum(r['residual_nm']**2 for r in te)/len(te))
    baseline=math.sqrt(sum((r['geometry_nm']-r['reference_nm'])**2 for r in te)/len(te))
    return stamp(dict(parameters=p,degree=degree,seed=seed,shift_pixels=shift,jitter_pixels=jitter,
                      coefficients=coef,normalization=dict(center=center,scale=scale),training=tr,holdout=te,
                      holdout_rmse_nm=rmse,uncalibrated_rmse_nm=baseline,
                      note='合成标定实验：从几何位置添加像素零点偏移与高斯定位扰动。不是自动从实测光谱提峰；测试谱线未参与拟合。多项式仅在训练点覆盖区间内使用。'))
