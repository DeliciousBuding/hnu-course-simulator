import { validCourse } from './domain/validation.mjs'
import { hash32, type Course, type Practice } from './domain/model'

export function signatures(ids:string[], byId:Map<string,Course>) {
  const result:Record<string,number>={}
  for(const id of ids) {
    const c=byId.get(id)
    if(c) result[id]=hash32(JSON.stringify([c.code,c.name,c.credit,c.teacher,c.slots,c.place,c.campus]))
  }
  return result
}

export function loadPractice(store:Storage, key:string, courses:Course[], byId:Map<string,Course>) {
  let raw=store.getItem(key)
  let uncertain=false
  if(!raw) {
    const prefix=key.replace(':v2:',':v1:')+':'
    raw=store.getItem(prefix+hash32(JSON.stringify(courses)))
    if(!raw) {
      const keys=Object.keys(store).filter(k=>k.startsWith(prefix)&&/^\d+$/.test(k.slice(prefix.length)))
      if(keys.length>1) return {notice:'找到多份旧版课表，请从原版本导出后再导入。'}
      if(keys.length===1) { raw=store.getItem(keys[0]); uncertain=true }
    }
  }
  if(!raw) return {}
  const saved:Practice=JSON.parse(raw)
  if(!Array.isArray(saved?.enrolled)||!Array.isArray(saved.extras)) throw Error('无效的练习记录')
  const original=saved.extras.length
  saved.extras=saved.extras.filter(c=>validCourse(c))
  const extra=new Set(saved.extras.map(c=>c.id))
  const current=signatures(saved.enrolled,byId)
  const missing=saved.enrolled.filter(id=>!byId.has(id)&&!extra.has(id))
  const changed=saved.enrolled.filter(id=>byId.has(id)&&(uncertain||saved.signatures?.[id]!=null&&saved.signatures[id]!==current[id]))
  saved.enrolled=saved.enrolled.filter(id=>!missing.includes(id))
  saved.autoIds=saved.autoIds?.filter(id=>saved.enrolled.includes(id))
  const notice=[original!==saved.extras.length&&'部分导入课程格式无效，请重新导入',missing.length&&'已移除停开的课堂 '+missing.join('、'),changed.length&&'请核对更新后的课堂 '+changed.join('、')].filter(Boolean).join('。')
  return {saved,notice}
}
