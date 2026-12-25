import sys, json, math, io, csv, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import physics as ph, advanced as ad, research as re
summary={}
for model in ('gaussian','finite'):
    for L in (10,20,30):
        v=ad.validation(ph.parameters({'model':model,'distance':L,'slit':1,'focal':20,'pixels':256}))
        assert v['passed']==v['total']==13
    p=ph.parameters({'model':model})
    design=re.design(p,{})
    assert design['meeting_target']>0 and len(design['candidates'])==3
    for a in design['candidates']:
        assert a['flux_proxy']>=1 and a['length_cm']<=30 and a['meets_target']
    impossible=re.design(p,{'target':.001})
    assert impossible['meeting_target']==0 and all(not a['meets_target'] for a in impossible['candidates'])
    study=re.recognition_study(p,{'levels':[0,.01,.05]})
    repeat=re.recognition_study(p,{'levels':[0,.01,.05]})
    assert study['results']==repeat['results']
    assert all(a['n']==10 for a in study['results'])
    q=ph.parameters({**p,'source':'pair','focal':500,'detector':2,'pixels':2048})
    q['center']=sum(ph.position(w,q) for w in q['pair'])/2
    pair=re.pair_analysis(q,{})
    assert pair['analysis']['resolved'] is True,pair['analysis']
    bad=re.analyze_pair({**q,'center':0})
    assert bad['resolved'] is None
    scan=ad.scan(p,{'key':'slit','values':[.05,2,.5]})
    assert not scan['rows'][1]['valid'] and 'analysis' in scan['rows'][0]
    summary[model]={'validation_all_screen_distances':'13/13 at 10,20,30cm',
                    'design_candidates':len(design['candidates']),'recognition_accuracy':[(a['noise'],a['accuracy']) for a in study['results']],
                    'pair_analysis':pair['analysis']}
p=ph.parameters({})
synthetic=ad.calibration(p,{})
cal=re.calibration_fit(p,{'training':[[a['pixel'],a['reference_nm']] for a in synthetic['training']],
                         'holdout':[[a['pixel'],a['reference_nm']] for a in synthetic['holdout']]})
assert cal['monotonic']
data=ph.simulate(p,False)['data']
applied=re.apply_calibration(p,{'calibration':cal,'data':data})
assert any(a is None for a in applied['data']['wavelength_nm'])
assert applied['data']['geometric_wavelength_nm']==data['wavelength_nm']
assert all(a is not None for a in applied['data']['geometric_wavelength_nm'])
applied_twice=re.apply_calibration(p,{'calibration':cal,'data':applied['data']})
assert applied_twice['data']['geometric_wavelength_nm']==data['wavelength_nm']
assert all(a is not None for a in applied_twice['data']['geometric_wavelength_nm'])
assert any(a is None for a in applied_twice['data']['wavelength_nm'])
missing_wave_data={k:v for k,v in data.items() if k!='wavelength_nm'}
try:re.apply_calibration(p,{'calibration':cal,'data':missing_wave_data})
except ValueError:pass
else:raise AssertionError('missing wavelength_nm accepted')
partial_none_wave=[None]+data['wavelength_nm'][1:]
applied_partial_none=re.apply_calibration(p,{'calibration':cal,'data':{**data,'wavelength_nm':partial_none_wave}})
assert applied_partial_none['data']['geometric_wavelength_nm']==partial_none_wave
applied_partial_none_twice=re.apply_calibration(p,{'calibration':cal,'data':applied_partial_none['data']})
assert applied_partial_none_twice['data']['geometric_wavelength_nm']==partial_none_wave
for bad_elem in ('not-a-wavelength','500',True,False,{},[],float('nan'),float('inf'),float('-inf')):
    bad_first_wave=[bad_elem]+data['wavelength_nm'][1:]
    try:re.apply_calibration(p,{'calibration':cal,'data':{**data,'wavelength_nm':bad_first_wave}})
    except ValueError:pass
    else:raise AssertionError(f'invalid initial wavelength_nm element accepted: {bad_elem!r}')
    bad_repeat_geo=[bad_elem]+applied['data']['geometric_wavelength_nm'][1:]
    try:re.apply_calibration(p,{'calibration':cal,'data':{**applied['data'],'geometric_wavelength_nm':bad_repeat_geo}})
    except ValueError:pass
    else:raise AssertionError(f'invalid repeated geometric_wavelength_nm element accepted: {bad_elem!r}')
for bad_arr in (['not-a-wavelength']*p['pixels'],):
    try:re.apply_calibration(p,{'calibration':cal,'data':{**data,'wavelength_nm':bad_arr}})
    except ValueError:pass
    else:raise AssertionError('all-string wavelength_nm accepted')
    try:re.apply_calibration(p,{'calibration':cal,'data':{**applied['data'],'geometric_wavelength_nm':bad_arr}})
    except ValueError:pass
    else:raise AssertionError('all-string geometric_wavelength_nm accepted')
for bad_obj in (None,[],'bad',123):
    for label,fn in [
        ('parameters',lambda b=bad_obj:ph.parameters(b)),
        ('number',lambda b=bad_obj:ad.number(b,'low',380,380,780)),
        ('scan',lambda b=bad_obj:ad.scan(p,b)),
        ('calibration',lambda b=bad_obj:ad.calibration(p,b)),
        ('evaluate_calibration',lambda b=bad_obj:re.evaluate_calibration(b,p,[0,1])),
        ('evaluate_calibration.parameters',lambda b=bad_obj:re.evaluate_calibration({**cal,'parameters':b},p,[0,1])),
        ('evaluate_calibration.normalization',lambda b=bad_obj:re.evaluate_calibration({**cal,'normalization':b},p,[0,1])),
        ('apply_calibration',lambda b=bad_obj:re.apply_calibration(p,b)),
        ('imported_spectrum',lambda b=bad_obj:re.imported_spectrum(p,b)),
        ('experiment_bundle',lambda b=bad_obj:re.experiment_bundle(b)),
    ]:
        try:fn()
        except ValueError:pass
        else:raise AssertionError(f'non-dict input accepted by {label}: {bad_obj!r}')
for bad_custom in ([[500,1],'bad'],[[500,1],[600]],[[500,1],[600,None]],[[500,1],[600,True]],[[500,1],[600,1,2]]):
    try:ph.parameters({'source':'custom','custom':bad_custom})
    except ValueError:pass
    else:raise AssertionError(f'malformed custom accepted: {bad_custom!r}')
for bad_opts in ({'degree':1.9},{'seed':42.7},{'degree':1.9,'seed':42.7}):
    try:ad.calibration(p,bad_opts)
    except ValueError:pass
    else:raise AssertionError(f'non-integer calibration options accepted: {bad_opts!r}')
try:re.apply_calibration({**p,'distance':10},{'calibration':cal,'data':data})
except ValueError:pass
else:raise AssertionError('stale calibration accepted')
csv_text='pixel,intensity\n'+'\n'.join(f'{i},{y}' for i,y in enumerate(data['intensity']))
imported=re.imported_spectrum(p,{'csv':csv_text})
assert len(imported['data']['intensity'])==p['pixels']
record={'schema':'spectra.experiment.v2','type':'检查','result':applied,'images':[]}
bundle=re.experiment_bundle({'record':record})
with zipfile.ZipFile(io.BytesIO(bundle)) as z:
    assert z.testzip() is None and 'result_data.csv' in z.namelist()
    rows=list(csv.reader(io.StringIO(z.read('result_data.csv').decode('utf-8-sig'))))
    assert rows[0]==['pixel','x_mm','wavelength_nm','geometric_wavelength_nm','relative_intensity','raw_weight']
    assert len(rows)-1==p['pixels']
    assert any(r[2]=='' and r[3]!='' for r in rows[1:])
    assert any(r[2]!='' and r[3]!='' for r in rows[1:])
uncalibrated_bundle=re.experiment_bundle({'record':{'schema':'spectra.experiment.v2','type':'未标定检查','result':{'data':data},'images':[]}})
with zipfile.ZipFile(io.BytesIO(uncalibrated_bundle)) as z:
    rows=list(csv.reader(io.StringIO(z.read('result_data.csv').decode('utf-8-sig'))))
    assert rows[0]==['pixel','x_mm','wavelength_nm','relative_intensity','raw_weight']
zero_order_data=ph.simulate(ph.parameters({'order':0}),False)['data']
zero_bundle=re.experiment_bundle({'record':{'schema':'spectra.experiment.v2','type':'零级检查','result':{'data':zero_order_data},'images':[]}})
with zipfile.ZipFile(io.BytesIO(zero_bundle)) as z:
    rows=list(csv.reader(io.StringIO(z.read('result_data.csv').decode('utf-8-sig'))))
    assert rows[0]==['pixel','x_mm','wavelength_nm','relative_intensity','raw_weight']
    assert all(r[2]=='' for r in rows[1:])
for bad_val in (float('nan'),float('inf'),float('-inf')):
    bad_record={'schema':'spectra.experiment.v2','type':'异常值检查','result':{'data':{'x_mm':[0.0],'wavelength_nm':[500.0],'intensity':[bad_val]}},'images':[]}
    try:re.experiment_bundle({'record':bad_record})
    except ValueError:pass
    else:raise AssertionError(f'non-finite bundle accepted: {bad_val}')
c=re.convergence(p,{})
assert c['symmetry_max_abs']<1e-6
assert c['rows'][2]['relative_l1_to_reference']<.02
# Off-detector weak tail (<1e-6 of total line weight) must be zeroed in both models.
tail_base=ph.parameters({'source':'mono','wavelength':550,'density':600,'distance':20,'order':1,'slit':0.05,'illumination':10,'detector':10,'center':75.237,'noise':0})
for model in ('gaussian','finite'):
    tail_p={**tail_base,'model':model}
    tail_data=ph.detector(tail_p,[[550,1.0]],0)
    assert tail_data['received_weight']==0.0 and max(tail_data['intensity'],default=0)==0.0,(model,tail_data['received_weight'],max(tail_data['intensity'],default=0))
    tail_templates=ph.reference_templates(tail_p)
    assert ph.identify(tail_data,tail_p)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
    assert ph.identify(tail_data,tail_p,templates=tail_templates)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
# Non-zero-order continuous Planck radiance must not be zeroed by the line-source weight cutoff.
cont_p=ph.parameters({'source':'continuous','model':'finite','order':1,'noise':0})
cont_data=ph.detector(cont_p,ph.source_lines(cont_p),0)
assert cont_data['received_weight']>0 and max(cont_data['intensity'],default=0)==1.0
# Out-of-band peak and zero/low effective visible signal must be rejected on both uncached and cached template paths.
oob_p=ph.parameters({'density':600,'distance':20,'order':1,'center':20,'detector':80,'noise':0})
oob_data=ph.detector(oob_p,[[550,1.0]],0)
oob_data['intensity']=[0.0]*len(oob_data['intensity'])
oob_data['intensity'][0]=1.0
oob_templates=ph.reference_templates(oob_p)
oob_res=ph.identify(oob_data,oob_p)
assert oob_res=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]},oob_res
assert ph.identify(oob_data,oob_p,templates=oob_templates)==oob_res
# Regression checks: identify template parity, 5 reference detector calls per study, and <=1 CDF call per supported pixel edge.
templates=ph.reference_templates(p)
assert ph.identify(data,p)==ph.identify(data,p,templates=templates)
zero_data={**data,'intensity':[0.0]*len(data['intensity'])}
assert ph.identify(zero_data,p)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
assert ph.identify(zero_data,p,templates=templates)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
low_data={**data,'intensity':[0.05]*len(data['intensity'])}
assert ph.identify(low_data,p)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
assert ph.identify(low_data,p,templates=templates)=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]}
orig_detector=ph.detector
ref_calls=0; total_calls=0
def counting_detector(q,lines,noise=0):
    global ref_calls,total_calls
    total_calls+=1
    if q.get('source') in ph.REFERENCES and lines is ph.REFERENCES[q['source']]['lines']:
        ref_calls+=1
    return orig_detector(q,lines,noise)
try:
    ph.detector=counting_detector
    re.recognition_study(p,{'levels':[0,.01,.05],'per_class':2})
finally:
    ph.detector=orig_detector
assert ref_calls==len(ph.REFERENCES)==5, f'expected 5 reference detector calls, got {ref_calls}'
assert total_calls==5+3*(len(ph.REFERENCES)*2+3), f'unexpected total detector calls: {total_calls}'
orig_kernel_cdf=ad.kernel_cdf
cdf_calls=0
def counting_kernel_cdf(half,step):
    fn=orig_kernel_cdf(half,step)
    def wrapped(t):
        global cdf_calls
        cdf_calls+=1
        return fn(t)
    return wrapped
try:
    ad.kernel_cdf=counting_kernel_cdf
    c_counted=re.convergence(p,{})
finally:
    ad.kernel_cdf=orig_kernel_cdf
q_conv=c_counted['parameters']; w_conv=q_conv['wavelength']; sb_conv=q_conv['order']*w_conv*q_conv['density']*1e-6
L_conv=q_conv['distance']*10; n_conv=q_conv['pixels']; pitch_conv=q_conv['detector']/n_conv; edge_conv=q_conv['center']-q_conv['detector']/2
width0_conv=ph.dispersion(w_conv,q_conv)*w_conv/(abs(q_conv['order'])*q_conv['density']*q_conv['illumination'])
max_supported_edges=0
for rays in (81,321):
    for j in range(rays):
        alpha=math.atan(q_conv['slit']*((j+.5)/rays-.5)/q_conv['focal'])
        sinbeta=sb_conv-math.sin(alpha)
        if abs(sinbeta)>=1: continue
        cx=L_conv*sinbeta/math.sqrt(1-sinbeta*sinbeta)
        first=max(0,math.floor((cx-40*width0_conv-edge_conv)/pitch_conv))
        last=min(n_conv,math.ceil((cx+40*width0_conv-edge_conv)/pitch_conv))
        if first<last: max_supported_edges+=last-first+1
assert 0<cdf_calls<=max_supported_edges, f'expected <= {max_supported_edges} CDF calls, got {cdf_calls}'
assert cdf_calls*4<=4*(81+321)*n_conv, f'expected >=4x lookup reduction, got {cdf_calls}'
summary['convergence']=c
summary['calibration']={'holdout_rmse_nm':cal['holdout_rmse_nm'],'monotonic':cal['monotonic'],'stale_parameters_rejected':True}
(root/'STAGE2_CHECKS.json').write_text(json.dumps(ad.stamp({'scope':'实际开发检查；非实物性能证明','checks':summary}),ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v if k not in ('convergence',) else {'symmetry':v['symmetry_max_abs'],'angular_reference_error':v['local_model_vs_angular_reference_l1'],'quadrature_refinement':v['angular_quadrature_relative_change']} for k,v in summary.items()},ensure_ascii=True,indent=2))
