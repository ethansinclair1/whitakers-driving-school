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
const storeKey='whitakers-v2'
const sessionKey='whitakers-session'
const accounts=()=>JSON.parse(localStorage.getItem(storeKey+'-accounts')||'[]')
async function verifyKey(password,salt){
  const bytes=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',bytes.encode(password),'PBKDF2',false,['deriveBits'])
  const derived=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes.encode(salt),iterations:600000,hash:'SHA-256'},key,256)
  return Array.from(new Uint8Array(derived)).join('-')
}
async function signIn(body){
  const email=body.email.trim().toLowerCase()
  const list=accounts()
  let account=list.find(a=>a.email===email)
  if(body.action==='join'){
    const name=body.name.trim()
    const code=body.postcode.toUpperCase().replaceAll(' ','')
    if(!/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][ABD-HJLNP-UW-Z]{2}$/.test(code)) throw Error('Enter a full UK postcode.')
    if(!/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)||!/^['’.A-Za-z -]{2,70}$/.test(name)) throw Error('Enter your full name and email.')
    if(body.password.length<10) throw Error('Use at least 10 characters.')
    if(account) throw Error('This email already has an account. Sign in instead.')
    const salt=crypto.randomUUID()
    account={name,email,postcode:code.slice(0,-3)+' '+code.slice(-3),id:crypto.randomUUID(),salt,key:await verifyKey(body.password,salt)}
    const latest=accounts()
    if(latest.some(a=>a.email===email)) throw Error('Email already registered.')
    localStorage.setItem(storeKey+'-accounts',JSON.stringify([...latest,account]))
  }else if(email==='admin'&&body.password==='password'){
    account={id:'instructor'}
  }else if(!account||account.key!==await verifyKey(body.password,account.salt)){
    throw Error('Incorrect email or password.')
  }
  sessionStorage.setItem(sessionKey,JSON.stringify({id:account.id,expires:Date.now()+43200000}))
  return {}
}
async function api(body){
  if(body?.action==='logout'){sessionStorage.removeItem(sessionKey);return {}}
  if(['join','login'].includes(body?.action))return signIn(body)
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(new Date())
  const slots={}
  for(let i=1;i<=42;i++){
    const d=shift(date(today),i)
    if(!d.getUTCDay()) continue
    for(const t of hours.slice(0,d.getUTCDay()===6?3:5)) slots[iso(d)+' '+t]='Free'
  }
  const diary=JSON.parse(localStorage.getItem(storeKey)||'null')||{
    lessons:Object.keys(slots).filter((_,i)=>i%7===2).map((slot,i)=>({slot,id:i+1,uid:0,name:'Instructor',status:'Booked',note:'Sample lesson'})),messages:[]
  }
  const session=JSON.parse(sessionStorage.getItem(sessionKey)||'{}')
  const uid=session.expires>Date.now()?session.id:null
  const admin=uid==='instructor'
  const profile=accounts().find(a=>a.id===uid)
  const user=admin?{name:'Instructor',admin:true}:profile?{name:profile.name,email:profile.email,postcode:profile.postcode}:null
  const active=['Pending','Booked','Blocked']
  for(const r of diary.lessons) if(slots[r.slot]&&active.includes(r.status)) slots[r.slot]=r.status
  if(!body) return {today,slots,times:hours,areas:districts,user,demo:true,lessons:user?diary.lessons.filter(r=>admin||r.uid===uid):[],messages:user?diary.messages.filter(m=>admin||m.uid===uid):[]}
  const {action,id,slot,note,reply}=body
  if(!user||(!admin&&!['request','cancel'].includes(action))||(admin&&action==='request'))throw Error('Permission denied.')
  let r
  if(action==='request'||action==='block'){
    if(slots[slot]!=='Free') throw Error('Please choose another time.')
    r={...user,slot,note,id:Date.now(),uid:admin?0:uid,status:admin?'Blocked':'Pending'}
    diary.lessons.push(r)
  }else{
    r=diary.lessons.find(x=>String(x.id)===id)
    if(!r||(!admin&&r.uid!==uid)||!active.includes(r.status)||!slots[r.slot]||(action!=='cancel'&&r.status!=='Pending')) throw Error('Time no longer available.')
    r.status={cancel:'Cancelled',decline:'Declined',accept:'Booked'}[action]
  }
  if(r.uid) diary.messages.unshift({uid:r.uid,email:r.email,delivery:'In-app',body:r.status+' · '+when(r.slot)+' '+(reply||'')})
  localStorage.setItem(storeKey,JSON.stringify(diary))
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
function login(kind){
  const join=kind==='join'
  show('<h2>'+(join?'Sign up':'Welcome back')+'</h2>'+
    (chosen?'<p>'+when(chosen)+'</p>':'')+
    '<form data-action="'+(join?'join':'login')+'">'+
    (join?'<label>Full name<input name="name" autocomplete="name" maxlength="70" required></label><label>Pick-up postcode<input name="postcode" value="'+clean(code)+'" autocomplete="postal-code" placeholder="LS20 8BX" required></label>':'')+
    '<label>'+(join?'Email':'Email or username')+'<input type="'+(join?'email':'text')+'" name="email" autocomplete="username" required></label>'+
    '<label>Password<input type="password" name="password" required autocomplete="'+(join?'new':'current')+'" '+(join?'minlength="10" placeholder="At least 10 characters"':'')+'></label>'+
    (join?'<small>Accounts and bookings stay in this browser only. Use sample details and a unique test password. No emails are sent.</small>':'')+
    '<button class="primary">'+(join?'Sign up':'Sign in')+'</button></form>'+
    '<button type="button" disabled style="width:100%;margin:0 0 14px">Continue with Google · unavailable</button><button id="switch">'+(join?'Already registered? Sign in':'Create an account')+'</button>')
  $('#switch').onclick=()=>login(join?'login':'join')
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
    (data.user.admin&&r.uid?'<label>Message to learner (optional)<textarea name="reply" maxlength="300"></textarea></label>':'')+'<button class="primary">Confirm</button></form>')
})
function dashboard(){
  const u=data.user
  $('#home').hidden=!!u
  $('#desk').hidden=!u
  $('#account').innerHTML=u?'<button id="mine">'+(u.admin?'Instructor':'My lessons')+'</button><button id="out">Sign out</button>':'<button id="in">Sign in</button><button id="join">Sign up</button>'
  if(!u){
    $('#desk').innerHTML=''
    $('#in').onclick=()=>login('login')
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
    '<details '+(data.messages.length&&!u.admin?'open':'')+'><summary>'+(u.admin?'Booking updates':'Messages')+' ('+data.messages.length+')</summary>'+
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
    if(['login','join'].includes(action)&&chosen&&!data.user?.admin) return select(chosen)
    chosen=''
    $('#desk').scrollIntoView()
    notify(result.synced===false?'Saved. Close the desktop CSV to allow updates.':({login:'Signed in',join:'Account created',request:'Request sent',block:'Time blocked',accept:'Lesson confirmed',decline:'Request declined',cancel:'Time released'})[action])
  }catch(err){
    $('#error').textContent=err.message
    form.querySelector('button').disabled=false
    if(!modal.open) notify('Please refresh to see your latest bookings.')
  }
}

function map(){
  const lat=53.876, lon=-1.715, rad=Math.PI/180
  const size=256*2**11
  const x=l=>size*(l+180)/360
  const y=l=>size*(1-Math.asinh(Math.tan(l*rad))/Math.PI)/2
  const cx=x(lon), cy=y(lat), radius=8046.72*size/(40030228.884*Math.cos(lat*rad))
  const w=720,h=440
  const root=$('#map')
  let tiles=''
  for(let i=Math.floor((cx-w/2)/256);i<=Math.floor((cx+w/2)/256);i++){
    for(let j=Math.floor((cy-h/2)/256);j<=Math.floor((cy+h/2)/256);j++){
      tiles+='<image href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/11/'+j+'/'+i+'" x="'+(256*i-cx+w/2)+'" y="'+(256*j-cy+h/2)+'" width="256.3" height="256.3"/>'
    }
  }
  root.innerHTML='<svg viewBox="0 0 720 440" role="img" aria-label="Five miles around Guiseley">'+tiles+'<circle cx="360" cy="220" r="'+radius+'" fill="#174bea" fill-opacity=".13" stroke="#71cfff" stroke-width="4"/></svg><div style="text-align:right;background:white;padding:3px 9px;font-size:12px"><a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9">Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community</a></div>'
  $('#check').onsubmit=async e=>{
    e.preventDefault()
    const answer=$('#answer')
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
  $('#mode').textContent=data.demo?'Guiseley · West Yorkshire':'Manual driving lessons'
  dashboard()
  calendar()
}
refresh().then(map).catch(()=>notify('Could not load the timetable. Refresh to retry.'))
setInterval(()=>{if(!modal.open&&!document.hidden) refresh().catch(()=>{})},15000)
