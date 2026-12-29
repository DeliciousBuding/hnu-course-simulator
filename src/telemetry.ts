import { $ } from './dom'
// Only the published online copy participates. No identifiers or free text.
export function initUsage(){
  const noop=()=>{};
  if (location.origin!=='https://deliciousbuding.github.io' || !['/hnu-course-simulator/','/hnu-course-simulator/index.html'].includes(location.pathname))
    return {count:noop,result:noop,start:noop,end:noop,metric:noop,catalog:noop,timing:noop,react:noop,flush:noop};
  const endpoint='https://hnu-stats.delicious233.com/stats';
  const pref='hnu-simulator:usage';
  const opt=$('usage-opt');
  const options:RequestInit={credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'};
  let batch:Record<string,number|Record<string,number>>={},timer:number|undefined,active=false,since=0,viewed=false;
  $('usage-pref').hidden=false;
  opt.value='off';
  try {
    const saved=localStorage.getItem(pref);
    if (saved==='on' || (saved!=='off' && !(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl && navigator.doNotTrack!=='1')) opt.value='on';
  } catch {}
  function enabled() { return opt.value==='on'; }
  let attempts=0;
  function count(key:string,n=1) {
    if (!enabled() || !n) return;
    batch[key]=Math.min((Number(batch[key])||0)+n,key==='seconds'?86400:key==='views'?1:100);
    if (!timer) timer=setTimeout(flush,20000);
  }
  function metric(key:string) {
    if (!enabled()) return;
    const existing=batch.metrics as Record<string,number>|undefined;
    if (existing && !existing[key] && Object.keys(existing).length>=24) {
      send(JSON.stringify({build,metrics:existing}));
      delete batch.metrics;
      attempts=0;
    }
    const metrics=(batch.metrics??={}) as Record<string,number>;
    metrics[key]=Math.min(100,(metrics[key]||0)+1);
    if (!timer) timer=setTimeout(flush,20000);
  }
  const modeKey=(mode:string)=>['normal','rush','super'].includes(mode)?mode:'drills';
  function result(mode:string,outcome:string,receipt=false) {
    if (!enabled()) return;
    metric('result_'+modeKey(mode)+'_'+outcome+(receipt?'_receipt':''));
    if (++attempts===100) flush();
  }
  const screen=()=>innerWidth<=600?'s':innerWidth<=1024?'m':'l';
  function catalog(url:string,since:number,retry:boolean) {
    if (!enabled()) return;
    // A preload and the fetch can share one transfer. Do not infer cache hits from duration.
    let entries:PerformanceResourceTiming[]=[];
    try { entries=performance.getEntriesByName(url,'resource') as PerformanceResourceTiming[]; } catch {}
    const source=retry?'retry':entries.some(e=>e.transferSize>0)?'network':
      entries.some(e=>e.transferSize===0 && e.decodedBodySize>0)?'cache':'unknown';
    const ms=performance.now()-(retry?since:entries[0]?.startTime??since);
    metric('catalog_'+source+'_'+(ms<200?'fast':ms<500?'medium':ms<1500?'slow':'long')+'_'+screen());
  }
  function timing(action:'ready'|'open'|'enter'|'query'|'page'|'sync',since:number) {
    if (!enabled() || document.hidden) return;
    const size=screen();
    requestAnimationFrame(()=>{
      if (document.hidden) return;
      const ms=performance.now()-since;
      if (action==='ready') {
        metric('ready_'+(ms<500?'fast':ms<1000?'medium':ms<2500?'slow':'long')+'_'+size);
        return;
      }
      metric(action+'_'+(ms<50?'fast':ms<100?'medium':ms<200?'slow':'long')+'_'+size);
    });
  }
  function send(body:string) {
    try { fetch(endpoint,{...options,method:'POST',body,keepalive:true}).catch(noop); } catch {}
  }
  function flush() {
    clearTimeout(timer);timer=0;
    if (!enabled() || !Object.keys(batch).length) return;
    // Fixed ASCII fields only. Keep attempt/outcome and error/detail pairs together.
    const body=JSON.stringify({build,...batch});
    const {metrics,...counts}=batch;
    batch={};attempts=0;
    if (body.length<=1024) send(body);
    else {
      send(JSON.stringify({build,...counts}));
      if (metrics) send(JSON.stringify({build,metrics}));
    }
  }
  function pause() {
    if (since) count('seconds',Math.max(0,Math.round((performance.now()-since)/1000)));
    since=0;
  }
  function resume() {
    if (active && enabled() && !document.hidden && !since) since=performance.now();
  }
  function start(mode:string) {
    active=true;resume();
    count(modeKey(mode));
  }
  function end() { pause();active=false;flush(); }
  async function visit(countBrowser=true) {
    if (!enabled()) return;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
      const last=localStorage.getItem(pref+':day');
      const data={build,views:1,[innerWidth<=600?'smallScreen':innerWidth<=1024?'mediumScreen':'largeScreen']:1};
      if (countBrowser && last!==day) data.browserDays=1;
      if (countBrowser && !last) data.firstVisits=1;
      const res=await fetch(endpoint,{...options,method:'POST',body:JSON.stringify(data),
        keepalive:true,signal:controller.signal});
      if (!res.ok) return;
      const {today,total}=await res.json();
      if (!Number.isSafeInteger(today) || !Number.isSafeInteger(total)) return;
      if (countBrowser && last!==day) localStorage.setItem(pref+':day',day);
      if (!enabled()) return;
      $('usage-line').textContent='今日访问约 '+today.toLocaleString('zh-CN')+' 人 · 累计访问约 '+total.toLocaleString('zh-CN')+' 人';
      $('usage-line').hidden=false;
    } catch {} finally { clearTimeout(timeout); }
  }
  function apply() {
    if (enabled()) {
      if (viewed && $('usage-line').textContent) $('usage-line').hidden=false;
      if (!viewed) {
        viewed=true;
        // A concurrent tab records a view only, even before the owner's storage write reaches it.
        if (navigator.locks) navigator.locks.request(pref,{ifAvailable:true},lock=>visit(!!lock)).catch(noop);
        else visit();
      }
      resume();
    } else {
      batch={};attempts=0;since=0;clearTimeout(timer);timer=0;
      $('usage-line').hidden=true;
    }
  }
  opt.onchange=()=>{
    try { localStorage.setItem(pref,opt.value); } catch {}
    apply();
  };
  window.addEventListener('storage',e=>{
    if (e.key===pref && e.newValue==='off') {opt.value='off';apply();}
  });
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {pause();flush();} else resume();
  });
  window.addEventListener('pagehide',()=>{pause();flush();});
  window.addEventListener('pageshow',resume);
  // Only fixed labels and the line of our own app script leave the browser.
  const build=document.getElementById('catalog')!.dataset.build||'00000000';
  function diagnose(event:ErrorEvent|PromiseRejectionEvent|{react:unknown}) {
    if (!enabled() || Number(batch.errors)>=100) return;
    count('errors');
    try {
      const promise='reason' in event;
      const react='react' in event;
      const err=react?event.react:promise?event.reason:event.error;
      const type=['TypeError','ReferenceError','RangeError','SyntaxError','SecurityError','InvalidStateError','NotSupportedError','AbortError'].includes(err?.name)?err.name:'Other';
      const file=document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src || location.href.split('#')[0];
      const own=!react && !promise && event.filename===file;
      let line=own?event.lineno:0, col=own?event.colno:0;
      if ((!line||!col) && typeof err?.stack==='string') {
        for(const frame of err.stack.split('\n',12)) {
          const pos=frame.indexOf(file+':');
          if(pos<0 || (pos && !/[\s(@]/.test(frame[pos-1]))) continue;
          const site=frame.slice(pos+file.length+1).match(/^(\d+):(\d+)\)?\s*$/);
          if(site && (!line||line===Number(site[1]))) {
            line=Number(site[1]); col=Number(site[2]); break;
          }
        }
      }
      if (!Number.isInteger(line) || line<1 || line>9999) line=0;
      if (!line || !Number.isInteger(col) || col<1 || col>9999999) col=0;
      const dialog=document.querySelector('dialog[open]')?.id||'';
      const phase=['classes','import','settings','seats','confirm'].includes(dialog)?dialog:
        document.body.hasAttribute('data-loading')?'init':!$('entry').hidden?'entry':
        $('tableDivWarp').getAttribute('aria-busy')==='true'?'loading':'courses';
      const size=screen();
      const key=[build,react?'react':promise?'promise':'js',type,phase,size,line,col].join('/');
      const issues=(batch.issues??={}) as Record<string,number>;
      if (issues[key] || Object.keys(issues).length<4) issues[key]=Math.min(100,(issues[key]||0)+1);
    } catch {} // A broken error object must not break the page.
  }
  window.addEventListener('error',diagnose);
  window.addEventListener('unhandledrejection',diagnose);
  $('download').addEventListener('click',()=>{count('downloads');flush();});
  apply();
  return {count,result,start,end,metric,catalog,timing,flush,react:(error:unknown)=>diagnose({react:error})};
}
