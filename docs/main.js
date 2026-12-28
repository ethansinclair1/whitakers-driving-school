const $ = s => document.querySelector(s)
const modal = $('dialog')
const clean = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let data, offset = 0, chosen = '', timer, code = ''
const date = d => new Date(d+'T12:00:00Z')
const iso = d => d.toISOString().slice(0,10)
const shift = (d,n) => new Date(+d+n*86400000)
const day = (d,options={day:'numeric',month:'short'}) => d.toLocaleDateString('en-GB',{...options,timeZone:'UTC'})
const when = slot => day(date(slot.slice(0,10)),{weekday:'short',day:'numeric',month:'short',year:'numeric'})+' · '+slot.slice(11)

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
  const lat=53.8003, lon=-1.5498, rad=Math.PI/180
  const size=256*2**11
  const x=l=>size*(l+180)/360
  const y=l=>size*(1-Math.asinh(Math.tan(l*rad))/Math.PI)/2
  const cx=x(lon), cy=y(lat), radius=8046.72*size/(40030228.884*Math.cos(lat*rad))
  const w=720,h=440
  const root=$('#map')
  let tiles=''
  for(let i=Math.floor((cx-w/2)/256);i<=Math.floor((cx+w/2)/256);i++){
    for(let j=Math.floor((cy-h/2)/256);j<=Math.floor((cy+h/2)/256);j++){
      tiles+='<image href="https://tile.openstreetmap.org/11/'+i+'/'+j+'.png" x="'+(256*i-cx+w/2)+'" y="'+(256*j-cy+h/2)+'" width="256.3" height="256.3"/>'
    }
  }
  const places=[['Headingley',53.82,-1.578],['Pudsey',53.796,-1.663],['Roundhay',53.837,-1.497],['Morley',53.745,-1.603],['Garforth',53.792,-1.388],['Horsforth',53.84,-1.64],['Rothwell',53.75,-1.48],['Adel',53.855,-1.585]]
  const labels=places.map(([n,a,b])=>'<text x="'+(360+x(b)-cx)+'" y="'+(220+y(a)-cy)+'" font-size="16" text-anchor="middle">'+n+'</text>').join('')
  root.innerHTML='<svg viewBox="0 0 720 440" role="img" aria-label="Five miles around Leeds Town Hall">'+labels+tiles+'<circle cx="360" cy="220" r="'+radius+'" fill="#174bea" fill-opacity=".13" stroke="#1649eb" stroke-width="4"/><circle cx="360" cy="220" r="10" fill="#174bea" stroke="white" stroke-width="4"/><rect x="276" y="237" width="168" height="32" rx="6" fill="#101e37"/><text x="360" y="259" font-size="18" fill="white" text-anchor="middle">Leeds Town Hall</text><circle id="pin" r="0" fill="#ed6617" stroke="white" stroke-width="3"/></svg><div style="text-align:right;background:white;padding:3px 9px;font-size:12px"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></div>'
  $('#check').onsubmit=async e=>{
    e.preventDefault()
    const answer=$('#answer'),pin=$('#pin')
    pin.setAttribute('r',0)
    code=$('#check input').value.toUpperCase().replaceAll(' ','')
    if(!/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][ABD-HJLNP-UW-Z]{2}$/.test(code)){
      answer.textContent='Enter a full UK postcode.'
      return
    }
    const button=$('#check button')
    button.disabled=true
    answer.textContent='Checking distance…'
    try{
      const response=await fetch('https://api.postcodes.io/postcodes/'+code,{signal:AbortSignal.timeout(9000)})
      if(response.status===404){answer.textContent='Postcode not found. Check the spelling.';return}
      const {latitude:a,longitude:b,postcode}= (await response.json()).result
      if(!Number.isFinite(a)||!Number.isFinite(b))throw Error()
      const arc=Math.sin((a-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(a*rad)*Math.sin((b-lon)*rad/2)**2
      const miles=2*3958.7613*Math.asin(Math.sqrt(arc))
      answer.textContent=postcode+' is '+miles.toFixed(2)+' miles away — '+(miles<=5?'inside':'outside')+' our pick-up area.'
      pin.setAttribute('cx',360+x(b)-cx)
      pin.setAttribute('cy',220+y(a)-cy)
      pin.setAttribute('r',10)
    }catch{
      answer.textContent='We couldn’t check this postcode. Please try again later.'
    }finally{button.disabled=false}
  }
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
