import { start, downloadBackup } from './suite.mjs'
const url='https://hjzbaepdiguxgrqbbhgf.supabase.co/rest/v1/rpc/suite_v1'
const apikey='sb_publishable_gRUZOI_-KtbF3X159YzS3A_k3L7OBvb'
export function device({kind,empty,validate,read,write}) {
  const key='3bot-pair:'+kind
  let engine, text='',conflict=false
  const field=()=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
  const status=(s,c=false)=>{
    text=s;conflict=c
    window.dispatchEvent(new CustomEvent('suite-status',{detail:{text,conflict,linked:!!field()}}))
  }
  async function call(op,credential,args={}) {
    const r=await fetch(url,{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
      headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({op,app_name:kind,credential,...args}),
      signal:AbortSignal.timeout(20000)})
    if(!r.ok)throw Error([401,403].includes(r.status)?'denied':'network')
    return r.json()
  }
  function connect(){
    engine?.stop()
    const session=field()
    if(!session){status('غير مرتبط');return}
    engine=start({kind,empty,read,write,validate,status,owner:session.owner,
      valid:()=>field()?.token===session.token,rpc:(op,args)=>call(op,session.token,args)})
  }
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)connect()})
  window.addEventListener('suite-action',async e=>{
    const action=e.detail
    try{
      if(action==='status')return status(text,conflict)
      if(action==='pair'&&!field()){
        const code=prompt('ألصق رمز الربط المؤقت الذي أنشأته أنت من حساب رفيقي فقط')
        if(!code)return
        if(!/^[a-f0-9]{32}$/.test(code.trim()))throw Error('code')
        const session=await call('claim',code.trim())
        const ownerKey=key+':owner'
        const old=localStorage.getItem(ownerKey)
        if(old&&old!==session.owner) {
          await call('unlink',session.token)
          status('هذا المتصفح مرتبط ببيانات حساب آخر. استخدم ملف متصفح منفصلًا.');return
        }
        if(!session.email||!session.token||!session.owner||field()||
          !confirm('هل هذا حسابك في رفيقي؟ '+session.email+'\nستُزامن بيانات '+kind+' الحالية والجديدة، بما فيها المحذوفات المؤقتة إن وجدت، مع هذا الحساب عبر Supabase. لا توافق على حساب شخص آخر.')) {
          await call('unlink',session.token);return
        }
        localStorage.setItem(ownerKey,session.owner)
        localStorage.setItem(key,JSON.stringify({owner:session.owner,token:session.token}))
        connect()
      }else if(action==='unlink'&&field()){
        const auth=field()
        engine?.stop()
        localStorage.removeItem(key);status('توقف الربط على هذا الجهاز. بقيت البيانات المحلية.')
        try{await call('unlink',auth.token)}catch{status('توقف محليًا. ألغِ الأجهزة من رفيقي لإبطال الرمز في الخادم.')}
      }else if(action==='backup'&&field())await downloadBackup(kind,field().owner)
      else if(action==='sync')engine?.run()
      else if(conflict&&['local','remote'].includes(action)&&confirm('سيتم اعتماد الجانب المختار للسجلات المتعارضة على كل الأجهزة. متابعة؟'))engine?.run(action)
    }catch{status('تعذّر إتمام الطلب. تحقّق من الربط والاتصال.')}
  })
  try{connect()}catch{status('التخزين المحلي غير متاح')}
}

export function panel(el) {
  const show=({detail:{linked,text,conflict}})=>{
    el.replaceChildren()
    el.dir='rtl'
    const label=document.createElement('p')
    label.textContent='مزامنة رفيقي · '+(text||'بانتظار الاتصال')
    el.append(label)
    const actions=linked?[['sync','مزامنة الآن'],['backup','تنزيل نسخة الأمان'],['unlink','فصل الجهاز']]:[['pair','ربط برمز رفيقي']]
    if(conflict)actions.push(['local','اعتماد المحلي'],['remote','اعتماد السحابة'])
    for(const [action,title] of actions) {
      const btn=document.createElement('button')
      btn.type='button';btn.className='suite-button';btn.textContent=title
      btn.onclick=()=>window.dispatchEvent(new CustomEvent('suite-action',{detail:action}))
      el.append(btn)
    }
  }
  window.addEventListener('suite-status',show)
  window.dispatchEvent(new CustomEvent('suite-action',{detail:'status'}))
  return ()=>window.removeEventListener('suite-status',show)
}
