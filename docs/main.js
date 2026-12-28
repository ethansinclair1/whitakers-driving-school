const $ = s => document.querySelector(s)
const modal = $('dialog')
const clean = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let data, offset = 0, chosen = '', timer, code = ''
const date = d => new Date(d+'T12:00:00Z')
const iso = d => d.toISOString().slice(0,10)
const shift = (d,n) => new Date(+d+n*86400000)
const day = (d,options={day:'numeric',month:'short'}) => d.toLocaleDateString('en-GB',{...options,timeZone:'UTC'})
const when = slot => day(date(slot.slice(0,10)),{weekday:'short',day:'numeric',month:'short',year:'numeric'})+' · '+slot.slice(11)
const covered = p => Object.hasOwn(data.areas,p.split(' ')[0])

function notify(text){
  clearTimeout(timer)
  $('#toast').textContent=text
  timer=setTimeout(()=>$('#toast').textContent='',4500)
}
const districts={"LS1": "City centre", "LS2": "University", "LS3": "Woodhouse", "LS4": "Burley", "LS5": "Kirkstall", "LS6": "Headingley", "LS7": "Chapel Allerton", "LS8": "Roundhay", "LS12": "Armley", "LS16": "Adel", "LS17": "Moortown", "LS18": "Horsforth"}, hours=["09:00", "11:00", "13:30", "15:30", "17:30"]
const sample={name:'Alex Green',postcode:'LS6 3AB',email:'alex@example.org'}
async function api(body){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(new Date())
  const slots={}
  for(let i=1;i<=42;i++){
    const d=shift(date(today),i)
    if(!d.getUTCDay()) continue
    for(const t of hours.slice(0,d.getUTCDay()===6?3:5)) slots[iso(d)+' '+t]='Free'
  }
  const diary=JSON.parse(localStorage.getItem('whitakers-sample')||'null')||{
    lessons:Object.keys(slots).filter((_,i)=>i%7===2).map((slot,i)=>({slot,id:i+1,uid:0,name:'Instructor',status:'Booked',note:'Sample lesson'})),messages:[]
  }
  const admin=sessionStorage.role==='admin'
  const user=admin?{name:'Instructor',admin:true}:sessionStorage.role==='learner'?sample:null
  const active=['Pending','Booked','Blocked']
  for(const r of diary.lessons) if(slots[r.slot]&&active.includes(r.status)) slots[r.slot]=r.status
  if(!body) return {today,slots,times:hours,areas:districts,user,demo:true,lessons:user?diary.lessons.filter(r=>admin||r.uid):[],messages:user?diary.messages:[]}
  const {action,id,slot,note,reply}=body
  if(action==='logout'){sessionStorage.removeItem('role');return {}}
  let r
  if(action==='request'||action==='block'){
    if(slots[slot]!=='Free') throw Error('Please choose another time.')
    r={...(admin?{name:'Instructor'}:sample),slot,note,id:Date.now(),uid:admin?0:1,status:admin?'Blocked':'Pending'}
    diary.lessons.push(r)
  }else{
    r=diary.lessons.find(x=>String(x.id)===id)
    if(!r||!active.includes(r.status)) throw Error('Time no longer available.')
    r.status={cancel:'Cancelled',decline:'Declined',accept:'Booked'}[action]
  }
  if(r.uid) diary.messages.unshift({email:sample.email,delivery:'Demo only',body:r.status+' · '+when(r.slot)+' '+(reply||'')})
  localStorage.setItem('whitakers-sample',JSON.stringify(diary))
  return {}
}
document.addEventListener('click',async e=>{
  if(e.target.id!=='csv') return
  e.preventDefault()
  const rows=(await api()).lessons.filter(r=>r.uid).map(r=>[r.slot,r.name,r.postcode,r.status].join(','))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([['Time,Learner,Postcode,Status',...rows].join('\r\n')],{type:'text/csv'}))
  a.download='Whitakers-Sample.csv'
  a.click()
  URL.revokeObjectURL(a.href)
})

function show(html){
  $('#error').textContent=''
  $('#content').innerHTML=html
  if(!modal.open) modal.showModal()
  $('#content input')?.focus()
}
$('#close').onclick=()=>{chosen='';modal.close()}
modal.oncancel=()=>chosen=''
async function login(kind){
  sessionStorage.role=kind==='staff'?'admin':'learner'
  await refresh()
  if(chosen&&kind!=='staff') return select(chosen)
  chosen=''
  $('#desk').scrollIntoView()
}
function select(slot){
  chosen=slot
  const u=data.user
  if(!u) return login('login')
  if(data.slots[slot]!=='Free') return show('<h2>Time unavailable</h2><p>Please choose another lesson.</p>')
  if(!u.admin&&!covered(u.postcode)) return show('<h2>Outside our area</h2><p>We don’t offer pick-up in '+clean(u.postcode)+' yet.</p>')
  show('<h2>'+(u.admin?'Block this time?':'Request lesson')+'</h2><p>'+when(slot)+'</p><form data-action="'+(u.admin?'block':'request')+'"><input type="hidden" name="slot" value="'+slot+'">'+
    (u.admin?'<label>Reason<input name="note" placeholder="Time off"></label>':'<p>Sam Whitaker · Manual Polo<br>90 minutes · £57 · '+clean(u.postcode)+'</p><label>Lesson type<select name="note"><option>First lesson</option><option>Regular lesson</option><option>Mock test</option></select></label><small>Sam will review your request. No payment is taken.</small>')+
    '<button class="primary">'+(u.admin?'Block slot':'Send request')+'</button></form>')
}
function calendar(){
  let today=date(data.today)
  let start=shift(today,offset*7-((today.getUTCDay()+6)%7))
  let days=Array.from({length:6},(_,i)=>shift(start,i))
  $('#prev').disabled=offset===0
  $('#next').disabled=iso(shift(start,7))>Object.keys(data.slots).at(-1)?.slice(0,10)
  $('#week').textContent=day(start)+' – '+day(days[5])+' '+days[5].getUTCFullYear()
  let html=days.map(d=>'<strong>'+day(d,{weekday:'short',day:'numeric'})+'</strong>').join('')
  for(let t of data.times){
    for(let d of days){
      const slot=iso(d)+' '+t, status=data.slots[slot]||'Blocked'
      const enabled=status==='Free'||(data.user?.admin&&data.slots[slot])
      const text=status==='Blocked'?'Unavailable':t+'<small>'+(status==='Free'?'Available':status)+'</small>'
      html+='<button class="'+status+'" data-slot="'+slot+'" aria-label="'+when(slot)+' '+status+'" '+(enabled?'':'disabled')+'>'+(status==='Blocked'?(data.user?.admin&&enabled?'Unblock':'—'):text)+'</button>'
    }
  }
  $('#calendar').innerHTML='<div class="grid">'+html+'</div>'
  $('#instruction').textContent=(data.user?.admin?'Select a free time to block it, or a reserved time to manage it.':'Choose a green time to request a 90-minute lesson. All times are local to Leeds.')+' Sundays closed.'
}
$('#prev').onclick=()=>{offset--;calendar()}
$('#next').onclick=()=>{offset++;calendar()}
$('#calendar').onclick=e=>{
  const slot=e.target.dataset.slot
  if(!slot) return
  if(data.slots[slot]==='Free') return select(slot)
  const row=data.lessons.find(r=>r.slot===slot&&r.status===data.slots[slot])
  if(row) show('<h2>Manage time</h2>'+card(row))
}
function card(r){
  const admin=data.user.admin, active=data.slots[r.slot]===r.status
  let buttons=''
  if(active){
    if(admin&&r.status==='Pending') buttons='<button class="primary" data-do="accept">Accept</button><button data-do="decline">Decline</button>'
    else buttons='<button data-do="cancel">'+(r.status==='Blocked'?'Unblock':'Cancel')+'</button>'
    if(!admin&&r.status==='Booked') buttons+='<button disabled>Pay £57 · unavailable</button>'
  }
  return '<article><div><strong>'+when(r.slot)+' · '+r.status+'</strong><br>'+
    (admin?clean([r.name,r.email,r.postcode].filter(Boolean).join(' · ')):'Sam Whitaker · 90 min · £57')+
    '<br><small>'+clean(r.note)+'</small></div><div class="actions" data-id="'+r.id+'">'+buttons+'</div></article>'
}
document.addEventListener('click',e=>{
  const action=e.target.dataset.do
  if(!action) return
  const id=e.target.parentElement.dataset.id
  const r=data.lessons.find(l=>String(l.id)===id)
  show('<h2>'+({accept:'Accept request?',decline:'Decline request?',cancel:r.status==='Blocked'?'Reopen time?':'Cancel lesson?'})[action]+'</h2><p>'+when(r.slot)+'</p><form data-action="'+action+'"><input type="hidden" name="id" value="'+id+'">'+
    (data.user.admin&&r.uid?'<label>Demo message (sample text only)<textarea name="reply" maxlength="300"></textarea></label>':'')+'<button class="primary">Confirm</button></form>')
})
function dashboard(){
  const u=data.user
  $('#home').hidden=!!u
  $('#desk').hidden=!u
  $('#account').innerHTML=u?'<button id="mine">'+(u.admin?'Instructor':'My lessons')+'</button><button id="out">Sign out</button>':'<button id="in">Instructor</button><button id="join">Try learner view</button>'
  if(!u){
    $('#desk').innerHTML=''
    $('#in').onclick=()=>login('staff')
    $('#join').onclick=()=>login('join')
    return
  }
  $('#mine').onclick=()=>$('#desk').scrollIntoView()
  $('#out').onclick=async()=>{await api({action:'logout'});location.replace('./')}
  const current=data.lessons.filter(r=>data.slots[r.slot]===r.status)
  const old=data.lessons.filter(r=>!current.includes(r))
  current.sort((a,b)=>Number(b.status==='Pending')-Number(a.status==='Pending'))
  $('#desk').innerHTML='<div class="tag">'+(u.admin?'Instructor diary':clean(u.name)+' / '+clean(u.postcode))+'</div><div class="row"><h2>'+(u.admin?'Requests & lessons':'My lessons')+'</h2>'+
    (u.admin?'<a class="primary" href="#" id="csv">Download spreadsheet ↓</a>':'<a class="primary" href="#times">Find a lesson ↓</a>')+'</div>'+
    (current.map(card).join('')||'<p>No upcoming lessons.</p>')+
    '<details '+(data.messages.length&&!u.admin?'open':'')+'><summary>'+(u.admin?'Simulated emails':'Messages')+' ('+data.messages.length+')</summary>'+
    (data.messages.map(m=>'<p>'+clean(m.body)+(u.admin?' · '+clean(m.email)+' · '+clean(m.delivery):'')+'</p>').join('')||'<p>No messages yet.</p>')+'</details><details><summary>History ('+old.length+')</summary>'+old.map(card).join('')+'</details>'
}
modal.onsubmit=async e=>{
  e.preventDefault()
  const form=e.target,action=form.dataset.action
  const body={action,...Object.fromEntries(new FormData(form))}
  form.querySelector('button').disabled=true
  try{
    const result=await api(body)
    modal.close()
    await refresh()
    if(['login','join'].includes(action)&&chosen) return select(chosen)
    chosen=''
    $('#desk').scrollIntoView()
    notify(result.synced===false?'Saved. Close the desktop CSV to allow updates.':({login:'Signed in',join:'Account created',request:'Request sent',block:'Time blocked',accept:'Lesson confirmed',decline:'Request declined',cancel:'Time released'})[action])
  }catch(err){
    $('#error').textContent=err.message
    form.querySelector('button').disabled=false
    if(!modal.open) notify('Please refresh to see your latest bookings.')
  }
}
$('#staff').onclick=()=>login('staff')
function map(){
  const points=[[304,265],[356,207],[217,213],[147,165],[82,111],[215,112],[348,109],[479,113],[112,264],[205,42],[368,42],[65,59]]
  $('#map').innerHTML='<svg viewBox="0 0 548 310" aria-label="Leeds area map"><path d="M40 65L151 20 375 15 522 95 425 218 305 295 66 279Z" fill="#eef1e8"/><path d="M0 42Q90 88 157 177T330 267T548 294" stroke="#9fcce9" stroke-width="10" fill="none"/><path d="M0 45L310 251 548 80M170 0L310 251 390 0M0 270L310 251 430 310M40 310Q-5 58 286 61T540 235" fill="none" stroke="white" stroke-width="7"/>'+
    Object.entries(data.areas).map(([key,name],i)=>'<g tabindex="0" role="button" aria-label="'+key+' '+name+'" data-area="'+key+'" transform="translate('+points[i].join(' ')+')"><rect x="-61" y="-21" width="122" height="42" rx="9" stroke="#b5c9b9"/><text text-anchor="middle" y="-3">'+name+'</text><text text-anchor="middle" y="14">'+key+'</text></g>').join('')+'</svg>'
}
function mark(key){
  document.querySelectorAll('[data-area]').forEach(g=>g.classList.toggle('active',g.dataset.area===key))
  $('#answer').textContent=Object.hasOwn(data.areas,key)?'Yes, we cover '+key+' · '+data.areas[key]+'.':'We don’t currently cover that district.'
}
$('#map').onclick=e=>{const g=e.target.closest('g');if(g) mark(g.dataset.area)}
$('#map').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}}
$('#check').onsubmit=e=>{
  e.preventDefault()
  const m=$('#check input').value.toUpperCase().replace(/\s/g,'').match(/^([A-Z]{1,2}\d[A-Z0-9]?)(\d[ABD-HJLNP-UW-Z]{2})$/)
  if(!m) return $('#answer').textContent='Enter a full postcode such as LS6 3AB.'
  code=m[1]+' '+m[2]
  mark(m[1])
}
async function refresh(){
  const fresh=await api()
  if(JSON.stringify(data)===JSON.stringify(fresh)) return
  if(data?.user&&fresh.messages.length>data.messages.length) notify('Your account has an update.')
  data=fresh
  $('#mode').textContent=data.demo?'Practice site · Sample data only':'Manual driving lessons'
  dashboard()
  calendar()
}
refresh().then(map).catch(()=>notify('Could not load the timetable. Refresh to retry.'))
setInterval(()=>{if(!modal.open&&!document.hidden) refresh().catch(()=>{})},15000)
