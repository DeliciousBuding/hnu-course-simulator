import { describe,expect,it } from 'vitest'
import { parseTime,importRows,resolveImported } from '../src/domain/import'
import { slotsOverlap,fmtSksj } from '../src/domain/time'
import { hash32,type Course } from '../src/domain/model'
import { semesterPolicy } from '../src/domain/semester'
import { seatModel } from '../src/domain/seats'
import { decideSelection,simulate } from '../src/domain/selection'
import type { Practice } from '../src/domain/model'
import { loadPractice,signatures } from '../src/storage'

it('拆节次、单双周和 CSV 引号',()=>{
  const odd=parseTime('1-16单周 星期一 1-2')
  expect(slotsOverlap(odd,parseTime('2-16双周 星期一 2-3'))).toBe(false)
  expect(slotsOverlap(odd,parseTime('3周 星期一 2-3'))).toBe(true)
  expect(fmtSksj(parseTime('1-8周 星期二 3-4'))).toContain('星期二 3-4')
  expect(importRows('课程编码,课程名称\nX,"A,B"','2026-2027-2')).toEqual([{code:'X',name:'A,B'}])
})

describe('存档升级',()=>{
  const courses:Course[]=[{id:'A',code:'ABC',name:'示例',tab:'主修选课',slots:[],credit:1}]
  const byId=new Map(courses.map(c=>[c.id,c]))
  const legacy='hnu-simulator:v1:2026-2027-2:'
  const key='hnu-simulator:v2:2026-2027-2'
  const old=legacy+hash32(JSON.stringify(courses))
  const state={enrolled:['A','B'],extras:[{...courses[0],id:'B',code:'B',tab:'已导入'}],group:'示例2401班',maxCredits:25,customLimit:true}
  const load=(values:Record<string,unknown>)=>loadPractice({
    ...values,getItem:(k:string)=>k in values?JSON.stringify(values[k]):null
  } as unknown as Storage,key,courses,byId)
  it('匹配旧数据，保留自定义上限、选课和导入记录',()=>{
    const result=load({[old]:state,[legacy+'123']:{...state,enrolled:[]}})
    expect(result.saved).toMatchObject(state)
    expect(result.notice).toBeFalsy()
  })
  it('损坏的排课只影响对应导入项',()=>{
    const bad={...courses[0],id:'C',slots:[{day:1,period:2,weeks:[0]}]}
    const result=load({[old]:{...state,enrolled:['A','B','C'],extras:[...state.extras,bad]}})
    expect(result.saved?.enrolled).toEqual(['A','B'])
    expect(result.notice).toContain('重新导入')
  })
  it('已清空的新版记录不可再从旧版恢复',()=>{
    expect(load({[old]:state,[key]:{...state,enrolled:[]}}).saved?.enrolled).toEqual([])
  })
  it('换学期不串档，多个不匹配版本不猜测',()=>{
    expect(load({[legacy.replace('-2:', '-1:')+'1']:state}).saved).toBeUndefined()
    expect(load({[legacy+'1']:state,[legacy+'2']:state}).notice).toBeTruthy()
  })
  it('课堂变更提示核对，停开课堂从预置中移除，导入课程保留',()=>{
    const result=load({[key]:{...state,enrolled:['A','B','C'],autoIds:['A','C'],signatures:{A:0}}})
    expect(result.saved?.enrolled).toEqual(['A','B'])
    expect(result.saved?.autoIds).toEqual(['A'])
    expect(result.notice).toContain('A')
    expect(result.notice).toContain('C')
    expect(load({[key]:{...state,signatures:signatures(['A'],byId)}}).notice).toBeFalsy()
  })
})

it('选课判定按实际拒绝原因返回唯一结果',()=>{
  const c:Course={id:'A',name:'示例',code:'T',tab:'主修选课',credit:2,slots:[]}
  const math={...c,name:'高等数学AⅡ'}
  const state:Practice={enrolled:[],extras:[],remaining:{},seatVersion:1,scenario:'normal',maxCredits:26.75,
    customLimit:false,countdownEndsAt:0,records:[]}
  expect(decideSelection(c,state,[],true,1,null).counter).toBe('wrongRound')
  expect(decideSelection(math,state,[{...math,id:'B'}],true,1,null).counter).toBe('mathHeld')
  expect(decideSelection(c,{...state,enrolled:['A']},[c],false,0,null).counter).toBe('duplicate')
  expect(decideSelection(c,{...state,countdownEndsAt:Date.now()+10000},[],false,0,null).counter).toBe('early')
})

it('拒绝零周、越界或倒序范围和无效节次，保留待定与边界值',()=>{
  for(const text of ['0周 星期一 1','0-2单周 星期一 1','1-54周 星期一 1','3-1周 星期一 1','1周 星期一 0','1周 星期一 1-13','周一第0012节第(1)周','周一第0113节第(1)周'])
    expect(()=>parseTime(text),text).toThrow()
  expect(parseTime('待定')).toEqual([])
  expect(parseTime('53周 星期日 12')).toEqual([{day:7,period:12,weeks:[53]}])
})

it('导入解析按通知单或唯一课号匹配，歧义和非法字段报错',()=>{
  const a:Course={id:'A-01',code:'A',name:'课程甲',tab:'主修选课',credit:2,slots:[]}
  const b1:Course={id:'B-01',code:'B',name:'课程乙',tab:'主修选课',credit:3,slots:[]}
  const b2:Course={id:'B-02',code:'B',name:'课程乙',tab:'主修选课',credit:3,slots:[]}
  const list=[a,b1,b2]
  const byId=new Map(list.map(c=>[c.id,c]))
  expect(resolveImported({id:'A-01'},list,byId,()=>undefined)).toBe(a)
  expect(resolveImported({code:'A'},list,byId,()=>undefined)).toBe(a)
  expect(()=>resolveImported({code:'B'},list,byId,()=>undefined)).toThrow(/多个课堂/)
  const custom=resolveImported({code:'C',name:'自定义',credit:'2.5',time:'1-8周 星期一 1-2'},list,byId,()=>undefined)
  expect(custom).toMatchObject({code:'C',name:'自定义',credit:2.5,tab:'已导入'})
  expect(custom.slots).toHaveLength(2)
  for(const bad of [{code:'C',name:'自定义',credit:-1},{code:'C',name:'自定义',credit:''},{id:123 as unknown as string},{code:'C',name:'自定义',credit:1,slots:[{day:1,period:1,weeks:[0]}]}])
    expect(()=>resolveImported(bad,list,byId,()=>undefined)).toThrow()
})

it('按学期与年级选择批次和学分上限，未知学期只开放自由练习',()=>{
  const spring=semesterPolicy('2026-2027-2')
  expect(spring.defaultLimit('示例2601班')).toBe(27.5)
  expect(spring.defaultLimit('示例2401班')).toBe(26.75)
  expect(spring.roundsFor('示例2601班').map(r=>r[0])).toEqual(['free','4','5a','math'])
  expect(spring.roundsFor('示例2401班').map(r=>r[0])).toEqual(['free','2','5b'])
  expect(spring.roundsFor()).toHaveLength(8)
  expect(spring.firstRound('未分级')).toBe('free')
  expect(spring.firstRound('示例2601班')).toBe('4')
  const next=semesterPolicy('2027-2028-1')
  expect(next.roundsFor('示例2601班').map(r=>r[0])).toEqual(['free'])
  expect(next.defaultLimit('示例2601班')).toBe(26.75)
})

it('容量优先使用参考值，估算至少一席，竞争不增加余量',()=>{
  const seats=seatModel({reference:{A:5,B:9},estimated:{A:10,C:1}})
  const course={id:'A',enrolled:6}
  expect(seats.baseSeats(course)).toBe(0)
  expect(seats.initial(course,true)).toBe(0)
  expect(seats.baseSeats({...course,id:'C'})).toBe(1)
  for(const id of ['B','D']) {
    const row={...course,id}
    expect(seats.initial(row,false)).toBe(seats.baseSeats(row))
    expect(seats.initial(row,true)).toBeGreaterThan(0)
    expect(seats.initial(row,true)).toBeLessThanOrEqual(Math.min(3,seats.baseSeats(row)))
  }
})

it('超级模拟按概率边界切换结果，其他模式不抽样',()=>{
  expect([0,.15,.32,.46,.60,.76,.85,.93].map(n=>simulate('super',()=>n)))
    .toEqual(['silent','reject','lost','receipt','contested','slow','late-grid','normal'])
  expect(simulate('normal',()=>{throw Error()})).toBe('normal')
})
