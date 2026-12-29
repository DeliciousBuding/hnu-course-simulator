import './styles.css'
import { initUsage } from './telemetry'
import { start } from './app'
import type { Catalog } from './domain/model'

const usage=initUsage()
const message=document.getElementById('boot-message')!

async function loadCatalog(path:string,term:string) {
  const url=new URL(path,document.baseURI).href
  for(const retry of [false,true]) {
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),8000)
    const since=performance.now()
    let reason='network'
    let data:Catalog
    try {
      const response=await fetch(url,{
        cache:retry?'reload':'force-cache',credentials:'same-origin',signal:controller.signal
      })
      if(!response.ok) {
        if(response.status>=400 && response.status<600) reason='http'+response.status
        throw Error('课程清单请求失败')
      }
      data=await response.json()
      if(data?.term!==term || !Array.isArray(data.courses) || !data.courses.length ||
        data.courses.some(c=>!c?.id||!c.code||!c.name||!c.tab||!Number.isFinite(c.credit)||!Array.isArray(c.slots))) {
        reason='invalid'
        throw Error('课程清单与学期或数据格式不符')
      }
    } catch(error) {
      if(controller.signal.aborted) reason='timeout'
      else if(error instanceof SyntaxError) reason='parse'
      usage.metric((retry?'retry_':'first_')+reason)
      if(retry) {
        usage.metric('loadCatalog')
        usage.flush()
        message.textContent='课程清单加载失败，请稍后重试。'
        return null
      }
      message.textContent='正在重新获取课程清单…'
      continue
    } finally {
      clearTimeout(timer)
    }
    usage.catalog(url,since,retry)
    return data
  }
}

async function boot() {
  const element=document.getElementById('catalog')!
  const path=element.dataset.src
  let data:Catalog|null
  if(path) {
    const catalog=await loadCatalog(path,element.dataset.term!)
    if(!catalog) return
    data=catalog
  } else data=JSON.parse(element.textContent!)
  if(location.search==='?reload=1') history.replaceState(null,'',location.pathname)
  start(data,usage)
  document.getElementById('boot')!.remove()
  document.body.removeAttribute('data-loading')
  usage.timing('ready',0)
}

boot().catch(error=>{
  usage.metric('bootFailed')
  usage.flush()
  message.textContent='页面加载失败，请检查网络后重试。'
  console.error(error)
})
