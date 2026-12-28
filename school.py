import csv
import hashlib
import hmac
import io
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
from datetime import datetime, timedelta
from email.message import EmailMessage
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parent
DATA = Path(os.getenv('SCHOOL_DATA', ROOT / 'data'))
AREAS = {'LS1':'City centre','LS2':'University','LS3':'Woodhouse','LS4':'Burley','LS5':'Kirkstall','LS6':'Headingley','LS7':'Chapel Allerton','LS8':'Roundhay','LS12':'Armley','LS16':'Adel','LS17':'Moortown','LS18':'Horsforth'}
TIMES = ['09:00','11:00','13:30','15:30','17:30']
try:
    LONDON = ZoneInfo('Europe/London')
except ZoneInfoNotFoundError:
    LONDON = None

def now():
    return datetime.now(LONDON).replace(tzinfo=None)

def connect():
    DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / 'school.db', timeout=10)
    db.row_factory = sqlite3.Row
    return db

def setup():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, postcode TEXT, salt TEXT, digest TEXT);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid INTEGER, expires INTEGER);
        CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, slot TEXT, uid INTEGER, status TEXT, note TEXT);
        CREATE UNIQUE INDEX IF NOT EXISTS occupied ON bookings(slot) WHERE status IN ('Pending','Booked','Blocked');
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, uid INTEGER, body TEXT, delivery TEXT DEFAULT 'Queued');
        CREATE TABLE IF NOT EXISTS attempts(ip TEXT, stamp INTEGER);
        """)
        if os.getenv('SCHOOL_DEMO') == '1' and not db.execute('SELECT 1 FROM bookings').fetchone():
            for i in (1,2,4,7,9,11):
                day = now()+timedelta(days=i)
                if day.weekday()<6:
                    db.execute("INSERT INTO bookings(slot,uid,status,note) VALUES(?,0,'Booked','Demo lesson')",(f'{day:%Y-%m-%d} {TIMES[i%4]}',))

def postcode(value):
    v = ''.join(value.upper().split())
    if not re.fullmatch(r'[A-Z]{1,2}\d[A-Z0-9]?\d[ABD-HJLNP-UW-Z]{2}',v):
        raise ValueError('Enter a full UK postcode, for example LS6 3AB.')
    return v[:-3]+' '+v[-3:]

def digest(password,salt):
    return hashlib.scrypt(password.encode(),salt=bytes.fromhex(salt),n=16384,r=8,p=1).hex()

def authenticate(db, action, p, ip):
    email = p['email'].lower().strip()
    password = p['password']
    if action == 'join':
        name = p['name'].strip()
        code = postcode(p['postcode'])
        if not 2<=len(name)<=70 or not re.fullmatch(r"[\w.'’ -]+",name):
            raise ValueError('Enter your name.')
        if not re.fullmatch(r'[\w.+-]+@[\w.-]+\.[a-z]{2,}',email) or len(email)>200:
            raise ValueError('Enter a valid email address.')
        if len(password)<10:
            raise ValueError('Use at least 10 characters.')
        salt = secrets.token_hex(16)
        try:
            uid = db.execute('INSERT INTO users VALUES(NULL,?,?,?,?,?)',(name,email,code,salt,digest(password,salt))).lastrowid
        except sqlite3.IntegrityError:
            raise ValueError('This email is already registered. Please sign in.')
    else:
        db.execute('DELETE FROM attempts WHERE stamp<?',(time.time()-300,))
        if db.execute('SELECT count(*) FROM attempts WHERE ip=?',(ip,)).fetchone()[0]>=12:
            raise ValueError('Too many attempts. Wait five minutes.')
        db.execute('INSERT INTO attempts VALUES(?,?)',(ip,time.time()))
        db.commit()
        user = db.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
        secret = os.getenv('SCHOOL_ADMIN') or ('password' if os.getenv('SCHOOL_DEMO')=='1' else '')
        if email=='admin' and secret and hmac.compare_digest(password.encode(),secret.encode()):
            uid = 0
        elif user and hmac.compare_digest(digest(password,user['salt']),user['digest']):
            uid = user['id']
        else:
            raise ValueError('Incorrect email or password.')
        db.execute('DELETE FROM attempts WHERE ip=?',(ip,))
    token = secrets.token_hex(32)
    db.execute('DELETE FROM sessions WHERE expires<?',(time.time(),))
    db.execute('INSERT INTO sessions VALUES(?,?,?)',(token,uid,time.time()+43200))
    return token

def slots():
    start = now()
    for i in range(42):
        day = start+timedelta(days=i)
        if day.weekday()==6:
            continue
        for t in TIMES[:3 if day.weekday()==5 else 5]:
            slot = f'{day:%Y-%m-%d} {t}'
            if datetime.fromisoformat(slot)>start:
                yield slot

def change(db,uid,action,p):
    db.execute('BEGIN IMMEDIATE')
    if action in ('request','block'):
        slot = p['slot']
        if slot not in set(slots()):
            raise ValueError('Choose a future time from the timetable.')
        if action=='block' and uid!=0 or action=='request' and uid==0:
            raise PermissionError
        if uid:
            code = db.execute('SELECT postcode FROM users WHERE id=?',(uid,)).fetchone()[0]
            if code.split()[0] not in AREAS:
                raise ValueError('Your postcode is outside our pick-up area.')
        state = 'Pending' if uid else 'Blocked'
        try:
            db.execute('INSERT INTO bookings VALUES(NULL,?,?,?,?)',(slot,uid,state,p.get('note','')[:240]))
        except sqlite3.IntegrityError:
            raise ValueError('That slot was just taken. Please choose another.')
    else:
        row = db.execute('SELECT * FROM bookings WHERE id=?',(int(p['id']),)).fetchone()
        if not row or uid not in (0,row['uid']):
            raise PermissionError
        transitions = {'accept':(['Pending'],'Booked'),'decline':(['Pending'],'Declined'),'cancel':(['Pending','Booked','Blocked'],'Cancelled')}
        if action not in transitions or uid and action!='cancel':
            raise PermissionError
        allowed,state = transitions[action]
        slot,uid = row['slot'],row['uid']
        if row['status'] not in allowed or datetime.fromisoformat(slot)<=now():
            raise ValueError('This lesson is no longer editable.')
        db.execute('UPDATE bookings SET status=? WHERE id=?',(state,row['id']))
    if uid:
        when = datetime.fromisoformat(slot).strftime('%A %d %B %Y at %H:%M')
        label = {'Pending':'Request received','Booked':'Lesson confirmed','Cancelled':'Lesson cancelled','Declined':'Request declined'}[state]
        msg = f'{label} — {when} (Leeds time).'
        if p.get('reply','').strip():
            msg+=' '+p['reply'][:300]
        return db.execute('INSERT INTO messages(uid,body) VALUES(?,?)',(uid,msg)).lastrowid

def deliver(db,mid):
    row = db.execute('SELECT email,body FROM messages JOIN users ON uid=users.id WHERE messages.id=?',(mid,)).fetchone()
    msg = EmailMessage()
    msg['From'] = os.getenv('MAIL_FROM','lessons@example.invalid')
    msg['To'] = row['email']
    msg['Subject'] = 'Whitaker’s Driving School Leeds | '+row['body'].split(' — ')[0]
    msg.set_content(row['body']+'\n\nWhitaker’s Driving School • Leeds')
    status = 'Saved locally'
    try:
        if os.getenv('SMTP_HOST'):
            with smtplib.SMTP(os.environ['SMTP_HOST'],int(os.getenv('SMTP_PORT','587')),timeout=8) as mail:
                mail.starttls(context=ssl.create_default_context())
                mail.login(os.environ['SMTP_USER'],os.environ['SMTP_PASSWORD'])
                mail.send_message(msg)
            status = 'Sent'
        else:
            (DATA/'outbox').mkdir(exist_ok=True)
            (DATA/'outbox'/f'{mid}.eml').write_bytes(msg.as_bytes())
    except (OSError,KeyError,ValueError):
        status = 'Failed'
    db.execute('UPDATE messages SET delivery=? WHERE id=?',(status,mid))

def spreadsheet(db):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(['Lesson (UK)','Learner','Email','Postcode','Status','Lesson focus','Minutes','Price GBP'])
    for row in db.execute("SELECT slot,name,email,postcode,status,note FROM bookings LEFT JOIN users ON users.id=uid WHERE uid>0 ORDER BY slot"):
        writer.writerow([("'"+v if v.lstrip().startswith(('=','+','-','@')) else v) for v in row]+[90,57])
    return buf.getvalue().encode('utf-8-sig')

def sync(db):
    target = Path(os.getenv('SCHOOL_CSV',DATA/'Whitakers-Leeds.csv'))
    try:
        temp = target.with_suffix('.tmp')
        temp.write_bytes(spreadsheet(db))
        temp.replace(target)
        return True
    except OSError:
        return False
