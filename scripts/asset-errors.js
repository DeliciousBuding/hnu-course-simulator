// Runs before the bundle, only in the published HTML. Never send resource URLs.
(() => {
  const sent=new Set()
  window.addEventListener('error',event=>{
    const target=event.target
    const key=target instanceof HTMLScriptElement && target.type==='module'?'loadScript':
      target instanceof HTMLLinkElement && target.rel==='stylesheet'?'loadStyle':''
    if(!key||sent.has(key)) return
    sent.add(key)
    if(key==='loadScript') {
      const show=()=>{
        const note=document.getElementById('boot-message')
        if(note) note.textContent='选课程序加载失败，请重新加载。'
      }
      if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',show,{once:true})
      else show()
    }
    if(location.origin!=='https://deliciousbuding.github.io' ||
       !['/hnu-course-simulator/','/hnu-course-simulator/index.html'].includes(location.pathname)) return
    try {
      const pref=localStorage.getItem('hnu-simulator:usage')
      if(pref==='off'||(pref!=='on'&&(navigator.globalPrivacyControl||navigator.doNotTrack==='1'))) return
      const body=JSON.stringify({build:'BUILD_ID',metrics:{[key]:1}})
      fetch('https://hnu-stats.delicious233.com/stats',{method:'POST',credentials:'omit',
        referrerPolicy:'no-referrer',redirect:'error',keepalive:true,body}).catch(()=>{})
    } catch {}
  },true)
})()
