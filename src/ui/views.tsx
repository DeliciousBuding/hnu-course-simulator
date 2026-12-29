import { Component, memo, type KeyboardEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { $ } from '../dom'
import { fmtSksj } from '../domain/time'
import type { Course, Teaching } from '../domain/model'

interface Actions {
  onError(error:unknown):void
  onDetail():void
  details(c:Course):Teaching
  component(c:Course):string
  componentNote(c:Course,selected:Course[]):string
  seatInfo(c:Course,seats:number):string
  courseInfo(c:Course):string
  remainOf(c:Course):number
  conflictName(c:Course):string|null
  drop(c:Course):void
  enroll(c:Course):void
  extra(c:Course):boolean
  color(c:Course):string
  canDrop(c:Course):boolean
  selected(id:string):boolean
  empty():string
}

class RegionBoundary extends Component<{children:ReactNode;table:boolean;report:(error:unknown)=>void}> {
  state={failed:false,previous:this.props.children}
  static getDerivedStateFromProps(props:{children:ReactNode},state:{previous:ReactNode}){
    return props.children===state.previous?null:{failed:false,previous:props.children}
  }
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(error:Error){this.props.report(error)}
  render(){
    if(!this.state.failed) return this.props.children
    const retry=<button onClick={()=>this.setState({failed:false})}>显示失败，点击重试</button>
    return this.props.table?<tr><td className="empty" colSpan={13}>{retry}</td></tr>:retry
  }
}

function region(id:string,report:Actions['onError']) {
  const root=createRoot($(id))
  return (view:ReactNode)=>flushSync(()=>root.render(<RegionBoundary table={id!=='modes'} report={report}>{view}</RegionBoundary>))
}
function cell(value:string|undefined,kind='clamp') {
  return <td className={kind} title={value||''} tabIndex={value?-1:undefined}>{value}</td>
}
const modeButtons:[string,string][]=[['normal','正常选课'],['rush','热门抢课'],['super','超级模拟']]
function Modes({current}:{current:string}) {
  function onKeyDown(e:KeyboardEvent<HTMLDivElement>) {
    if(!(e.target instanceof HTMLButtonElement)) return
    const items=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const index=items.indexOf(e.target)
    const next=({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:items.length-1} as Record<string,number>)[e.key]
    if(next==null) return
    e.preventDefault()
    const target=items[(next+items.length)%items.length]
    for(const item of items) item.tabIndex=item===target?0:-1
    target.focus()
  }
  const active=modeButtons.some(([id])=>id===current)?current:'normal'
  return <div className="modes" role="group" aria-label="练习模式" onKeyDown={onKeyDown}>
    {modeButtons.map(([id,label])=>
      <button key={id} data-mode={id} aria-pressed={current===id} tabIndex={active===id?0:-1}>{label}</button>)}
  </div>
}

type RowProps={api:Actions;c:Course;extra:boolean;conflict:string|null;seats:number;seatTitle:string;
  selected:boolean;queued:boolean}
const CourseRow=memo(function CourseRow({api,c,extra,conflict,seats,seatTitle,selected,queued}:RowProps){
  const info=api.details(c), time=fmtSksj(c.slots), part=api.component(c)
  const teacher=(c.teacher||'教师待定').split(/[,，、]/)[0]+(/[,，、]/.test(c.teacher||'')?'等':'')
  const periods=[...new Set(time.split('\n').map(t=>t.replace(/^.*周 星期/,'周')))]
  function openDetail(course:boolean) {
    $('seat-title').textContent=c.name+(course?' · 课程详情':' · 模拟余量')
    $('seat-detail').textContent=(course?api.courseInfo(c)+'\n\n':'')+seatTitle
    $('seats').showModal()
    if(course) api.onDetail()
  }
  return <tr>
    {cell(c.id)}{cell(c.code)}
    <td><button className="course-name" title={[c.name,info.exam,'查看课程详情'].filter(Boolean).join(' · ')}
      onClick={()=>openDetail(true)}>{c.name}
      <span className="compact-info">{[teacher,part,info.sport,c.credit+' 学分'].filter(Boolean).join(' · ')}</span>
      <span className="compact-info">{periods.join(' / ')||'时间待定'}</span>
      {conflict&&<span className="compact-info conflict">与“{conflict}”冲突</span>}
    </button></td>
    {cell(c.openClass)}{cell([part,info.sport,extra?'跨班待核':null,info.exam,c.note].filter(Boolean).join(' · '))}
    <td>{c.credit}</td>{cell(c.teacher)}{cell(time.replace(/\n/g,'；\n')||'待定','multiline')}
    {cell(c.place||'待定')}{cell(c.campus||'待定')}{cell(conflict?'与“'+conflict+'”冲突':'','conflict')}
    <td><button className={seats?'seat-count':'seat-count full'} title={seatTitle}
      aria-label={'模拟余量 '+seats+' 人，查看来源'} onClick={()=>openDetail(false)}>{seats}</button></td>
    <td>{selected?<button className="danger drop-link" onClick={()=>api.drop(c)}>退课</button>:
      <button className="primary" disabled={queued} onClick={()=>api.enroll(c)}>
        {queued?<><i className="spin"/>处理中</>:'选课'}
      </button>}</td>
  </tr>
})

function Selected({courses,api}:{courses:Course[],api:Actions}) {
  if(!courses.length) return <tr><td className="empty" colSpan={7}>暂无已选课程</td></tr>
  return courses.map(c=>{
    const note=api.componentNote(c,courses), time=fmtSksj(c.slots), name=[c.name,api.component(c),note].filter(Boolean).join(' · ')
    return <tr key={c.id}><td>{c.code}</td>
      <td title={name} className={note?'conflict':'clamp'} tabIndex={-1}>{name}
        <span className="compact-info">{[c.teacher,time||'时间待定',c.campus].filter(Boolean).join(' · ')}</span>
      </td>
      <td>{c.credit}</td>{cell(c.teacher)}{cell(time||'待定','multiline')}<td>{c.campus||'待定'}</td>
      <td>{api.canDrop(c)?<button className="danger" onClick={()=>api.drop(c)}>退选</button>:'非本轮'}</td>
    </tr>
  })
}

function Timetable({courses,api}:{courses:Course[],api:Actions}) {
  const evening=courses.some(c=>c.slots.some(s=>s.period===12))?[9,10,11,12]:[9,10,11]
  return [[1,2],[3,4],[5,6],[7,8],evening].map((band,i)=>
    <tr key={i}>
      {cell('第'+'一二三四五'[i]+'大节\n'+band[0]+'–'+band[band.length-1],'multiline')}
      {[1,2,3,4,5,6,7].map(day=><td key={day}>
        {courses.filter(c=>c.slots.some(s=>s.day===day&&band.includes(s.period))).map(c=>
          <div key={c.id} className={'block '+api.color(c)}
            title={[c.name,c.teacher,c.place,fmtSksj(c.slots)].filter(Boolean).join('\n')}>
            {[c.name,api.component(c)].filter(Boolean).join(' · ')}
          </div>)}
      </td>)}
    </tr>)
}

// Render into the existing table sections so browser table layout and scroll anchors stay intact.
export function createViews(api:Actions) {
  const modes=region('modes',api.onError), rows=region('candidates',api.onError), results=region('enrolled',api.onError), schedule=region('schedule',api.onError)
  let current:Omit<RowProps,'queued'>[]=[], waiting=false, pending:string|null=null
  function renderPage() {
    rows(current.length?current.map(row=><CourseRow key={row.c.id} {...row} queued={pending===row.c.id}/>):
      waiting?null:<tr><td className="empty" colSpan={13}>{api.empty()}</td></tr>)
  }
  return {
    renderModes:(current:string)=>modes(<Modes current={current}/>),
    renderSelected:(courses:Course[])=>results(<Selected courses={courses} api={api}/>),
    drawSchedule:(courses:Course[])=>schedule(<Timetable courses={courses} api={api}/>),
    setQueued(id:string|null) {pending=id;renderPage()},
    renderRows(courses:Course[],blank:boolean,queued:string|null) {
      pending=queued
      waiting=blank
      current=courses.map(c=>{
        const seats=api.remainOf(c)
        return {api,c,seats,selected:api.selected(c.id),extra:api.extra(c),conflict:api.conflictName(c),seatTitle:api.seatInfo(c,seats)}
      })
      renderPage()
    }
  }
}
