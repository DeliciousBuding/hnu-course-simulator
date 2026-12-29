import type {Course, Practice} from './model'
import {isMath} from './catalog'

export function totalCredits(courses:Course[]) {
  const credits=new Map<string,number>()
  for(const c of courses) credits.set(c.code,Math.max(credits.get(c.code)||0,c.credit))
  return Math.round([...credits.values()].reduce((sum,n)=>sum+n,0)*100)/100
}

export function decideSelection(course:Course,state:Practice,selected:Course[],math:boolean,seats:number,conflict:string|null):
  {error:string; counter?:'full'|'conflicts'|'creditCap'} {
  if(state.countdownEndsAt>Date.now()) return {error:'选课尚未开始，请等待倒计时结束。'}
  if(math&&!isMath(course)) return {error:'本轮仅限高等数学改选。'}
  if(state.enrolled.includes(course.id)) return {error:'已选过该课堂。'}
  if(math&&selected.some(isMath)) return {error:'高数改选需先退掉原高数课堂。'}
  if(seats<=0) return {error:'该课堂的模拟名额已满。',counter:'full'}
  if(conflict) return {error:'与“'+conflict+'”冲突。',counter:'conflicts'}
  if(state.scenario==='credit-cap'||totalCredits([...selected,course])>state.maxCredits)
    return {error:'超过当前学分上限（'+state.maxCredits+' 学分）。',counter:'creditCap'}
  return {error:''}
}
export function simulate(scenario:string) {
  if (scenario!=='super') return scenario;
  const r = Math.random();
  return r<.15?'silent':r<.32?'reject':r<.46?'lost':r<.6?'receipt':r<.76?'contested':r<.85?'slow':r<.93?'late-grid':'normal';
}
