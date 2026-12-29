import { labels,type Catalog,type Course,type Review } from './model'
export interface Plan {
  grade:number; audience:Set<Course>; scheduled:Set<string>; majorCodes:Set<string>
  official:Set<string>; reviewed?:Review
}

export function gradeOf(name?:string) { return Number(name?.match(/(\d\d)\d\d班$/)?.[1]); }
export function isMath(c:Course) { return /^高等数学(?:[ABC]Ⅱ|D)$/.test(c.name); }

export function createCatalog(courses:Course[],embedded:Catalog|null) {
const classCourses=new Map<string,Set<Course>>();
const classNames=new Map<string,string>();
function classKey(value:string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s/g,'').replace(/班$/,'');
}
const curriculum=embedded?.curriculum||{};
const teaching=embedded?.teaching||{};
function details(c:Course) { return teaching[c.id]||{}; }
const special=curriculum.special||{};
const groupKey=(name:string)=>name.replace(/\d{2}班$/,'');
const taught=new Map<Course,Set<string>>();
const splitCodes=new Set(courses.filter(c=>c.noticeType==='指导').map(c=>c.code));
const programs=new Map<string,Plan>();


function planFor(name?:string):Plan|null {
  if (!name) return null;
  const key=groupKey(name);
  if (programs.has(key)) return programs.get(key)!;
  const listed=curriculum.plans?.[key];
  const audience=new Set<Course>(),scheduled=new Set<string>(),majorCodes=new Set<string>();
  const major=key.slice(0,-2);
  for (const [group,rows] of classCourses) {
    const cohort=groupKey(group);
    if (cohort.slice(0,-2)!==major) continue;
    for (const c of rows) {
      majorCodes.add(c.code);
      if (cohort===key) { audience.add(c); scheduled.add(c.code); }
    }
  }
  const plan={grade:gradeOf(name),audience,scheduled,majorCodes,official:new Set(listed),
    reviewed:curriculum.reviewed?.[key]};
  programs.set(key,plan);
  return plan;
}
function courseTab(c:Course,plan:Plan|null) {
  if (/重修/.test(c.openClass||'')) return labels[4];
  if (c.tab===labels[2] || c.noticeType==='通选') return labels[2];
  const kind=special[c.code];
  if (kind) {
    if (plan) {
      if (kind==='history' && plan.grade===26) return null;
      if (kind==='ideology' && plan.grade!==26) return null;
      if (kind==='foreign' && ![25,26].includes(plan.grade)) return null;
      if (kind==='language' && plan.grade!==26) return null;
      if (kind==='second' && !plan.scheduled.has(c.code)) return null;
    }
    return labels[1];
  }
  if (c.tab===labels[1] || c.category==='创新创业') return labels[1];
  if (!plan) return c.tab;
  if (plan.audience.has(c)) return labels[0];
  if (c.noticeType==='体育课') {
    if (c.openClass==='教学班' && ((plan.grade===26 && c.name==='体育理论Ⅱ') ||
        (plan.grade===25 && c.name==='体育理论Ⅳ'))) return labels[0];
    return null;
  }
  // 同号的非目标课堂不会因课程编码相同而自动进入主修或方案外。
  if (plan.scheduled.has(c.code)) return null;
  if (plan.official.has(c.code)) return c.category==='专业选修'?labels[0]:null;
  if (plan.majorCodes.has(c.code)) return null;
  if (c.category==='专业核心'||c.category==='专业选修') return labels[3];
  return null;
}
function component(c:Course) {
  if (!splitCodes.has(c.code)) return '';
  return c.noticeType==='指导'?'指导':c.noticeType==='正常'?'讲授':'';
}
function componentNote(c:Course,selected:Course[]) {
  const type=component(c);
  if (!type) return '';
  const other=type==='讲授'?'指导':'讲授';
  if (selected.some(x=>x.id!==c.id && x.code===c.code && component(x)===type)) return '重复'+type+'课堂';
  const matches=selected.filter(x=>x.code===c.code && component(x)===other);
  if (!matches.length) return '待核对'+other+'课';
  const groups=taught.get(c);
  if (groups && matches.every(x=>taught.has(x) && ![...groups].some(g=>taught.get(x)!.has(g)))) return '讲授与指导分组不符';
  return '';
}

function indexClasses() {
  for (const c of courses) {
    for (const part of (c.openClass||'').split(/[,，、;；]/)) {
      const m=part.trim().match(/^(.+?)(\d{4})(?:[-~至—](\d{4}))?班?$/);
      if (!m || /重修/.test(m[1])) continue;
      const end=m[3]||m[2];
      if (m[2].slice(0,2)!==end.slice(0,2)) continue;
      for (let n=+m[2];n<=+end;n++) {
        const name=m[1]+n+'班';
        if (!classCourses.has(name)) classCourses.set(name,new Set());
        classCourses.get(name)!.add(c);
        if (splitCodes.has(c.code)) {
          if (!taught.has(c)) taught.set(c,new Set());
          taught.get(c)!.add(name);
        }
      }
    }
  }
  for (const name of [...classCourses.keys()].sort(new Intl.Collator('zh-CN').compare)) {
    classNames.set(classKey(name),name);
  }
}

indexClasses()
return {classCourses,classNames,classKey,details,planFor,classify:courseTab,component,componentNote,special}
}
