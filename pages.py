from pathlib import Path
import json
import shutil
from school import AREAS,TIMES

root=Path(__file__).parent
src=root/'public'
out=root/'docs'
out.mkdir(exist_ok=True)
for name in ['style.css','polo.png']:
    shutil.copyfile(src/name,out/name)
html=(src/'index.html').read_text(encoding='utf8').replace('href="/','href="./').replace('src="/','src="./')
(out/'index.html').write_text(html,encoding='utf8')
js=(src/'main.js').read_text(encoding='utf8')
js=js[:js.index('async function api')]+'const districts='+json.dumps(AREAS)+', hours='+json.dumps(TIMES)+'\n'+(root/'demo.js').read_text(encoding='utf8')+'\n'+js[js.index('function show'):]
js=js.replace("location.replace('/');location.reload()","location.replace('./')").replace('href="/lessons.csv"','href="#" id="csv"').replace('We store your account and postcode for lesson requests. Your instructor can see your details when you book.', 'Accounts and bookings stay in this browser only. Use sample details and a unique test password. No emails are sent.').replace('Local demo · Use sample details only','Guiseley · West Yorkshire').replace('Email delivery','Booking updates')
(out/'main.js').write_text(js,encoding='utf8')
(out/'.nojekyll').touch()
