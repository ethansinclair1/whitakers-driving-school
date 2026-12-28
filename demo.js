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
