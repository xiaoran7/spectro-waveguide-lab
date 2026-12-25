"""Local-only HTTP API. Python 3.10+; standard library only."""
import argparse
import csv
import io
import json
import secrets
import random
import threading
import webbrowser
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit
from physics import parameters, simulate, double_slit, compare, REFERENCES, DEFAULTS

ROOT=Path(__file__).parent
SESSIONS={}
LOCK=threading.Lock()

def _reject_non_finite(constant):
    raise ValueError(f'不允许非有限数值：{constant}')

def export_model_label(p):
    if p.get('source')=='continuous' and p.get('order'):
        return 'normal incidence; continuous Planck pixel-boundary integration; relative intensity'
    if p.get('model')=='finite' or p.get('source')=='continuous':
        if not p.get('order'):
            return 'normal incidence; finite-aperture zero-order slit response; pixel-integrated; relative intensity'
        return 'normal incidence; finite-aperture sinc^2 and slit convolution; pixel-integrated; relative intensity'
    return 'normal incidence; Gaussian line response; pixel-integrated; relative intensity'

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(ROOT/'web'),**kwargs)

    def send_json(self,obj,status=200):
        raw=json.dumps(obj,ensure_ascii=False,allow_nan=False).encode('utf-8')
        self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Content-Length',str(len(raw))); self.send_header('Cache-Control','no-store')
        self.end_headers(); self.wfile.write(raw)

    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/api/config': return self.send_json(dict(defaults=DEFAULTS,references=REFERENCES))
        if path.startswith('/api/'): return self.send_json(dict(error='接口不存在'),404)
        super().do_GET()

    def do_POST(self):
        try:
            # Refuse cross-site browser requests; the API is intended for local UI only.
            origin=self.headers.get('Origin')
            if origin and urlsplit(origin).netloc!=self.headers.get('Host'):
                return self.send_json(dict(error='仅允许同源访问'),403)
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=12000000: raise ValueError('请求大小无效（最大12MB）')
            body=json.loads(self.rfile.read(length),parse_constant=_reject_non_finite)
            if not isinstance(body,dict): raise ValueError('请求须为JSON对象')
            path=urlsplit(self.path).path
            if path=='/api/bundle':
                from research import experiment_bundle
                payload=experiment_bundle(body)
                self.send_response(200);self.send_header('Content-Type','application/zip');self.send_header('Content-Length',str(len(payload)))
                self.end_headers();self.wfile.write(payload);return
            if path=='/api/reveal':
                with LOCK: item=SESSIONS.get(body.get('token'))
                if item is None: raise ValueError('样本已失效，请重新生成')
                return self.send_json(dict(answer=REFERENCES[item]['name'],id=item))
            raw_params=body.get('parameters',{})
            if not isinstance(raw_params,dict): raise ValueError('parameters须为JSON对象')
            raw_options=body.get('options',{})
            if not isinstance(raw_options,dict): raise ValueError('options须为JSON对象')
            p=parameters(raw_params)
            if path=='/api/simulate': result=simulate(p)
            elif path=='/api/double-slit': result=double_slit(p)
            elif path=='/api/compare': result=compare(p)
            elif path in ('/api/validation','/api/optimize','/api/scan','/api/calibration'):
                import advanced
                name=path.rsplit('/',1)[1]
                result=advanced.validation(p) if name=='validation' else getattr(advanced,name)(p,raw_options)
            elif path in ('/api/pair_analysis','/api/convergence','/api/design','/api/calibration_fit','/api/apply_calibration','/api/imported_spectrum','/api/recognition_study'):
                import research
                result=getattr(research,path.rsplit('/',1)[1])(p,raw_options)
            elif path=='/api/unknown':
                # Only unlabelled detector data and recognition results leave the server.
                key=secrets.choice(list(REFERENCES)); token=secrets.token_urlsafe(24)
                p['source']=key
                varied=[[w,a*random.uniform(.85,1.15)] for w,a in REFERENCES[key]['lines']]
                from physics import detector, identify
                data=detector(p,varied,p['noise'])
                with LOCK:
                    if len(SESSIONS)>200: SESSIONS.clear()
                    SESSIONS[token]=key
                public={k:v for k,v in p.items() if k not in ('source','custom','pair')}
                result=dict(token=token,data=data,parameters=public,recognition=identify(data,p) if p['order'] else None)
            elif path=='/api/export':
                result=simulate(p,False)
                out=io.StringIO(newline=''); writer=csv.writer(out)
                writer.writerow(['# parameters',json.dumps(p,ensure_ascii=False,allow_nan=False)])
                writer.writerow(['# model',export_model_label(p)])
                writer.writerow(['pixel','x_mm','wavelength_nm','relative_intensity'])
                for i,(x,w,y) in enumerate(zip(result['data']['x_mm'],result['data']['wavelength_nm'],result['data']['intensity'])):
                    writer.writerow([i,x,'' if w is None else w,y])
                raw=('\ufeff'+out.getvalue()).encode('utf-8')
                self.send_response(200); self.send_header('Content-Type','text/csv; charset=utf-8')
                self.send_header('Content-Disposition','attachment; filename="spectrum.csv"')
                self.send_header('Content-Length',str(len(raw))); self.end_headers(); self.wfile.write(raw); return
            else: return self.send_json(dict(error='接口不存在'),404)
            self.send_json(result)
        except (ValueError,TypeError,KeyError,IndexError,OverflowError) as exc:
            self.send_json(dict(error=str(exc)),400)
        except Exception:
            import traceback
            traceback.print_exc()
            self.send_json(dict(error='计算失败，详见服务端日志'),500)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description='智能光谱分析仪虚拟实验室')
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    try: server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    except OSError as exc: raise SystemExit(f'启动失败：{exc}；可使用 --port 8766 更换端口')
    print(f'实验室已启动：http://127.0.0.1:{args.port} ；Ctrl+C停止服务。')
    if not args.no_browser:
        threading.Timer(0.7,lambda:webbrowser.open(f'http://127.0.0.1:{args.port}')).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
