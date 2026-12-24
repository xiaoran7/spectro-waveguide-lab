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
    tail_data=ph.detector({**tail_base,'model':model},[[550,1.0]],0)
    assert tail_data['received_weight']==0.0 and max(tail_data['intensity'],default=0)==0.0,(model,tail_data['received_weight'],max(tail_data['intensity'],default=0))
# Non-zero-order continuous Planck radiance must not be zeroed by the line-source weight cutoff.
cont_p=ph.parameters({'source':'continuous','model':'finite','order':1,'noise':0})
cont_data=ph.detector(cont_p,ph.source_lines(cont_p),0)
assert cont_data['received_weight']>0 and max(cont_data['intensity'],default=0)==1.0
# Out-of-band peak must not bypass the visible-band no-signal guard in identify.
oob_p=ph.parameters({'density':600,'distance':20,'order':1,'center':20,'detector':80,'noise':0})
oob_data=ph.detector(oob_p,[[550,1.0]],0)
oob_data['intensity']=[0.0]*len(oob_data['intensity'])
oob_data['intensity'][0]=1.0
oob_res=ph.identify(oob_data,oob_p)
assert oob_res=={'label':'无法识别：无有效可见光信号','scores':[],'peaks':[]},oob_res
summary['convergence']=c
summary['calibration']={'holdout_rmse_nm':cal['holdout_rmse_nm'],'monotonic':cal['monotonic'],'stale_parameters_rejected':True}
(root/'STAGE2_CHECKS.json').write_text(json.dumps(ad.stamp({'scope':'实际开发检查；非实物性能证明','checks':summary}),ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:v if k not in ('convergence',) else {'symmetry':v['symmetry_max_abs'],'angular_reference_error':v['local_model_vs_angular_reference_l1'],'quadrature_refinement':v['angular_quadrature_relative_change']} for k,v in summary.items()},ensure_ascii=True,indent=2))
