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
