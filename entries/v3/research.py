"""Stage 2 analyses: explicit criteria, synthetic studies, calibration and bundles."""
import math
import random
import csv
import io
import json
import zipfile
import base64
import physics as ph
import advanced as ad

def integer(raw,key,default,lo,hi):
    v=ad.number(raw,key,default,lo,hi)
    if v!=int(v): raise ValueError(f'{key}必须为整数')
    return int(v)

def sampled_peak(data,index):
    y=data['intensity']; x=data['x_mm']; peak=y[index]; half=peak/2
    left=index;right=index
    while left>0 and y[left]>half: left-=1
    while right<len(y)-1 and y[right]>half: right+=1
    def cross(i,j):
        if y[i]==y[j]: return x[i]
        return x[i]+(half-y[i])*(x[j]-x[i])/(y[j]-y[i])
    width=None
    if left<index<right and y[left]<=half and y[right]<=half:
        width=abs(cross(right-1,right)-cross(left,left+1))
    return dict(pixel=index,x_mm=x[index],wavelength_nm=data['wavelength_nm'][index],height=peak,fwhm_mm=width)

def analyze_pair(p,data=None):
    if not p['order']: return dict(status='不适用：零级不分光',resolved=None,peaks=[])
    if len(set(p['pair']))!=2: return dict(status='不适用：两个波长相同',resolved=None,peaks=[])
    centers=[ph.position(w,p) for w in p['pair']]
    if None in centers: return dict(status='不适用：级次不存在',resolved=None,peaks=[])
    bounds=(p['center']-p['detector']/2,p['center']+p['detector']/2)
    if not all(bounds[0]<x<bounds[1] for x in centers): return dict(status='数据不足：目标谱线未完整接收',resolved=None,peaks=[])
    if data is None: data=ph.detector({**p,'source':'pair'},[[w,1] for w in p['pair']],0)
    x=data['x_mm'];y=data['intensity'];gap=abs(centers[1]-centers[0]);pitch=p['detector']/p['pixels']
    if gap<2*pitch: return dict(status='采样不足：双线中心间距小于2像素',resolved=None,peaks=[],gap_pixels=gap/pitch)
    # Search a restricted neighborhood of each expected main peak, avoiding distant sidelobes.
    local=[i for i in range(1,len(y)-1) if y[i]>y[i-1] and y[i]>=y[i+1] and y[i]>.08]
    chosen=[]
    for c in centers:
        candidates=[i for i in local if abs(x[i]-c)<=.45*gap]
        if not candidates: return dict(status='当前曲线未形成两个目标主峰',resolved=False,peaks=[],gap_pixels=gap/pitch)
        chosen.append(min(candidates,key=lambda i:abs(x[i]-c)))
    a,b=sorted(chosen)
    if a==b:return dict(status='当前曲线只有一个目标主峰',resolved=False,peaks=[])
    valley=min(y[a:b+1]); ratio=valley/min(y[a],y[b]); peaks=[sampled_peak(data,i) for i in chosen]
    resolved=ratio<=.8
    return dict(status='达到本项目曲线分辨标准' if resolved else '有双峰但谷深未达到本项目标准',resolved=resolved,
                peaks=peaks,valley_ratio=ratio,valley_depth=1-ratio,gap_pixels=gap/pitch,
                criterion='两目标中心附近各有主峰，中心间距至少2像素，峰间谷值≤较弱峰高的80%；经验教学标准，不是瑞利判据。')

def pair_analysis(p,raw):
    q={**p,'source':'pair','noise':0}; data=ph.detector(q,ph.source_lines(q),0)
    return ad.stamp(dict(parameters=q,data=data,analysis=analyze_pair(q,data)))

def convergence(p,raw):
    w=p['wavelength']; q={**p,'source':'mono','model':'finite','noise':0}
    center=ph.position(w,q)
    if center is None or not q['order']: raise ValueError('收敛实验需要存在的非零级次')
    rr=ph.resolution(w,q); q['center']=center
    # A fixed reception window permits apples-to-apples comparison of truncated kernels.
    q['detector']=min(400,max(2,ph.dispersion(w,q)*rr['effective_nm']*12))
    configs=[(10,.01),(20,.01),(20,.005),(20,.0025),(40,.0025)]
    outputs=[]
    for half,step in configs:
        data=ph.detector({**q,'_kernel_half':half,'_kernel_step':step},[[w,1]],0)
        peak=sampled_peak(data,max(range(q['pixels']),key=lambda i:data['intensity'][i]))
        outputs.append((half,step,data,peak))
    reference=outputs[-1][2]; refsum=sum(reference['raw_intensity']); rows=[]
    for half,step,data,peak in outputs:
        l1=sum(abs(a-b) for a,b in zip(data['raw_intensity'],reference['raw_intensity']))/refsum if refsum else None
        rows.append(dict(half=half,grid_step=step,received_weight=data['received_weight'],
                         untruncated_kernel_area=data['kernel_area'],fwhm_mm=peak['fwhm_mm'],relative_l1_to_reference=l1))
    mirror={**q,'order':-q['order'],'center':-q['center']}
    mirrored=ph.detector(mirror,[[w,1]],0)
    normal=ph.detector(q,[[w,1]],0)
    symmetry=max(abs(a-b) for a,b in zip(normal['intensity'],reversed(mirrored['intensity'])))
    # Independent midpoint angular quadrature of the slit, using a fine kernel CDF.
    fine_cdf=ad.kernel_cdf(40,.0025)
    sb=q['order']*w*q['density']*1e-6; L=q['distance']*10; n=q['pixels']; pitch=q['detector']/n
    edge=q['center']-q['detector']/2
    width0=ph.dispersion(w,q)*w/(abs(q['order'])*q['density']*q['illumination'])
    support=40*width0
    quadrature=[]
    for rays in (81,321):
        out=[0.0]*n
        for j in range(rays):
            alpha=math.atan(q['slit']*((j+.5)/rays-.5)/q['focal'])
            sinbeta=sb-math.sin(alpha)
            if abs(sinbeta)>=1: continue
            cx=L*sinbeta/math.sqrt(1-sinbeta*sinbeta)
            first=max(0,math.floor((cx-support-edge)/pitch))
            last=min(n,math.ceil((cx+support-edge)/pitch))
            if first>=last: continue
            left_cdf=fine_cdf((edge+first*pitch-cx)/width0)
            for i in range(first,last):
                right_cdf=fine_cdf((edge+(i+1)*pitch-cx)/width0)
                out[i]+=(right_cdf-left_cdf)/rays
                left_cdf=right_cdf
        quadrature.append(out)
    quadrature_delta=sum(abs(a-b) for a,b in zip(*quadrature))/max(sum(quadrature[-1]),1e-15)
    local_error=sum(abs(a-b) for a,b in zip(reference['raw_intensity'],quadrature[-1]))/max(sum(quadrature[-1]),1e-15)
    return ad.stamp(dict(parameters=q,rows=rows,symmetry_max_abs=symmetry,angular_quadrature_relative_change=quadrature_delta,
                         local_model_vs_angular_reference_l1=local_error,
                         note='末行是更细数值参考而非精确真值；原始权重保留。接收量≤1仅在单位线强、归一化截断核模型内解释；角度参考81/321点也有离散误差。没有将单个算例推广为全参数域通过。'))

def design(p,raw):
    lo=ad.number(raw,'low',380,380,779.99);hi=ad.number(raw,'high',780,380.01,780)
    if lo>=hi or not p['order']: raise ValueError('需有效波段与非零级次')
    target=ad.number(raw,'target',1,.001,100)
    minflux=ad.number(raw,'min_flux',1,1,4);maxlen=ad.number(raw,'max_length',30,10,30)
    solutions=[]
    for g in (300,600,1000):
      for slit in (.05,.1,.2):
       for W in (5,15,25):
        for f in (100,250,500):
         for L in (10,20,30):
          if L>maxlen or slit/.05<minflux:continue
          q={**p,'density':g,'slit':slit,'illumination':W,'focal':f,'distance':L}
          ends=[ph.position(w,q) for w in (lo,hi)]
          if None in ends:continue
          span=abs(ends[1]-ends[0]);q['center']=sum(ends)/2
          if span>p['detector']*.98 or abs(q['center'])>500:continue
          widths=[ph.resolution(lo+(hi-lo)*i/40,q)['effective_nm'] for i in range(41)]
          solutions.append(dict(parameters=q,width_nm=max(widths),span_mm=span,flux_proxy=slit/.05,length_cm=L,
                                meets_target=max(widths)<=target))
    eligible=[s for s in solutions if s['meets_target']]
    pool=eligible or solutions
    candidates=[]
    selectors=[('分辨优先',lambda s:(s['width_nm'],-s['flux_proxy'],s['length_cm'])),
               ('尺寸优先',lambda s:(s['length_cm'],s['span_mm'],s['width_nm'])),
               ('通量优先',lambda s:(-s['flux_proxy'],s['width_nm'],s['length_cm']))]
    for name,key in selectors:
        if pool:
            item=min(pool,key=key); candidates.append(dict(role=name,**item))
    frontier=[]
    for a in solutions:
        if not any(b['width_nm']<=a['width_nm'] and b['flux_proxy']>=a['flux_proxy'] and b['length_cm']<=a['length_cm'] and
                   (b['width_nm']<a['width_nm'] or b['flux_proxy']>a['flux_proxy'] or b['length_cm']<a['length_cm']) for b in solutions):frontier.append(a)
    return ad.stamp(dict(parameters=p,range_nm=[lo,hi],target_nm=target,min_flux=minflux,max_length=maxlen,
                         feasible=len(solutions),meeting_target=len(eligible),candidates=candidates,frontier=frontier,all_candidates=solutions,
                         note='41个波长点检查估算峰宽；有限离散网格，非连续全局最优。尺寸约束仅代表光栅屏距，未计完整机身和透镜尺寸。通量为狭缝比值代理。若无达标方案，候选明确标记为未达标；不同偏好可能推荐同一组参数。'))

def calibration_fit(p,raw):
    degree=integer(raw,'degree',2,1,3)
    train=raw.get('training',[]);hold=raw.get('holdout',[])
    def parse(items):
        if not isinstance(items,list) or not 1<=len(items)<=100: raise ValueError('每组需1—100个[像素,波长]点')
        result=[]
        for point in items:
            if not isinstance(point,list) or len(point)!=2:raise ValueError('标定点格式必须为[像素,波长]')
            x,w=map(float,point)
            if not math.isfinite(x+w) or not 0<=x<p['pixels'] or not 380<=w<=780:raise ValueError('标定点超出像素或波长范围')
            result.append((x,w))
        if len(set(x for x,w in result))!=len(result):raise ValueError('同组像素位置不能重复')
        return result
    train=parse(train);hold=parse(hold)
    if len(train)<degree+2 or len(hold)<2:raise ValueError('拟合点至少阶数+2个，独立验证点至少2个')
    if set(w for x,w in train)&set(w for x,w in hold) or set(x for x,w in train)&set(x for x,w in hold):raise ValueError('拟合与验证点必须独立')
    coef,center,scale=ad.least_squares(train,degree)
    def predict(x):return sum(c*((x-center)/scale)**j for j,c in enumerate(coef))
    interval=[min(x for x,w in train),max(x for x,w in train)]
    # Polynomial derivative degree <=2: endpoints and its vertex certify sign over interval.
    ta=(interval[0]-center)/scale;tb=(interval[1]-center)/scale
    probes=[ta,tb]
    if degree==3 and abs(coef[3])>1e-15:
        vertex=-coef[2]/(3*coef[3])
        if ta<vertex<tb:probes.append(vertex)
    derivatives=[sum(j*coef[j]*t**(j-1)/scale for j in range(1,len(coef))) for t in probes]
    monotonic=all(v>0 for v in derivatives) or all(v<0 for v in derivatives)
    def residual(points):return [dict(pixel=x,reference_nm=w,predicted_nm=predict(x),residual_nm=predict(x)-w,in_range=interval[0]<=x<=interval[1]) for x,w in points]
    tr=residual(train);te=residual(hold)
    return ad.stamp(dict(parameters=p,coefficients=coef,normalization=dict(center=center,scale=scale),pixel_interval=interval,
                         training=tr,holdout=te,monotonic=monotonic,degree=degree,
                         holdout_rmse_nm=math.sqrt(sum(a['residual_nm']**2 for a in te)/len(te)),
                         max_abs_holdout_nm=max(abs(a['residual_nm']) for a in te),
                         note='用户配对参考点；未自动验证元素归属。只在训练像素区间内应用，几何参数改变即失效。验证区间外点标记为外推。'))

def evaluate_calibration(cal,p,pixels):
    if not isinstance(cal,dict):raise ValueError('标定对象无效')
    cal_params=cal.get('parameters')
    if not isinstance(cal_params,dict):raise ValueError('标定参数无效')
    required=('density','distance','order','center','detector','pixels','focal','slit','illumination','model')
    if any(cal_params.get(k)!=p.get(k) for k in required):raise ValueError('仪器参数已改变，需重新标定')
    if not cal.get('monotonic'):raise ValueError('标定映射不单调，禁止应用')
    coef=cal.get('coefficients');norm=cal.get('normalization');interval=cal.get('pixel_interval')
    if not isinstance(coef,list) or not 2<=len(coef)<=4 or any(not math.isfinite(float(v)) for v in coef):raise ValueError('标定系数无效')
    if not isinstance(norm,dict) or not isinstance(interval,(list,tuple)) or len(interval)!=2:raise ValueError('标定区间或坐标归一化无效')
    try:
        center=float(norm['center']);scale=float(norm['scale']);lo=float(interval[0]);hi=float(interval[1])
    except (KeyError,TypeError,ValueError) as exc:
        raise ValueError('标定区间或坐标归一化无效') from exc
    if not math.isfinite(center) or not math.isfinite(scale) or scale<=0 or not 0<=lo<hi<p['pixels']:raise ValueError('标定区间或坐标归一化无效')
    degree=len(coef)-1;ta=(lo-center)/scale;tb=(hi-center)/scale;probes=[ta,tb]
    if degree==3 and abs(coef[3])>1e-15:
        vertex=-coef[2]/(3*coef[3])
        if ta<vertex<tb:probes.append(vertex)
    slopes=[sum(j*coef[j]*t**(j-1)/scale for j in range(1,len(coef))) for t in probes]
    if not (all(v>0 for v in slopes) or all(v<0 for v in slopes)):raise ValueError('加载的映射不单调')
    return [sum(c*((x-center)/scale)**j for j,c in enumerate(coef)) if lo<=x<=hi else None for x in pixels]

def _validate_wavelengths(values,n,message):
    if not isinstance(values,list) or len(values)!=n:raise ValueError(message)
    validated=[]
    for v in values:
        if v is None:
            validated.append(None)
        elif isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v):
            validated.append(float(v))
        else:
            raise ValueError(message)
    return validated

def apply_calibration(p,raw):
    if not isinstance(raw,dict):raise ValueError('选项须为JSON对象')
    cal=raw.get('calibration');data=raw.get('data')
    if not isinstance(cal,dict) or not isinstance(data,dict):raise ValueError('缺少标定或数据')
    intensity=data.get('intensity');x_mm=data.get('x_mm')
    if not isinstance(intensity,list) or not isinstance(x_mm,list) or len(intensity)!=p['pixels'] or len(x_mm)!=p['pixels']:raise ValueError('曲线长度与仪器像素数不一致')
    n=len(intensity)
    if 'geometric_wavelength_nm' in data and data['geometric_wavelength_nm'] is not None:
        geometric=_validate_wavelengths(data['geometric_wavelength_nm'],n,'几何波长数据无效或长度与仪器像素数不一致')
    else:
        geometric=_validate_wavelengths(data.get('wavelength_nm'),n,'缺少有效的原始波长数据')
    calibrated=evaluate_calibration(cal,p,list(range(n)))
    return ad.stamp(dict(parameters=p,calibration=cal,data={**data,'geometric_wavelength_nm':geometric,'wavelength_nm':calibrated},
                         note='区间外像素波长设为空，禁止外推；原几何波长保留在geometric_wavelength_nm。'))

def imported_spectrum(p,raw):
    if not isinstance(raw,dict):raise ValueError('选项须为JSON对象')
    text=raw.get('csv','')
    if not isinstance(text,str) or len(text)>600000:raise ValueError('CSV大小超过限制')
    points=[]
    for row in csv.reader(io.StringIO(text.lstrip('\ufeff'))):
        if len(row)<2 or row[0].strip().startswith('#'):continue
        try: x,y=float(row[0]),float(row[1])
        except ValueError:
            if not points:continue
            raise ValueError('CSV包含非数字行')
        if not math.isfinite(x+y) or x!=int(x) or not 0<=x<p['pixels'] or y<0:raise ValueError('需非负强度及有效整数像素')
        points.append((int(x),y))
    if len(points)!=p['pixels'] or set(x for x,y in points)!=set(range(p['pixels'])):raise ValueError('CSV必须包含从0开始的全部像素，每个像素一次')
    points.sort();rawy=[y for x,y in points];scale=max(rawy)
    if scale<=0:raise ValueError('导入曲线无正信号')
    step=p['detector']/p['pixels'];xx=[p['center']-p['detector']/2+(i+.5)*step for i in range(p['pixels'])]
    ww=[x/math.hypot(x,p['distance']*10)/(p['order']*p['density']*1e-6) if p['order'] else None for x in xx]
    data=dict(x_mm=xx,wavelength_nm=ww,intensity=[v/scale for v in rawy],raw_intensity=rawy)
    peaks=ph.peaks(data,p)
    return ad.stamp(dict(parameters=p,data=data,peaks=peaks,source='用户导入CSV',note='峰值为候选，需手动填写参考波长；不能将像素值列误当作波长。'))

def recognition_study(p,raw):
    if not p['order']:raise ValueError('识别实验需要非零级次')
    perclass=integer(raw,'per_class',2,2,10);seed=integer(raw,'seed',2026,0,1000000)
    levels=raw.get('levels',[0,.01,.05])
    if not isinstance(levels,list) or not 1<=len(levels)<=5:raise ValueError('需1—5档噪声')
    levels=[ad.number({'v':v},'v',0,0,.2) for v in levels]
    split=raw.get('split','test')
    if split not in ('development','test'):raise ValueError('无效数据分组')
    rng=random.Random(seed+(0 if split=='development' else 10000019))
    classes=list(ph.REFERENCES);templates=ph.reference_templates(p);results=[]
    def classify(lines,noise,source):
        q={**p,'source':source,'noise':0}
        data=ph.detector(q,lines,0)
        data={**data,'intensity':[max(0,y+rng.gauss(0,noise)) for y in data['intensity']]}
        return data,ph.identify(data,q,templates=templates)
    for noise in levels:
        rows=[];matrix={key:{other:0 for other in classes+['reject']} for key in classes}
        for key in classes:
            ref=ph.REFERENCES[key]
            for i in range(perclass):
                lines=[[w,a*rng.uniform(.75,1.25)] for w,a in ref['lines']]
                data,r=classify(lines,noise,key)
                predicted=r['scores'][0]['id'] if r['scores'] and r['label']==r['scores'][0]['name'] else 'reject'
                matrix[key][predicted]+=1
                row=dict(actual=key,predicted=predicted,correct=predicted==key,score=r['scores'][0]['score'] if r['scores'] else None)
                if not row['correct']:row['failure_data']=data;row['lines']=lines
                rows.append(row)
        n=len(rows);k=sum(r['correct'] for r in rows);z=1.96;phat=k/n;den=1+z*z/n
        mid=(phat+z*z/(2*n))/den;err=z*math.sqrt(phat*(1-phat)/n+z*z/(4*n*n))/den
        outsiders=[('连续谱',[], 'continuous'),('自定义单线',[[525,1]],'custom'),('混合谱',ph.REFERENCES['hydrogen']['lines']+ph.REFERENCES['mercury']['lines'],'custom')]
        rejected=[]
        for name,lines,kind in outsiders:
            data,r=classify(lines,noise,kind)
            reject=r['label'] not in [v['name'] for v in ph.REFERENCES.values()]
            rejected.append(dict(name=name,rejected=reject,label=r['label'],data=data))
        results.append(dict(noise=noise,n=n,correct=k,accuracy=k/n,wilson_95=[max(0,mid-err),min(1,mid+err)],
                            rejection_rate=sum(r['predicted']=='reject' for r in rows)/n,confusion=matrix,
                            per_class={key:sum(r['correct'] for r in rows if r['actual']==key)/perclass for key in classes},rows=rows,outsiders=rejected))
    return ad.stamp(dict(parameters=p,seed=seed,split=split,per_class=perclass,results=results,
                         thresholds=dict(cosine=.8,margin=.05),note='固定阈值，开发/测试使用分离随机流；测试集仍与参考共享物理模型，仅验证合成闭集性能。不能把更换种子反复挑选的最高分当最终测试结果。外部样本仅3种，不代表完整拒识能力。'))

def experiment_bundle(raw):
    if not isinstance(raw,dict):raise ValueError('实验记录格式无效')
    record=raw.get('record')
    if not isinstance(record,dict) or record.get('schema')!='spectra.experiment.v2':raise ValueError('实验记录格式无效')
    record_json=json.dumps(record,ensure_ascii=False,indent=2,allow_nan=False)
    output=io.BytesIO(); manifest=[]
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('record.json',record_json)
        def visit(node,path='result'):
            if isinstance(node,dict):
                if all(k in node for k in ('x_mm','intensity')):
                    out=io.StringIO();writer=csv.writer(out)
                    wave=node.get('wavelength_nm') or [];rw=node.get('raw_intensity') or []
                    has_geo='geometric_wavelength_nm' in node
                    geo=(node.get('geometric_wavelength_nm') or []) if has_geo else []
                    if has_geo:
                        writer.writerow(['pixel','x_mm','wavelength_nm','geometric_wavelength_nm','relative_intensity','raw_weight'])
                    else:
                        writer.writerow(['pixel','x_mm','wavelength_nm','relative_intensity','raw_weight'])
                    for i,(x,y) in enumerate(zip(node['x_mm'],node['intensity'])):
                        w=wave[i] if i<len(wave) and wave[i] is not None else ''
                        r=rw[i] if i<len(rw) and rw[i] is not None else ''
                        if has_geo:
                            g=geo[i] if i<len(geo) and geo[i] is not None else ''
                            writer.writerow([i,x,w,g,y,r])
                        else:
                            writer.writerow([i,x,w,y,r])
                    filename=path.replace('/','_')+'.csv';archive.writestr(filename,'\ufeff'+out.getvalue());manifest.append(filename)
                for key,value in node.items():visit(value,path+'_'+str(key))
            elif isinstance(node,list):
                for i,value in enumerate(node):
                    if isinstance(value,(dict,list)):visit(value,path+'_'+str(i))
        visit(record.get('result'))
        for i,img in enumerate(record.get('images',[])[:15]):
            if not isinstance(img,str) or not img.startswith('data:image/png;base64,'):raise ValueError('仅接受PNG图表')
            payload=base64.b64decode(img.split(',',1)[1],validate=True)
            if len(payload)>2000000 or not payload.startswith(b'\x89PNG\r\n\x1a\n'):raise ValueError('无效PNG图表')
            archive.writestr(f'chart_{i+1}.png',payload)
        archive.writestr('README.txt','UTF-8数据包。record.json保留完整参数、计算结果和备注。CSV是原始数组导出；原始权重是模型相对积分量，不是实测瓦特。图表PNG可从网页单独下载。\n'+ '\n'.join(manifest))
    return output.getvalue()
