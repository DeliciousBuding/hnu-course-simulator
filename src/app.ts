import { validSlots } from './domain/validation.mjs'
import { createCatalog,gradeOf,isMath,type Plan } from './domain/catalog'
import { totalCredits,decideSelection,simulate } from './domain/selection'
import { $ } from './dom'
import type { initUsage } from './telemetry'
import { labels, hash32, type Catalog, type Course, type Practice } from './domain/model'
import { demoCatalog } from './domain/demo'
import { slotsOverlap, fmtSksj, DAY_CN } from './domain/time'
import { parseTime, importRows } from './domain/import'
import { signatures, loadPractice } from './storage'
import { createViews } from './ui/views'

export function start(embedded:Catalog|null,usage:ReturnType<typeof initUsage>) {


const modes:Record<string,string[]> = {
  normal: ['正常选课', '按参考容量和已选人数计算余量。缺少参考容量的课堂保留练习名额。', '余量只随你的选课和退课变化。'],
  rush: ['热门抢课', '其他同学会随时选课或退课。点击「查询」更新余量。', '有余量的课堂开局剩 1–3 个名额，点击「查询」查看变化。'],
  super: ['超级模拟', '方案外课程需先查询。提交超时后，点击「刷新结果」核对课表。连续 10 分钟未操作或在另一窗口进入此模式，当前会话将结束。', '模拟选课高峰期的排队、卡顿、丢包和名额竞争。'],
  slow: ['高峰卡顿', '提交后等待 1.5 秒显示结果。'],
  silent: ['点击无响应', '点击后页面无变化，课程未选入。可在演练记录中查看操作。'],
  reject: ['排队后失败', '排队结束后提示选课失败，名额保持不变。'],
  lost: ['请求丢包', '请求未送达。超时后点击「刷新结果」核对课表。'],
  receipt: ['回执丢失', '系统已处理请求，页面未收到结果。点击「刷新结果」更新课表。'],
  conflict: ['时间冲突演练', '各分类预设一门时间冲突课程，使用「过滤冲突课程」可将其隐藏。'],
  'credit-cap': ['学分上限演练', '模拟已达到学分上限，新选课程会被拒绝。']
};

const term = embedded?.term || document.querySelector<HTMLMetaElement>('meta[name="demo-term"]')!.content;
const title = term.slice(0,9) + '学年' + ({1:'秋季',2:'春季',3:'夏季'}[term.split('-')[2]] || '') + '学期本科生分批次选课';

const courses = embedded?.courses || demoCatalog();
const byId = new Map(courses.map(c => [c.id,c]));
const storageKey = 'hnu-simulator:v2:' + term + (embedded ? '' : ':demo');
$('limit-note').hidden=term!=='2026-2027-2';
const capacity = embedded?.capacity || {reference:{},estimated:{}};
const seatVersion = hash32('seats-v2:'+JSON.stringify(capacity));
const spring=term==='2026-2027-2';
const defaultLimit=(group?:string)=>spring && gradeOf(group)===26?27.5:26.75;
const defaults = ():Practice => ({ customLimit:false, enrolled:[], extras:[], remaining:{}, seatVersion, scenario:'normal', maxCredits:26.75, countdownEndsAt:0, records:[] });
let state = defaults();
let migrationNote='';
let migrating=false;
try {
  const {saved,notice}=loadPractice(localStorage,storageKey,courses,byId);
  migrationNote=notice||'';
  if(notice) usage.metric('reviewNeeded');
  migrating=!!saved&&!localStorage.getItem(storageKey);
  if (saved && Array.isArray(saved.enrolled) && Array.isArray(saved.extras)) {
    state = {...state,...saved,seatVersion};
    if (saved.customLimit==null) state.customLimit=![26.5,26.75,defaultLimit(saved.group)].includes(state.maxCredits);
    if (saved.seatVersion!==seatVersion) state.remaining={};
    if (saved.seatVersion==null && saved.maxCredits===26.5 && term==='2026-2027-2') state.maxCredits=26.75;
  }
} catch {
  usage.metric('migrationFailed');
  migrationNote='练习记录读取失败，请检查浏览器存储设置。';
}
function findCourse(id:string) { return byId.get(id) || state.extras.find(c => c.id === id)!; }
state.enrolled = state.enrolled.filter(id => findCourse(id));
const ownerKey=storageKey+':active';
let owner='',expired=false,lastAction=0;
function expire(reason:string) {
  if (expired) return;
  usage.count('expired');
  usage.end();
  expired=true; inFlight=null; searchNumber++;
  clearTimeout(scheduleTimer);
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
  $('expired-reason').textContent=reason;
  $('expired').showModal();
}
$('expired').oncancel=e=>e.preventDefault();
$('reenter').onclick=()=>location.reload();
function checkSession() {
  if (expired) return false;
  if (!owner) return true;
  if (owner!=='local') try {
    if (localStorage.getItem(ownerKey)!==owner) expire('另一窗口已进入模拟选课，本窗口停止提交。');
  } catch {}
  if (Date.now()-lastAction>=600000) expire('已连续 10 分钟未操作，本次模拟会话已超时。');
  return !expired;
}
function startSession() {
  lastAction=Date.now();
  owner=crypto.getRandomValues(new Uint32Array(4)).join('-');
  try { localStorage.setItem(ownerKey,owner); } catch { owner='local'; }
}
window.addEventListener('storage',e=>{
  if (e.key===ownerKey || e.key===null) checkSession();
});
for (const type of ['pointerdown','keydown','wheel','click']) {
  document.addEventListener(type,e=>{
    if (!owner || $('expired').contains(e.target as Node)) return;
    if (checkSession()) lastAction=Date.now();
    else { e.preventDefault(); e.stopImmediatePropagation(); }
  },true);
}
function save() {
  if (!checkSession()) return;
  try {
    const snapshot=unconfirmed||state;
    snapshot.signatures=signatures(snapshot.enrolled,byId);
    localStorage.setItem(storageKey,JSON.stringify(snapshot));
    return true;
  }
  catch { usage.metric('storageFailed'); $('source-note').textContent = '浏览器存储不可用，本次练习不会持久保存。'; return false; }
}
function record(text:string) {
  state.records.unshift({at: Date.now(),text});
  state.records.length = Math.min(state.records.length,50);
  save();
}
let messageTimer:number|undefined;
function notify(text:string,type='') {
  clearTimeout(messageTimer);
  $('message').hidden = false;
  $('message').className = type;
  $('message').textContent = text;
  messageTimer = setTimeout(() => { $('message').hidden = true; }, type === 'error' ? 4200 : 2400);
}
function confirmAction(title:string,detail:string,action:()=>void) {
  $('confirm-title').textContent = title;
  $('confirm-detail').textContent = detail;
  $('confirm-ok').onclick = () => { $('confirm').close(); action(); };
  $('confirm').showModal();
}
function element<K extends keyof HTMLElementTagNameMap>(tag:K, text?:unknown, cls='') {
  const el = document.createElement(tag);
  if (text != null) el.textContent = String(text);
  if (cls) el.className = cls;
  return el;
}
const {classCourses,classNames,classKey,details,planFor,classify,component,componentNote,special}=createCatalog(courses,embedded)
let currentPlan:Plan|null=null
const courseTab=(c:Course,plan=currentPlan)=>classify(c,plan)
const rounds:[string,string,string,number[]?][]=[
  ['free','自由练习','全天开放'],
  ['1','第一批 · 2022 级五年制、2023 级等','12月27日', [22,23]],
  ['2','第二批 · 2024 级','12月28日',[24]],
  ['3','第三批 · 2025 级','12月29日',[25]],
  ['4','第四批 · 2026 级','12月30日',[26]],
  ['5a','第五批 · 2026 级','12月31日 12:30–14:30',[26]],
  ['5b','第五批 · 非 2026 级','12月31日 18:00–20:00',[22,23,24,25]],
  ['math','高等数学改选 · 2026 级','2027年3月5日 12:30–17:30',[26]]
];
function mathRound() { return spring && state.round==='math'; }
function setupRounds() {
  currentPlan=planFor(state.group);
  tabCourses.clear();
  const grade=gradeOf(state.group);
  const select=$('round');
  select.replaceChildren();
  for (const [id,name,,grades] of rounds) {
    if (grades && (!spring || (grade && !grades.includes(grade)))) continue;
    select.add(new Option(name,id));
  }
  select.value=state.round||'free';
  if (!select.value) select.value='free';
  state.round=select.value;
  $('batch-field').hidden=!spring;
  $('class-help').textContent=state.group?'点击班级可查看预置课程或更换班级。':
    spring?'选班后自动匹配课表和批次；不选班也可直接练习。':'选班后自动匹配课表；不选班也可直接练习。';
  $('choose-class').textContent=state.group||'选择班级';
  const [id,name,time]=rounds.find(r=>r[0]===state.round)!;
  $('batch-title').textContent=id==='free'?title:name;
  $('round-time').textContent=/^[1-4]$/.test(id)?time+'\n12:30–14:30、18:00–19:00':time;
  $('round-info').textContent=mathRound()?
    '本轮限高等数学改选，需先退掉已选的高等数学课堂。'+(competitive()?'退选后名额可能被其他同学选走。':''):
    id!=='free'?'练习全天开放。':'';
  practiceConflicts.clear();
  if (state.scenario==='conflict') for (const label of labels) {
    const c=coursesInTab(label).find(x=>x.slots.length && baseSeats(x)>0 && !state.enrolled.includes(x.id));
    if (c) practiceConflicts.add(c.id);
  }
  for (const [i,button] of [...$('tabs').querySelectorAll('button')].entries()) button.disabled=mathRound() && i!==0;
}
$('round').onchange=()=>{
  state.round=$('round').value;
  setupRounds(); save();
};
const practiceConflicts=new Set();
const moduleMenu=$('module');
for (const version of ['2024','2020'] as const) {
  const choices=new Set(courses.map(c=>details(c)[version]).filter(Boolean));
  if (!choices.size) continue;
  const group=element('optgroup');
  group.label=version+' 版';
  for (const name of choices) group.append(new Option(name,version+':'+name));
  moduleMenu.append(group);
}
moduleMenu.disabled=moduleMenu.options.length===1;
function capacityOf(c:Course) {
  return capacity.reference[c.id] ?? capacity.estimated[c.id];
}
function baseSeats(c:Course) {
  const limit = capacityOf(c);
  // 估算容量不能证明已满，缺少参考容量时至少留一个练习名额。
  if (limit != null) return Math.max(capacity.reference[c.id]!=null?0:1,limit-(c.enrolled??0));
  const h = hash32(c.id) % 100;
  return h < 34 ? (h % 3) + 1 : (h % 35) + 4;
}
function competitive() {
  return state.scenario==='rush' || state.scenario==='super';
}
function seedRemaining(c:Course) {
  const base=baseSeats(c);
  if (!competitive() || !base) return base;
  return Math.min(base,1+hash32('rush:'+c.id)%3);
}
function courseInfo(c:Course) {
  const m=details(c);
  const lines=[[c.code,c.category,component(c),m.attribute?'属性：'+m.attribute:'',m.exam].filter(Boolean).join(' · ')];
  const ref=currentPlan?.audience.has(c) && currentPlan.reviewed?.[c.code];
  if (ref) {
    const [version,category,semester,kind]=ref;
    lines.push([version+' 版培养方案',category,semester?'建议第 '+semester+' 学期':''].filter(Boolean).join(' · '));
    if (kind==='series') lines.push('原方案将多个学期合并列示，仅计当前课堂的学分。');
    if (kind==='alias') lines.push('原方案与本学期课名略有差异，已核对课号和学分。');
  }
  lines.push('通知单号：'+c.id,[c.teacher,c.credit+' 学分',c.campus].filter(Boolean).join(' · '),fmtSksj(c.slots)||'时间待定',c.place||'地点待定');
  if (m.sport) lines.push(m.sport);
  for (const v of ['2024','2020'] as const) if (m[v]) lines.push(v+' 版 · '+m[v]);
  if (currentPlan && courseTab(c)===labels[0] && !currentPlan.audience.has(c) && c.category==='专业选修')
    lines.push('培养方案内专业选修，本班开课名单未列出，按跨班课程处理。');
  if (m.verified && m.attribute==='必修' && c.category==='专业选修')
    lines.push('汇总表和班级课表均标为必修，培养方案列为专业选修。');
  if (component(c)) {
    const pair=courses.filter(x=>x.code===c.code && component(x) && component(x)!==component(c) &&
      classCourses.get(state.group||'')?.has(x) && classCourses.get(state.group||'')?.has(c));
    if (pair.length===1) lines.push('本班对应'+component(pair[0])+'课堂：'+pair[0].id+'（需分别选择）');
    else lines.push('讲授和指导课需按分组分别选择，不自动联选。');
  }
  if (c.openClass) lines.push('开课班级：'+c.openClass);
  if (c.note) lines.push('备注：'+c.note);
  return lines.join('\n');
}
function seatInfo(c:Course,shown:number) {
  const limit=capacityOf(c);
  const source=limit==null ? '缺少容量参考，余量由模拟器生成。'
    : (capacity.reference[c.id]!=null ? '汇总表参考容量 ' : '同类课堂估算容量 ')+limit+' 人，参考已选 '+c.enrolled+' 人。'
      +(capacity.reference[c.id]==null && (c.enrolled??0)>=limit?'估算余量不足，保留 1 个练习名额。':
        (c.enrolled??0)>limit?'已选超过容量，基础余量按 0 计算。':'');
  const lines=[source,'基础余量 '+baseSeats(c)+' 人'];
  if (competitive()) lines.push('模拟竞争后开局 '+seedRemaining(c)+' 人');
  lines.push('本次查询显示 '+shown+' 人');
  return lines.join('\n');
}

function remainOf(course:Course) {
  if (Object.prototype.hasOwnProperty.call(state.remaining, course.id)) {
    return state.remaining[course.id];
  }
  return seedRemaining(course);
}

function creditTotal(ids = state.enrolled) {
  return totalCredits(ids.map(findCourse))
}
function conflictName(course:Course) {
  if (state.scenario === 'conflict' && practiceConflicts.has(course.id) && !state.enrolled.includes(course.id)) {
    return '演练预留时段';
  }
  if (!course.slots || !course.slots.length) return null;
  for (const id of state.enrolled) {
    if (id === course.id) continue;
    const e = findCourse(id);
    if (e && slotsOverlap(course.slots, e.slots)) return e.name;
  }
  return null;
}

// 仅复用当前班级和批次的分类，余量和冲突每次按现状筛选。
const tabCourses=new Map<string,Course[]>();
function coursesInTab(tabLabel:string) {
  if (tabLabel===labels[5]) return [];
  if (mathRound()) {
    const own=[...(classCourses.get(state.group||'')||[])].find(isMath);
    return tabLabel===labels[0]?courses.filter(c=>isMath(c) && (!own || c.code===own.code)):[];
  }
  if (!tabCourses.has(tabLabel)) tabCourses.set(tabLabel,courses.filter(c=>courseTab(c)===tabLabel));
  return tabCourses.get(tabLabel)!;
}

function listFor(tab:string, q:URLSearchParams) {
  let items=coursesInTab(tab);
  if (tab===labels[2] && q.get('module')) {
    const [version,name]=q.get('module')!.split(':');
    items=items.filter(c=>details(c)[version as '2024'|'2020']===name);
  }
  const kcxx = (q.get('kcxx') || '').trim().toLowerCase();
  const skls = (q.get('skls') || '').trim().toLowerCase();
  const skxq = q.get('skxq') ?? '';
  const skjc = q.get('skjc') ?? '';
  const endJc = q.get('endJc') ?? '';
  const sfct = q.get('sfct') === 'true';

  if (kcxx) {
    const key=classKey(kcxx);
    const matched=classCourses.get(classNames.get(key)||'');
    items = items.filter(
      (c) =>
        c.code.toLowerCase().includes(kcxx) ||
        c.name.toLowerCase().includes(kcxx) ||
        details(c).sport?.includes(kcxx) ||
        c.id.toLowerCase().includes(kcxx) ||
        (matched ? matched.has(c) : (c.openClass || '').toLowerCase().includes(kcxx)),
    );
  }
  if (skls) items = items.filter((c) => (c.teacher || '').toLowerCase().includes(skls));
  if (skxq || skjc || endJc) {
    items = items.filter((c) => c.slots.some((s) =>
      (!skxq || s.day === Number(skxq)) && (!skjc || s.period >= Number(skjc)) && (!endJc || s.period <= Number(endJc))
    ));
  }
  const conflictMode = state.scenario === 'conflict';
  if (sfct) items = items.filter((c) => !conflictName(c));
  if (conflictMode && !sfct) {
    const conflicts:Course[] = [], rest:Course[] = [];
    for (const item of items) (conflictName(item) ? conflicts : rest).push(item);
    return conflicts.concat(rest);
  }
  return items;
}




let tab = labels[0], page = 1, query:URLSearchParams|null = new URLSearchParams();
let inFlight:{id?:string;syncing?:boolean}|null = null, unconfirmed:Practice|null = null;
function stats() {
  const count = new Set(state.enrolled.map(id=>findCourse(id).code)).size;
  const credits=creditTotal();
  const summary = '已选 ' + count + ' 门 · ' + credits + ' 学分';
  $('stats').textContent = summary;
  $('entry-selected').hidden = !state.enrolled.length;
  $('entry-selected').textContent = summary;
  const [name,help,brief] = modes[state.scenario];
  $('scenario-help').textContent = brief || name+' · '+help;
  const unscheduled=state.enrolled.filter(id=>!findCourse(id).slots.length).length;
  $('total').textContent = '总学分 ' + credits + ' / ' + state.maxCredits+(unscheduled?' · '+unscheduled+' 个课堂时间待定':'');
  $('entry-mode').value = state.scenario;
  $('mode-name').textContent = modes[state.scenario][0];
  $('entry-limit').value = String(state.maxCredits);
  $('mode-help').textContent = modes[state.scenario][1];
  renderModes(state.scenario);
}

function drawCandidates() {
  const waiting=query===null;
  $('query-hint').hidden=!waiting;
  $('size').disabled=waiting;
  $('pageNumber').disabled=waiting;
  $('pageNumber').parentElement!.hidden=waiting;
  const matches = query ? listFor(tab,query) : [];
  const rows = query?.has('sfym') ? matches.filter(c=>remainOf(c)>0) : matches;
  const hidden=matches.length-rows.length;
  $('capacity-note').textContent=hidden?'已隐藏 '+hidden+' 个已满课堂，取消「过滤已满课程」可查看。':'点击模拟余量可查看名额来源。';
  const size = +$('size').value, pages = Math.max(1,Math.ceil(rows.length/size));
  page = Math.max(1,Math.min(page,pages));
  $('count').textContent = waiting ? '等待查询' : '共 ' + rows.length.toLocaleString('en-US') + ' 条';
  $('pages').textContent = waiting ? '—' : page + ' / ' + pages;
  $('prev').disabled = page===1;
  $('next').disabled = page===pages;
  $('pageNumber').max = String(pages);
  $('pageNumber').value = String(page);
  renderRows(rows.slice((page-1)*size,page*size),waiting,inFlight?.id??null);
}

let scheduleTimer:number|undefined;
function drawResults(late=false) {
  clearTimeout(scheduleTimer);
  const selected = state.enrolled.map(findCourse);
  renderSelected(selected);
  if (late) scheduleTimer=setTimeout(()=>drawSchedule(selected),3000);
  else drawSchedule(selected);
}
function drawAll(late=false) {
  stats();
  if ($('workspace').hidden) return;
  drawResults(late);
  drawCandidates();
}
async function syncSelection(late=false) {
  const table=$('tableDivWarp');
  if (state.scenario==='super') {
    const op = {syncing:true};
    inFlight=op;
    $('workspace').classList.add('syncing');
    table.setAttribute('aria-busy','true');
    await new Promise(resolve=>setTimeout(resolve,650+Math.random()*550));
    if (inFlight!==op || !checkSession()) return;
    inFlight=null;
    $('workspace').classList.remove('syncing');
    table.removeAttribute('aria-busy');
  }
  const started=performance.now();
  const {scrollLeft,scrollTop}=table;
  drawAll(late);
  table.scrollTo(scrollLeft,scrollTop);
  usage.timing('sync',started);
}
function resetQuery() {
  searchNumber++;
  const form = $('filters');
  form.reset();
  form.querySelector<HTMLInputElement>('[name=sfct]')!.checked = state.scenario !== 'conflict';
  finishSearch();
  query = tab===labels[3] ? null : readFilters();
  page=1;
  $('tableDivWarp').scrollTo(0,0);
  drawCandidates();
}
function setTab(name:string) {
  tab=name;
  for (const button of $('tabs').querySelectorAll('button')) {
    const active=button.textContent===name;
    button.setAttribute('aria-selected',String(active));
    button.tabIndex=active?0:-1;
    if (active) {
      const nav=$('tabs');
      const offset=button.getBoundingClientRect().left-nav.getBoundingClientRect().left;
      if (offset<0) nav.scrollLeft+=offset;
      else if (offset+button.offsetWidth>nav.clientWidth) nav.scrollLeft+=offset+button.offsetWidth-nav.clientWidth;
    }
  }
  $('gg-type').hidden = tab !== labels[2];
  resetQuery();
}

function pending() {
  if (!checkSession()) return true;
  if (inFlight?.syncing) { notify('正在刷新课表，请稍候。'); return true; }
  if (inFlight) { notify('正在处理选课申请。'); return true; }
  if (unconfirmed) { notify('上次提交尚未确认，请先刷新结果。','error'); return true; }
  return false;
}
function mode(name:string) {
  if (pending()) { stats(); return; }
  if (state.scenario!==name) state.remaining = {};
  if (!$('workspace').hidden && name==='super' && !owner) startSession();
  if (name!=='super') owner='';
  state.scenario=name;
  setupRounds(); save(); stats();
  if (!$('workspace').hidden) resetQuery();
}
function setLimit(input:HTMLInputElement) {
  const max = Number(input.value);
  if (!Number.isFinite(max) || max<6 || max>40) {
    input.value=String(state.maxCredits);
    notify('学分上限应在 6 到 40 之间。','error');
    return;
  }
  state.maxCredits=max; state.customLimit=true;
  save(); stats();
}
async function enroll(c:Course) {
  if (pending()) return;
  if ($('filters').querySelector<HTMLButtonElement>('[type=submit]')!.disabled) return;
  const mode=state.scenario;
  const fault = state.countdownEndsAt>Date.now() ? 'normal' : simulate(mode);
  const prefix = c.name+'（'+c.id+'）';
  if (fault==='silent') {
    usage.result(mode,'silent');
    record(prefix+' · 点击无响应，未发出请求');
    return;
  }
  const delay = {slow:1500,contested:1100,reject:2300,lost:3600,receipt:3600}[fault] || 0;
  if (delay) {
    const op = {id:c.id};
    inFlight = op;
    setQueued(c.id);
    await new Promise(resolve => setTimeout(resolve,delay));
    if (inFlight!==op || !checkSession()) return;
    inFlight=null;
    setQueued(null);
  }
  if (fault==='lost') {
    usage.result(mode,'lost');
    record(prefix+' · 请求丢失，未选入');
    unconfirmed=state;
    notify('请求超时，选课结果未知。请点击「刷新结果」。','error');
    return;
  }
  const decision=fault==='reject' ? {error:'系统繁忙，排队失败，请稍后重试。',counter:'rejected'} :
    decideSelection(c,state,state.enrolled.map(findCourse),mathRound(),remainOf(c),conflictName(c));
  if (fault==='contested' && !decision.error) {
    state.remaining[c.id]=0;
    usage.result(mode,'contested');
    record(prefix+' · 排队期间剩余名额被其他模拟学生选完');
    drawCandidates();
    notify('排队期间名额已被选完，本次未选入。可重新查询其他课堂。','error');
    return;
  }
  const before = fault==='receipt' ? JSON.parse(JSON.stringify(state)) : null;
  const {error,counter}=decision;
  usage.result(mode,counter,fault==='receipt');
  if (!error) {
    state.remaining[c.id] = remainOf(c)-1;
    state.enrolled.push(c.id);
  }
  record(prefix+' · '+(fault==='receipt'?'回执丢失，':'')+(error || '选课成功'));
  if (fault==='receipt') {
    unconfirmed=state;
    before.records=state.records;
    state=before;
    notify('请求超时，选课结果未知。请点击「刷新结果」。','error');
    return;
  }
  if (fault==='late-grid' && !error) {
    syncSelection(true);
    record(c.name+' · 已选列表先更新，课表延迟同步');
    notify('选课成功，正在更新课表。','success');
    return;
  }
  if (!error) syncSelection();
  else if (competitive()) drawCandidates();
  const note=error?'':componentNote(c,state.enrolled.map(findCourse));
  notify(error?'选课失败，'+error:['选课成功',note].filter(Boolean).join('，'),error?'error':'success');
}
function drop(c:Course) {
  if (mathRound() && !isMath(c)) { notify('本轮仅限高等数学改选。','error'); return; }
  if (state.countdownEndsAt>Date.now()) { notify('选课尚未开始，请等待倒计时结束。','error'); return; }
  if (pending() || $('filters').querySelector<HTMLButtonElement>('[type=submit]')!.disabled) return;
  confirmAction('退选确认','确认退选“'+c.name+'”吗？'+(competitive()?'退选释放的名额可能被其他模拟学生选走。':''),() => {
    state.enrolled=state.enrolled.filter(id=>id!==c.id);
    state.autoIds=state.autoIds?.filter(id=>id!==c.id);
    state.extras=state.extras.filter(item=>item.id!==c.id);
    if (Object.prototype.hasOwnProperty.call(state.remaining,c.id)) {
      state.remaining[c.id]++;
      if (competitive() && Math.random()<.5) {
        state.remaining[c.id]--;
        record(c.name+' · 退选释放的名额已被其他模拟学生选走');
      }
    }
    usage.count('drops');
    record(c.name+' · 退选成功');
    syncSelection(); notify('退课成功！','success');
  });
}
const classSearch=$('class-name'), classOptions=$('class-names');
let previewGroup='', classMatches:string[]=[];
let classAction='classCancel', classMiss=false;
$('classes').onclose=()=>{
  usage.metric(classAction);
  if (classMiss) usage.metric('classMiss');
};
function openClasses() {
  if (pending()) return;
  const started=performance.now();
  classAction='classCancel'; classMiss=false;
  usage.metric('classOpen');
  classSearch.value=state.group||'';
  $('forget-class').hidden=!state.group;
  filterClasses();
  $('classes').showModal();
  classSearch.focus();
  classSearch.select();
  usage.timing('open',started);
}
function appendClasses() {
  const start=classOptions.childElementCount;
  const batch=document.createDocumentFragment();
  for (const name of classMatches.slice(start,start+36)) {
    const button=element('button',name);
    button.tabIndex=(start===0 && !batch.firstChild)?0:-1;
    batch.append(button);
  }
  classOptions.append(batch);
}
classOptions.onscroll=()=>{
  if (classOptions.scrollHeight-classOptions.scrollTop-classOptions.clientHeight<160) appendClasses();
};
classOptions.onclick=e=>{
  if (!(e.target instanceof HTMLButtonElement)) return;
  classSearch.value=e.target.textContent!;
  filterClasses();
  $('class-apply').focus({preventScroll:true});
};
classOptions.onkeydown=e=>{
  const button=e.target as HTMLButtonElement;
  if (e.key==='ArrowDown' || e.key==='ArrowUp') {
    e.preventDefault();
    if (e.key==='ArrowUp') ((button.previousElementSibling as HTMLElement)||classSearch).focus();
    else (button.nextElementSibling as HTMLElement)?.focus();
  }
};
classSearch.onkeydown=e=>{
  if (e.isComposing) return;
  if (e.key==='Escape') {
    e.preventDefault();
    $('classes').close();
    return;
  }
  if (e.key==='Enter' && previewGroup) {
    e.preventDefault();
    $('class-apply').focus();
    return;
  }
  if (!classOptions.firstChild) return;
  if (e.key==='ArrowDown' || e.key==='Enter') {
    e.preventDefault();
    (classOptions.firstChild as HTMLElement).focus();
  }
};
function filterClasses() {
  lastSearch=classSearch.value;
  const key=classKey(classSearch.value);
  const prefix:string[]=[], rest:string[]=[];
  for (const [k,name] of classNames) {
    if (k.startsWith(key)) prefix.push(name);
    else if (k.includes(key)) rest.push(name);
  }
  classMatches=prefix.concat(rest);
  previewGroup=classNames.get(key)||(classMatches.length===1?classMatches[0]:'');
  classOptions.replaceChildren();
  classOptions.scrollTop=0;
  classOptions.hidden=!!previewGroup || !classMatches.length;
  if (!classOptions.hidden) appendClasses();
  $('class-note').hidden=!previewGroup;
  showClass();
}
function replacedPresets() {
  const group=previewGroup;
  if (!group || group===state.group) return [];
  return (state.autoIds||[]).filter(id=>!classCourses.get(group)!.has(findCourse(id)));
}
function showClass() {
  const name=previewGroup;
  const plan=planFor(name);
  const rows=[...(classCourses.get(name)||[])].filter(c=>courseTab(c,plan)===labels[0]);
  const list=$('class-list');
  list.replaceChildren();
  list.scrollTop=0;
  const removed=replacedPresets();
  const picked=state.enrolled.filter(id=>!removed.includes(id)).map(findCourse);
  const eligible=(c:Course)=>{
    if (!c.slots.length || c.noticeType==='体育课' || /英语|体育|心理健康/.test(c.name)) return false;
    const m=details(c);
    if (m.attribute && m.attribute!=='必修') return false;
    if (c.category==='专业选修') return m.verified && m.attribute==='必修';
    return ['专业基础','专业核心','学类核心','通识必修'].includes(c.category||'');
  };
  rows.sort((a,b)=>Number(eligible(b))-Number(eligible(a)));
  for (const c of rows) {
    const label=element('label'), box=element('input');
    box.type='checkbox'; box.value=c.id;
    box.disabled=state.enrolled.includes(c.id);
    box.checked=!!eligible(c) && !picked.some(x=>slotsOverlap(x.slots,c.slots) ||
      (x.code===c.code && x.noticeType===c.noticeType)) &&
      !rows.some(x=>x!==c && x.code===c.code && x.noticeType===c.noticeType);
    if (box.checked) picked.push(c);
    box.defaultChecked=box.checked;
    const info=element('span');
    const m=details(c);
    const kind=[component(c)||c.category,m.sport,m.attribute==='必修'&&c.category==='专业选修'?'表列必修':m.attribute].filter(Boolean).join(' · ');
    info.append(element('strong',c.name),' · '+c.credit+' 学分 · '+kind+(box.disabled?'（已选）':''));
    info.append(element('small',[c.teacher,fmtSksj(c.slots)||'时间待定',c.id].filter(Boolean).join(' · ')));
    label.append(box,info); list.append(label);
  }
  summarizeClass();
}
function classSelection() {
  return [...$('class-list').querySelectorAll<HTMLInputElement>('input:checked:enabled')].map(box=>byId.get(box.value)!);
}
function summarizeClass() {
  const removed=replacedPresets();
  const add=classSelection(), all=state.enrolled.filter(id=>!removed.includes(id)).map(findCourse);
  const warnings=[];
  for (const c of add) {
    const other=all.find(x=>slotsOverlap(x.slots,c.slots));
    if (other) warnings.push(c.name+'与'+other.name+'冲突');
    all.push(c);
  }
  const group=previewGroup;
  for (const c of add) {
    const note=componentNote(c,all);
    if (note && !warnings.includes(c.name+'：'+note)) warnings.push(c.name+'：'+note);
  }
  if (removed.length) warnings.unshift('换班将移除原班自动预置的 '+removed.length+' 个课堂，保留手动选课和导入记录');
  else if (state.group && state.group!==group && state.enrolled.length) warnings.unshift('已有课堂将保留，请留意分组');
  const total=creditTotal(all.map(c=>c.id));
  const limit=state.customLimit?state.maxCredits:defaultLimit(group);
  if (total>limit) warnings.push('超过学分上限');
  const summary=$('class-summary');
  summary.textContent=group ? group+' · 共 '+$('class-list').childElementCount+' 个课堂，新增 '+add.length+' 个，合计 '+total+' 学分' :
    classMatches.length?'共 '+classMatches.length+' 个班级':'没有匹配的班级，请换个关键词。';
  if (group && !$('class-list').childElementCount) warnings.push('没有可预置的主修课堂，可继续匹配班级和批次。');
  if (group && warnings.length) summary.append(element('small',warnings.join('；')));
  $('class-apply').disabled=!group;
  $('class-apply').textContent=removed.length?'确认换班':add.length?'合并已选':'使用此班级';
}
let lastSearch='';
function searchChanged() {
  if (classSearch.value===lastSearch) return;
  filterClasses();
  if (classSearch.value.trim() && !classMatches.length) classMiss=true;
}
classSearch.oninput=e=>{ if (!e.isComposing) searchChanged(); };
classSearch.addEventListener('compositionend',searchChanged);
$('class-list').onchange=summarizeClass;
$('class-apply').onclick=()=>{
  if (pending()) return;
  const add=classSelection();
  const name=previewGroup;
  if (!classCourses.has(name)) return;
  const removed=replacedPresets();
  state.enrolled=state.enrolled.filter(id=>!removed.includes(id));
  state.autoIds=(state.autoIds||[]).filter(id=>state.enrolled.includes(id));
  for (const box of $('class-list').querySelectorAll<HTMLInputElement>('input:enabled:checked')) {
    if (box.defaultChecked) state.autoIds.push(box.value);
  }
  state.enrolled.push(...add.map(c=>c.id));
  classAction='classApply';
  setGroup(name);
  if (add.length) usage.count('presets');
  record('按班级预置 '+add.length+' 个课堂'+(removed.length?'，移除原班 '+removed.length+' 个课堂':''));
  $('classes').close();
  for (const id of ['settings','import'] as const) if ($(id).open) $(id).close();
  notify(add.length?'已合并 '+add.length+' 个课堂':'已设置班级','success');
};
function setGroup(group:string) {
  const changed=state.group!==group;
  state.group=group;
  const grade=gradeOf(group);
  if (changed) state.round=spring && grade ? rounds.find(r=>r[3]?.includes(grade))?.[0] : 'free';
  if (!state.customLimit) state.maxCredits=defaultLimit(group);
  setupRounds(); stats();
  if (!$('workspace').hidden) {
    $('heading').textContent=$('batch-title').textContent;
    setTab(labels[0]);
    drawResults();
  }
}
$('forget-class').onclick=()=>{
  if (pending()) return;
  state.autoIds=[];
  classAction='classForget';
  setGroup('');
  $('classes').close();
  save(); notify('已解除班级，保留已选课程。');
};
function preset() {
  if (pending()) return;
  if (mathRound()) { notify('请切换轮次后再更换示例课表。','error'); return; }
  const apply = () => {
    const picked:Course[] = [];
    for (const c of coursesInTab(labels[0])) {
      if (!c.slots.length || c.credit<2 || c.credit>4) continue;
      if (picked.some(one=>one.code===c.code || slotsOverlap(one.slots,c.slots))) continue;
      picked.push(c);
      if (picked.length===5) break;
    }
    if (!picked.length) { notify('可用课程不足，未替换原课表。','error'); return; }
    state.autoIds=[]; state.enrolled=picked.map(c=>c.id); state.extras=[]; state.remaining={};
    record('预置 '+picked.length+' 门基础课');
    drawAll(); notify('已预置 '+picked.length+' 门课程','success');
  };
  if (state.enrolled.length) confirmAction('替换已选课程','示例会替换当前课表，是否继续？',apply);
  else apply();
}
function countdown() {
  usage.metric('countdown');
  state.countdownEndsAt=Date.now()+10000;
  save(); tick();
}
let countdownTimer:number|undefined;
function tick() {
  clearTimeout(countdownTimer);
  if (document.hidden || $('workspace').hidden) return;
  const left=state.countdownEndsAt-Date.now();
  if ($('timer-start').hidden!==(left>0)) $('timer-start').hidden=left>0;
  if (left>0) {
    $('countdown').hidden=false;
    $('countdown').textContent=(left/1000).toFixed(1)+'s';
    countdownTimer=setTimeout(tick,Math.min(left,100));
  } else if (!$('countdown').hidden) {
    $('countdown').hidden=true;
    notify('选课通道已开放！','success');
  }
}
function rushTick() {
  if (!checkSession() || !competitive() || state.countdownEndsAt>Date.now() || unconfirmed || $('workspace').hidden) return;
  for (let i=0;i<6;i++) {
    const c=courses[Math.floor(Math.random()*courses.length)];
    if (!c || c.id===inFlight?.id || state.enrolled.includes(c.id)) continue;
    const limit=capacity.reference[c.id];
    if (limit!=null && (limit===0 || limit<(c.enrolled??0))) continue;
    const n=remainOf(c);
    state.remaining[c.id] = n ? n-1 : Math.random()<.35 ? 1 : 0;
  }
  save();
}


function resolveImported(input:Omit<Partial<Course>,'credit'> & {credit?:number|string;time?:string}):Course {
  if (!input || [input.id,input.code,input.name].some(v=>v!=null && typeof v!=='string')) throw Error('课程标识或名称无效');
  if (input.slots!==undefined && !validSlots(input.slots)) throw Error('星期、节次或周次无效');
  const id=String(input.id||'').trim();
  if (id && byId.has(id)) return byId.get(id)!;
  if (id && state.enrolled.includes(id)) return findCourse(id);
  const code=String(input.code||'').trim();
  const name=String(input.name||'').trim();
  if (code && !id && !input.time && !input.slots) {
    const matches=courses.filter(c=>c.code===code && (!name || c.name===name));
    if (matches.length===1) return matches[0];
    if (matches.length>1) throw Error('同一课号有多个课堂，请补充通知单号或上课时间。');
  }
  if (!name || !code || (typeof input.credit!=='number' && !(typeof input.credit==='string' && input.credit.trim())) || !Number.isFinite(+input.credit) || +input.credit<0) {
    throw Error('未匹配到课堂，请提供有效通知单号或补全课程编码、课程名称和学分');
  }
  const slots=input.slots ?? parseTime(String(input.time||''));
  return {id:id || 'import-'+code+'-'+hash32(JSON.stringify(slots)),code,name,credit:+input.credit,slots,
    teacher:String(input.teacher||''),campus:String(input.campus||''),place:String(input.place||''),tab:'已导入'};
}

let plan:Course[]=[];
function invalidatePreview() {
  plan=[]; $('preview').textContent=''; $('preview').className=''; $('apply').disabled=true;
}
function inspectImport() {
  invalidatePreview();
  try {
    const rows=importRows($('import-text').value,term);
    if (!rows.length) throw Error('未发现课程记录。');
    const ids=new Set(state.enrolled);
    const combined=state.enrolled.map(findCourse);
    const notes=[];
    for (const [idx,row] of rows.entries()) {
      let c;
      try { c=resolveImported(row); }
      catch (e) { throw Error('第 '+(idx+1)+' 条：'+(e instanceof Error?e.message:String(e))); }
      if (ids.has(c.id)) continue;
      const other=combined.find(x=>slotsOverlap(x.slots,c.slots));
      const warning=other ? ' · 与“'+other.name+'”冲突' : c.slots.length?'':' · 时间待定';
      plan.push(c); combined.push(c); ids.add(c.id);
      notes.push(c.name+' · '+c.credit+' 学分'+warning);
    }
    const total=totalCredits(combined);
    const warning=total>state.maxCredits?'（超过上限）':'';
    $('preview').textContent='新增 '+plan.length+' 条，跳过重复 '+(rows.length-plan.length)+' 条，合计 '+total+' 学分'+warning+'\n'+notes.join('\n');
    $('apply').disabled=!plan.length;
  } catch(e) {
    plan=[]; $('preview').className='error'; $('preview').textContent=(e instanceof Error?e.message:String(e));
  }
}
$('import-text').oninput=()=>{ if ($('import-text').value.trim()) inspectImport(); else invalidatePreview(); };
$('fill-example').onclick=()=>{
  $('import-text').value='课程编码,课程名称,学分,上课时间\nMY101,已有课程,2,1-16周 星期一 1-2';
  inspectImport();
};
$('import-file').onchange=async e=>{
  const file=$('import-file').files?.[0];
  if (!file) return;
  invalidatePreview();
  try {
    const bytes=await file.arrayBuffer();
    let text=new TextDecoder().decode(bytes);
    if (text.includes('\uFFFD')) text=new TextDecoder('gb18030').decode(bytes);
    $('import-text').value=text;
    inspectImport();
  } catch { $('preview').textContent='读取失败，请复制表格内容后粘贴。'; }
};
$('apply').onclick=()=>{
  if (!plan.length || pending()) return;
  for (const c of plan) {
    if (!byId.has(c.id)) state.extras.push(c);
    state.enrolled.push(c.id);
  }
  usage.count('imports');
  record('已导入 '+plan.length+' 个课堂');
  $('import').close(); drawAll(); notify('已合并 '+plan.length+' 个课堂','success');
  invalidatePreview();
};
function exportSelected() {
  usage.count('exports');
  const blob=new Blob([JSON.stringify({term,enrolled:state.enrolled.map(findCourse)},null,2)],{type:'application/json'});
  const link=element('a');
  link.href=URL.createObjectURL(blob);
  link.download='hnu-已选课程-'+term+'.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}


function refresh() {
  if (inFlight?.syncing) return;
  if (inFlight) { notify('请求仍在排队，请稍后核对。'); return; }
  if (unconfirmed) state=unconfirmed;
  unconfirmed=null;
  usage.count('refreshes');
  drawAll(); record('刷新结果 · '+$('stats').textContent);
  notify('已刷新，'+$('stats').textContent,'success');
}
function showLog() {
  $('records').replaceChildren();
  for (const item of state.records) {
    const li=element('li');
    li.append(element('time',new Date(item.at).toLocaleTimeString('zh-CN',{hour12:false})),item.text);
    $('records').append(li);
  }
  if (!state.records.length) $('records').append(element('li','还没有操作记录。'));
  $('log').showModal();
}
function reset() {
  confirmAction('清空练习','清空已选课程、导入和演练记录，并结束倒计时？班级、批次和学分上限将保留。',()=>{
    inFlight=null; unconfirmed=null; searchNumber++;
    $('workspace').classList.remove('syncing');
    const {scenario,group,round,maxCredits,customLimit}=state;
    state={...defaults(),scenario,group,round,maxCredits,customLimit};
    setupRounds(); setTab(tab); $('heading').textContent=$('batch-title').textContent;
    $('lock-entry').checked=false;
    $('countdown').hidden=true;
    tick();
    $('import-text').value=''; $('import-file').value=''; invalidatePreview();
    save(); stats(); drawResults(); notify('已清空本轮练习');
  });
}
async function enter() {
  if (state.scenario==='super') {
    try {
      const latest=loadPractice(localStorage,storageKey,courses,byId).saved;
      if (latest?.scenario==='super') {
        state={...defaults(),...latest,seatVersion};
        if (latest.seatVersion!==seatVersion) state.remaining={};
        setupRounds();
      }
    } catch {}
    startSession();
    const button=$('enter');
    $('entry').inert=true;
    button.disabled=true;
    button.replaceChildren(element('i',null,'spin'),'排队中，请勿刷新…');
    await new Promise(r=>setTimeout(r,850+Math.floor(Math.random()*1100)));
    if (!checkSession()) return;
    $('entry').inert=false;
    button.textContent='进入选课';
    button.disabled=false;
  }
  const started=performance.now();
  usage.start(state.scenario);
  document.body.classList.add('practicing');
  $('entry').hidden=true; $('workspace').hidden=false;
  $('heading').textContent=$('batch-title').textContent;
  $('workspace').classList.remove('expanded'); $('expand').textContent='展开';
  if ($('lock-entry').checked) { countdown(); $('lock-entry').checked=false; }
  else tick();
  setTab(labels[0]); stats(); drawResults(); window.scrollTo(0,0);
  usage.timing('enter',started);
}
function back() {
  if (pending()) return;
  usage.end();
  searchNumber++;
  owner='';
  document.body.classList.remove('practicing');
  $('entry').hidden=false; $('workspace').hidden=true;
  clearTimeout(countdownTimer);
  $('countdown').hidden=true;
  $('heading').textContent='湖南大学模拟选课中心';
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  stats();
}
const more=$('more');
function closeMenu() { more.setAttribute('aria-expanded','false'); }
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && more.getAttribute('aria-expanded')==='true') { closeMenu(); more.focus(); }
});
document.addEventListener('click',event=>{
  if (event.target===more) {
    more.setAttribute('aria-expanded',String(more.getAttribute('aria-expanded')!=='true'));
    return;
  }
  closeMenu();
  const btn=(event.target as Element).closest('button');
  if (!btn) return;
  if (btn.dataset.mode) { mode(btn.dataset.mode); return; }
  switch (btn.dataset.action) {
    case 'close': btn.closest('dialog')!.close(); break;
    case 'settings': if (!pending()) $('settings').showModal(); break;
    case 'rules': $('rules').showModal(); break;
    case 'import': if (!pending()) { $('settings').close(); invalidatePreview(); $('import-file').value=''; $('import-text').value=''; $('import').showModal(); } break;
    case 'export': if (!pending()) exportSelected(); break;
    case 'log': showLog(); break;
    case 'class': openClasses(); break;
    case 'preset': $('settings').close(); preset(); break;
    case 'countdown': if (!pending()) countdown(); break;
    case 'refresh': refresh(); break;
    case 'reset': reset(); break;
    case 'back': back(); break;
  }
});
$('enter').onclick=enter;
$('full-screen').onclick=async()=>{
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { notify('请使用浏览器的全屏功能'); }
};
document.onfullscreenchange=()=>{ $('full-screen').textContent=document.fullscreenElement?'退出全屏':'全屏显示'; };
$('expand').onclick=()=>{ $('expand').textContent=$('workspace').classList.toggle('expanded')?'收起':'展开'; };
for (const name of labels) {
  const button=element('button',name);
  button.setAttribute('role','tab'); button.onclick=()=>setTab(name);
  $('tabs').append(button);
}
{
  const id='entry-mode';
  for (const [value,[name]] of Object.entries(modes)) $(id).add(new Option(name,value));
  $(id).onchange=()=>mode($(id).value);
}
$('entry-limit').onchange=()=>setLimit($('entry-limit'));
$('tabs').onkeydown=e=>{
  if (!(e.target instanceof HTMLButtonElement)) return;
  const enabled=[...$('tabs').querySelectorAll<HTMLButtonElement>('button:enabled')];
  const index=enabled.indexOf(e.target);
  const target=({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:enabled.length-1} as Record<string,number>)[e.key];
  if (target==null) return;
  e.preventDefault();
  const button=enabled[(target+enabled.length)%enabled.length];
  button.focus({preventScroll:true});
  if(button!==e.target) button.click();
};
const filters=$('filters');
const selectFilter=(name:string)=>filters.querySelector<HTMLSelectElement>('[name='+name+']')!;
function readFilters() {
  const q=new URLSearchParams();
  new FormData(filters).forEach((value,key)=>q.append(key,String(value)));
  return q;
}
const smallFilters=matchMedia('(max-width:560px)');
function labelPeriods() {
  for (const [key,label] of [['skjc','起节'],['endJc','止节']]) {
    selectFilter(key).options[0].text=smallFilters.matches?label:'请选择';
  }
}
labelPeriods();
smallFilters.addEventListener?.('change',labelPeriods);
DAY_CN.forEach((d,i)=>{ if (i) selectFilter('skxq').add(new Option(d,String(i))); });
for (let i=1;i<=12;i++) {
  for (const select of ['skjc','endJc']) selectFilter(select).add(new Option(String(i),String(i)));
}
let searchNumber=0;
function finishSearch() {
  const button=filters.querySelector<HTMLButtonElement>('[type=submit]')!;
  button.disabled=false;
  button.textContent='查询';
  if (!inFlight?.syncing) $('tableDivWarp').removeAttribute('aria-busy');
}
filters.onsubmit=e=>{ e.preventDefault(); searchCourses(false); };
filters.onchange=e=>{
  if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) || !e.target.matches('select,input[type=checkbox]')) return;
  if (pending()) {
    const field=e.target;
    if (field instanceof HTMLInputElement) field.checked=query?query.has(field.name):field.defaultChecked;
    else field.value=query?.get(field.name)||'';
    return;
  }
  searchCourses(true);
};
async function searchCourses(auto:boolean) {
  if (pending()) return;
  const ticket=++searchNumber;
  const q=readFilters();
  const start=q.get('skjc'), end=q.get('endJc');
  if ((start || end) && (!q.get('skxq') || !start || !end || +start>+end)) {
    finishSearch();
    if (!auto || (start && end && +start>+end)) notify('请选择星期及完整的起止节次。','error');
    return;
  }
  if (tab===labels[3] && !['kcxx','skls','skxq'].some(k=>q.get(k)?.trim())) {
    finishSearch();
    query=null; page=1;
    drawCandidates();
    if (!auto) filters.querySelector<HTMLInputElement>('[name=kcxx]')!.focus();
    return;
  }
  const peak=state.scenario==='super';
  if (peak) {
    const button=filters.querySelector<HTMLButtonElement>('[type=submit]')!;
    button.disabled=true;
    button.replaceChildren(element('i',null,'spin'),'查询中');
    $('tableDivWarp').setAttribute('aria-busy','true');
    await new Promise(r=>setTimeout(r,500+Math.floor(Math.random()*1400)));
    if (ticket!==searchNumber || !checkSession()) return;
    finishSearch();
    if (inFlight || unconfirmed) return;
  }
  usage.count('queries');
  usage.metric('queryTab_'+labels.indexOf(tab));
  if (tab===labels[3]) usage.count('outside');
  if (peak) {
    const failure=Math.random();
    if (failure<.18) usage.count('queryFailures');
    if (failure>=.12 && failure<.18) {
      record('服务器繁忙，查询未执行');
      notify('服务器繁忙，查询未执行，请稍后重试。','error');
      return;
    }
    if (failure<.12) {
      record('查询超时，未更新列表');
      notify(query===null?'查询超时，请重试。':'查询超时，仍显示上次结果，请重试。','error');
      return;
    }
  }
  $('tableDivWarp').scrollTo(0,0);
  if (state.scenario==='normal' && page===1 && query?.toString()===q.toString()) return;
  const started=performance.now();
  query=q; page=1; drawCandidates();
  usage.timing('query',started);
}
filters.querySelector<HTMLButtonElement>('[type=reset]')!.onclick=e=>{ e.preventDefault(); resetQuery(); };
function goToPage(number:number) {
  const started=performance.now();
  page=number;
  $('tableDivWarp').scrollTop=0;
  drawCandidates();
  usage.timing('page',started);
}
$('prev').onclick=()=>goToPage(page-1);
$('next').onclick=()=>goToPage(page+1);
$('size').onchange=()=>goToPage(1);
$('pageNumber').onchange=e=>goToPage(Math.trunc(+$('pageNumber').value)||1);
const {renderModes,renderRows,renderSelected,drawSchedule,setQueued}=createViews({
  onDetail:()=>usage.metric('courseDetail'),onError:usage.react,details,component,componentNote,seatInfo,courseInfo,remainOf,conflictName,drop,enroll,
  extra:c=>!!currentPlan && tab===labels[0] && c.category==='专业选修' && !currentPlan.audience.has(c),
  color:c=>special[c.code]==='ideology'?'optional':courseTab(c)===labels[0]?'':'alt',
  canDrop:c=>!mathRound()||isMath(c),
  selected:id=>state.enrolled.includes(id),
  empty:()=>tab===labels[5]?'暂无个人辅修方案。':'没有符合条件的课程，请调整筛选条件。'
});
$('term').textContent=term;
if (state.group && !classCourses.has(state.group)) state.group='';
setupRounds();
$('meta-info').textContent=(embedded?'本学期':'示例课程')+' · '+courses.length+' 条';
$('source-note').textContent=migrationNote || (embedded?'练习结果保存在当前浏览器。':'当前使用虚构的示例课程。');
$('download').hidden=location.protocol==='file:' || !$('catalog').dataset.download;
$('download').href=$('catalog').dataset.download||'';
$('download').download='hnu-选课模拟器-'+term+'.html';
stats();
if(migrating) usage.metric(save()?'migrated':'migrationFailed');
document.addEventListener('visibilitychange',tick);
setInterval(rushTick,2200);
setInterval(()=>{ if (owner && !expired) checkSession(); },1000);

}
