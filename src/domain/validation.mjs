const inRange=(value,max)=>Number.isInteger(value) && value>=1 && value<=max
const text=value=>typeof value==='string' && value.trim().length>0

export function validSlots(slots) {
  return Array.isArray(slots) && slots.every(s=>inRange(s?.day,7) && inRange(s.period,12)
    && Array.isArray(s.weeks) && s.weeks.length>0 && s.weeks.every(w=>inRange(w,53)))
}

export function validCourse(c) {
  return [c?.id,c?.code,c?.name,c?.tab].every(text)
    && Number.isFinite(c.credit) && c.credit>=0 && validSlots(c.slots)
    && ['openClass','teacher','place','campus','category','note','noticeType'].every(k=>c[k]===undefined || typeof c[k]==='string')
    && (c.enrolled===undefined || (Number.isInteger(c.enrolled) && c.enrolled>=0))
}

export function validCatalog(data) {
  if(!text(data?.term) || !/^\d{4}-\d{4}-[123]$/.test(data.term)
    || !Array.isArray(data.courses) || !data.courses.length) return false
  const ids=new Set()
  for(const course of data.courses) {
    if(!validCourse(course) || ids.has(course.id)) return false
    ids.add(course.id)
  }
  return true
}
