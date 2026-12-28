import json
import mimetypes
import os
import time
from contextlib import closing
from http.cookies import SimpleCookie
from wsgiref.simple_server import make_server
import school as s

def snapshot(db,uid):
    user = None
    lessons = []
    messages = []
    if uid==0:
        user = dict(name='Instructor',admin=True)
        lessons = [dict(r) for r in db.execute("SELECT b.*,coalesce(name,'Instructor') name,email,postcode FROM bookings b LEFT JOIN users u ON b.uid=u.id ORDER BY slot")]
        messages = [dict(r) for r in db.execute('SELECT email,body,delivery FROM messages JOIN users ON uid=users.id ORDER BY messages.id DESC LIMIT 30')]
    elif uid:
        user = dict(db.execute('SELECT name,email,postcode FROM users WHERE id=?',(uid,)).fetchone())
        lessons = [dict(r) for r in db.execute('SELECT * FROM bookings WHERE uid=? ORDER BY slot',(uid,))]
        messages = [dict(r) for r in db.execute('SELECT body FROM messages WHERE uid=? ORDER BY id DESC LIMIT 30',(uid,))]
    taken = dict(db.execute("SELECT slot,status FROM bookings WHERE status IN ('Pending','Booked','Blocked') AND slot>=?",(str(s.now())[:16],)))
    return dict(user=user,lessons=lessons,messages=messages,areas=s.AREAS,times=s.TIMES,today=str(s.now().date()),slots={k:taken.get(k,'Free') for k in s.slots()},demo=os.getenv('SCHOOL_DEMO')=='1')

def application(env,start):
    path = env['PATH_INFO']
    headers = [('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Content-Security-Policy',"default-src 'self'; img-src 'self' https://a.basemaps.cartocdn.com; connect-src 'self' https://api.postcodes.io; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'")]
    def send(data,status='200 OK',mime='application/json'):
        if not isinstance(data,bytes):
            data=json.dumps(data).encode()
        start(status,headers+[('Content-Type',mime),('Content-Length',str(len(data)))])
        return [data]
    if path in ['/','/main.js','/style.css','/polo.png']:
        file=s.ROOT/'public'/(path[1:] or 'index.html')
        return send(file.read_bytes(),mime=mimetypes.guess_type(file)[0])
    if path not in ['/api','/lessons.csv']:
        return send({},'404 Not Found')
    try:
        cookie=SimpleCookie(env.get('HTTP_COOKIE','')).get('whitakers')
        token=cookie.value if cookie else ''
        with closing(s.connect()) as db, db:
            session=db.execute('SELECT uid FROM sessions WHERE token=? AND expires>?',(token,time.time())).fetchone()
            uid=session[0] if session else None
            if path=='/lessons.csv':
                if uid!=0:
                    raise PermissionError
                headers.append(('Content-Disposition','attachment; filename="Whitakers-Leeds.csv"'))
                return send(s.spreadsheet(db),mime='text/csv')
            result={}
            if env['REQUEST_METHOD']=='POST':
                if env.get('HTTP_X_WHITAKERS')!='1' or env.get('HTTP_SEC_FETCH_SITE','same-origin')!='same-origin':
                    raise PermissionError
                size=int(env.get('CONTENT_LENGTH') or 0)
                if not 0<size<5000:
                    raise ValueError('Check form length.')
                p=json.loads(env['wsgi.input'].read(size))
                if not isinstance(p,dict) or any(type(v)!=str for v in p.values()):
                    raise PermissionError
                action=p['action']
                if action in ('login','join','logout'):
                    new='' if action=='logout' else s.authenticate(db,action,p,env['REMOTE_ADDR'])
                    db.execute('DELETE FROM sessions WHERE token=?',(token,))
                    secure='' if os.getenv('SCHOOL_DEMO')=='1' else '; Secure'
                    headers.append(('Set-Cookie',f'whitakers={new}; HttpOnly; Path=/; SameSite=Lax; Max-Age={43200 if new else 0}'+secure))
                    return send({})
                if uid is None:
                    raise PermissionError
                mid=s.change(db,uid,action,p)
                db.commit()
                result['synced']=s.sync(db)
                if mid:
                    s.deliver(db,mid)
                return send(result)
            return send(snapshot(db,uid))
    except PermissionError:
        return send(dict(error='Please sign in with the correct account.'),'403 Forbidden')
    except (ValueError,KeyError) as e:
        return send(dict(error=str(e)),'400 Bad Request')

def init():
    if os.getenv('SCHOOL_DEMO')=='1' or len(os.getenv('SCHOOL_ADMIN',''))<16:
        raise RuntimeError('Set a unique SCHOOL_ADMIN of at least 16 characters and disable demo mode.')
    s.setup()
    return application

if __name__=='__main__':
    os.environ['SCHOOL_DEMO']='1'
    s.setup()
    with make_server('127.0.0.1',int(os.getenv('PORT','8765')),application) as server:
        print('Whitaker’s Driving School Leeds running on http://127.0.0.1:8765',flush=True)
        server.serve_forever()
