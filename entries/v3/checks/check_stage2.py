import sys, json, math, io, zipfile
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
try:re.apply_calibration({**p,'distance':10},{'calibration':cal,'data':data})
except ValueError:pass
else:raise AssertionError('stale calibration accepted')
csv='pixel,intensity\n'+'\n'.join(f'{i},{y}' for i,y in enumerate(data['intensity']))
imported=re.imported_spectrum(p,{'csv':csv})
assert len(imported['data']['intensity'])==p['pixels']
record={'schema':'spectra.experiment.v2','type':'检查','result':applied,'images':[]}
bundle=re.experiment_bundle({'record':record})
with zipfile.ZipFile(io.BytesIO(bundle)) as z:
    assert z.testzip() is None and any(n.endswith('.csv') for n in z.namelist())
c=re.convergence(p,{})
assert c['symmetry_max_abs']<1e-6
assert c['rows'][2]['relative_l1_to_reference']<.02
# Regression checks: identify template parity, 5 reference detector calls per study, and <=1 CDF call per supported pixel edge.
templates=ph.reference_templates(p)
assert ph.identify(data,p)==ph.identify(data,p,templates=templates)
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
