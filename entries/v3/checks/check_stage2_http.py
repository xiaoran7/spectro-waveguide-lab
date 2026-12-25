import sys,json,threading,urllib.request,urllib.error,io,csv,zipfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from server import ThreadingHTTPServer,Handler
import physics as ph,advanced as ad
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)
checks=[]
def post(name,options={},parameters={}):
    req=urllib.request.Request(base+'/api/'+name,data=json.dumps({'parameters':parameters,'options':options}).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req) as r:return json.load(r)
try:
    for path in ('/','/stage2.js','/style.css'):
        with urllib.request.urlopen(base+path) as r:assert r.status==200
    for name in ('simulate','validation','scan','pair_analysis','convergence','design','recognition_study'):
        r=post(name);assert isinstance(r,dict);checks.append(name)
    p=ph.parameters({});s=ad.calibration(p,{})
    cal=post('calibration_fit',{'training':[[a['pixel'],a['reference_nm']] for a in s['training']], 'holdout':[[a['pixel'],a['reference_nm']] for a in s['holdout']]})
    data=ph.simulate(p,False)['data']
    applied=post('apply_calibration',{'calibration':cal,'data':data})
    imported=post('imported_spectrum',{'csv':'pixel,intensity\n'+'\n'.join(f'{i},{v}' for i,v in enumerate(data['intensity']))})
    record={'schema':'spectra.experiment.v2','type':'HTTP检查','result':applied}
    req=urllib.request.Request(base+'/api/bundle',data=json.dumps({'record':record}).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req) as r:
        with zipfile.ZipFile(io.BytesIO(r.read())) as z:
            assert z.testzip() is None and 'result_data.csv' in z.namelist()
            rows=list(csv.reader(io.StringIO(z.read('result_data.csv').decode('utf-8-sig'))))
            assert rows[0]==['pixel','x_mm','wavelength_nm','geometric_wavelength_nm','relative_intensity','raw_weight']
    for token in ('NaN','Infinity','-Infinity'):
        bad_payload=('{"record":{"schema":"spectra.experiment.v2","type":"bad","result":{"data":{"x_mm":[0],"intensity":['+token+']}}}}').encode()
        req=urllib.request.Request(base+'/api/bundle',data=bad_payload,headers={'Content-Type':'application/json'})
        try:urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:assert e.code==400
        else:raise AssertionError('bundle should reject '+token)
    for par,expected_terms,forbidden_terms in [
        ({'model':'gaussian'},('Gaussian line response',),('sinc^2','Planck')),
        ({'model':'finite'},('finite-aperture','sinc^2','slit'),('Gaussian',)),
        ({'source':'continuous'},('continuous','Planck','pixel-boundary'),('Gaussian',)),
        ({'source':'continuous','order':0},('finite-aperture','zero-order','slit'),('Gaussian','Planck')),
    ]:
        req=urllib.request.Request(base+'/api/export',data=json.dumps({'parameters':par}).encode(),headers={'Content-Type':'application/json'})
        with urllib.request.urlopen(req) as r:
            rows=list(csv.reader(io.StringIO(r.read().decode('utf-8-sig'))))
            assert rows[1][0]=='# model'
            model_header=rows[1][1]
            for term in expected_terms:assert term in model_header,(par,model_header)
            for term in forbidden_terms:assert term not in model_header,(par,model_header)
            if par.get('order')==0:assert all(row[2]=='' for row in rows[3:])
    for name,opts,par in [('calibration_fit',{'training':[],'holdout':[]},{}),('apply_calibration',{'calibration':cal,'data':data},{'distance':10}),('recognition_study',{}, {'order':0}),('simulate',{},{'source':'custom','custom':[[500,1],'bad']}),('calibration',{'degree':1.9,'seed':42.7},{})]:
        try:post(name,opts,par)
        except urllib.error.HTTPError as e:assert e.code==400,(name,e.code)
        else:raise AssertionError(name+' should reject')
    # Verify omitted parameters/options still default to {} for backward compatibility.
    for path in ('/api/simulate','/api/design'):
        req=urllib.request.Request(base+path,data=b'{}',headers={'Content-Type':'application/json'})
        with urllib.request.urlopen(req) as r:assert r.status==200 and isinstance(json.load(r),dict)
    # Verify repeated /api/apply_calibration preserves original geometric_wavelength_nm.
    assert applied['data']['geometric_wavelength_nm']==data['wavelength_nm']
    assert all(v is not None for v in applied['data']['geometric_wavelength_nm'])
    applied_twice=post('apply_calibration',{'calibration':cal,'data':applied['data']})
    assert applied_twice['data']['geometric_wavelength_nm']==data['wavelength_nm']
    assert all(v is not None for v in applied_twice['data']['geometric_wavelength_nm'])
    assert any(v is None for v in applied_twice['data']['wavelength_nm'])
    # Verify all null / non-dict payload probes return HTTP 400 rather than HTTP 500.
    malformed_probes=[
        ('/api/simulate',{'parameters':None}),
        ('/api/simulate',{'parameters':[]}),
        ('/api/optimize',{'options':None}),
        ('/api/scan',{'options':None}),
        ('/api/calibration',{'options':None}),
        ('/api/design',{'options':None}),
        ('/api/calibration_fit',{'options':None}),
        ('/api/apply_calibration',{'options':None}),
        ('/api/apply_calibration',{'options':{'calibration':{**cal,'parameters':None},'data':data}}),
        ('/api/apply_calibration',{'options':{'calibration':{**cal,'normalization':None},'data':data}}),
        ('/api/apply_calibration',{'options':{'calibration':cal,'data':{**data,'wavelength_nm':['not-a-wavelength']*p['pixels']}}}),
        ('/api/apply_calibration',{'options':{'calibration':cal,'data':{**data,'wavelength_nm':[True]+data['wavelength_nm'][1:]}}}),
        ('/api/apply_calibration',{'options':{'calibration':cal,'data':{**applied['data'],'geometric_wavelength_nm':['not-a-wavelength']*p['pixels']}}}),
        ('/api/apply_calibration',{'options':{'calibration':cal,'data':{**applied['data'],'geometric_wavelength_nm':[{}]+applied['data']['geometric_wavelength_nm'][1:]}}}),
        ('/api/imported_spectrum',{'options':None}),
        ('/api/recognition_study',{'options':None}),
    ]
    for path,payload in malformed_probes:
        req=urllib.request.Request(base+path,data=json.dumps(payload).encode(),headers={'Content-Type':'application/json'})
        try:urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:assert e.code==400,(path,payload,e.code)
        else:raise AssertionError(f'{path} should reject malformed payload')
    print('HTTP checks passed:',','.join(checks+['calibration_fit','apply_calibration','repeated_apply_calibration','imported_spectrum','bundle','export_model_headers','invalid inputs rejected','malformed probes rejected']))
finally:server.shutdown();server.server_close()
