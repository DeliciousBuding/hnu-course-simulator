import './styles.css'
import { start } from './app'
import type { Catalog } from './domain/model'

async function boot() {
  const element=document.getElementById('catalog')!
  const path=element.dataset.src
  let data:Catalog|null
  if(path) {
    const response=await fetch(path,{cache:'force-cache',credentials:'same-origin'})
    if(!response.ok) throw Error('课程清单加载失败')
    data=await response.json()
    if(!data?.courses?.length||data.term!==element.dataset.term) throw Error('课程清单版本不匹配')
  } else data=JSON.parse(element.textContent!)
  if(location.search==='?reload=1') history.replaceState(null,'',location.pathname)
  start(data)
  document.getElementById('boot')!.remove()
  document.body.removeAttribute('data-loading')
}

boot().catch(error=>{
  document.getElementById('boot-message')!.textContent='页面加载失败，请检查网络后重试。'
  console.error(error)
})
