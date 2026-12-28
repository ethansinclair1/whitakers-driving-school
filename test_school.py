import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from wsgiref.util import setup_testing_defaults
import app
import school

class BookingTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        for p in [patch.object(school,'DATA',self.root),patch.dict(os.environ,{'SCHOOL_DEMO':'1','SCHOOL_ADMIN':'','SCHOOL_CSV':str(self.root/'sheet.csv'),'SMTP_HOST':''})]:
            p.start()
            self.addCleanup(p.stop)
        school.setup()
        self.cookies={}
        self.slot=next(k for k,v in self.call()['slots'].items() if v=='Free')

    def call(self,user='',action='',path='/api',expected=200,**kwargs):
        env={}
        setup_testing_defaults(env)
        env.update(PATH_INFO=path,HTTP_COOKIE=self.cookies.get(user,''),REMOTE_ADDR='127.0.0.1')
        if action:
            body=json.dumps(dict(action=action,**kwargs)).encode()
            env.update(REQUEST_METHOD='POST',HTTP_X_WHITAKERS='1',CONTENT_LENGTH=str(len(body)))
            env['wsgi.input']=io.BytesIO(body)
        def start(status,headers):
            self.assertEqual(int(status[:3]),expected)
            if 'Set-Cookie' in dict(headers):
                self.cookies[user]=dict(headers)['Set-Cookie'].split(';')[0]
        result=b''.join(app.application(env,start))
        return json.loads(result) if path=='/api' else result.decode('utf-8-sig')

    def join(self,user='Sam',code='LS6 3AB'):
        self.call(user,'join',email=user+'@example.org',password='samplepass1',name=user,postcode=code)

    def admin(self):
        self.call('admin','login',email='admin',password='password')

    def test_approval(self):
        self.join()
        self.call('Sam','request',slot=self.slot,note='Mock test')
        self.admin()
        id=str(self.call('Sam')['lessons'][0]['id'])
        self.call('admin','accept',id=id,reply='Meet at the library')
        self.assertEqual(self.call()['slots'][self.slot],'Booked')
        self.assertIn('library',self.call('Sam')['messages'][0]['body'])
        self.assertEqual(len(list((self.root/'outbox').glob('*.eml'))),2)
        self.assertIn('Booked',self.call('admin',path='/lessons.csv'))
        self.assertIn('LS6 3AB',(self.root/'sheet.csv').read_text())
        self.call('Sam','cancel',id=id)
        self.assertEqual(self.call()['slots'][self.slot],'Free')

    def test_privacy_and_contention(self):
        self.join()
        self.join('Jo')
        self.call('Sam','request',slot=self.slot)
        self.call('Jo','request',slot=self.slot,expected=400)
        self.assertNotIn('Sam',str(self.call()))
        self.assertFalse(self.call('Jo')['lessons'])
        id=str(self.call('Sam')['lessons'][0]['id'])
        self.call('Jo','cancel',id=id,expected=403)
        self.call('Sam','accept',id=id,expected=403)
        self.call('Jo',path='/lessons.csv',expected=403)
        self.admin()
        self.call('admin','decline',id=id)
        self.call('Jo','request',slot=self.slot)
        self.call('admin','accept',id=id,expected=400)

    def test_block(self):
        self.admin()
        self.call('admin','block',slot=self.slot)
        self.assertEqual(self.call()['slots'][self.slot],'Blocked')
        self.call('admin','cancel',id=str(next(r['id'] for r in self.call('admin')['lessons'] if r['slot']==self.slot)))
        self.assertEqual(self.call()['slots'][self.slot],'Free')

    def test_login(self):
        self.join()
        self.call('Sam','logout')
        self.assertIsNone(self.call('Sam')['user'])
        self.call('Sam','login',email='sam@example.org',password='wrong',expected=400)
        self.call('Sam','login',email='sam@example.org',password='samplepass1')
        self.assertEqual(self.call('Sam')['user']['name'],'Sam')

    def test_validation(self):
        self.join(code='LS20 3AB')
        self.call('Sam','request',slot=self.slot)
        self.assertEqual(self.call()['slots'][self.slot],'Pending')
        self.call('Sam','request',slot='1992-01-01 09:00',expected=400)
        self.call('','request',slot=self.slot,expected=403)
        with self.assertRaises(RuntimeError):
            app.init()
