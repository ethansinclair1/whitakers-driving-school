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
html=html.replace('./main.js','./main.js?v=radius5').replace('<body>','<body><div style="background:#101e37;color:white;text-align:center;padding:7px;font-size:14px">Practice site · Bookings stay in this browser only. No real lessons or emails.</div>').replace('Instructor sign in','Try instructor view').replace('Create account','Try learner view')
(out/'index.html').write_text(html,encoding='utf8')
js=(src/'main.js').read_text(encoding='utf8')
js=js[:js.index('async function api')]+'const districts='+json.dumps(AREAS)+', hours='+json.dumps(TIMES)+'\n'+(root/'demo.js').read_text(encoding='utf8')+'\n'+js[js.index('function show'):]
js=js[:js.index('function login')]+"""async function login(kind){
  sessionStorage.role=kind==='staff'?'admin':'learner'
  await refresh()
  if(chosen&&kind!=='staff') return select(chosen)
  chosen=''
  $('#desk').scrollIntoView()
}
"""+js[js.index('function select'):]
js=js.replace("location.replace('/');location.reload()","location.replace('./')").replace('href="/lessons.csv"','href="#" id="csv"').replace('>Sign in<','>Instructor<').replace("$('#in').onclick=()=>login('login')","$('#in').onclick=()=>login('staff')").replace('>Create account<','>Try learner view<').replace('Local demo · Use sample details only','Practice site · Sample data only').replace('Message to learner (optional)','Demo message (sample text only)').replace('Email delivery','Simulated emails')
(out/'main.js').write_text(js,encoding='utf8')
(out/'.nojekyll').touch()
