const origin = 'https://deliciousbuding.github.io';
const fields = ['views','normal','rush','super','drills','presets','imports','downloads',
  'attempts','successes','conflicts','timeouts','seconds','errors',
  'firstVisits','browserDays','smallScreen','mediumScreen','largeScreen','drops','full','creditCap','contested',
  'rejected','silent','queries','outside','queryFailures','refreshes','exports','expired'];
const insert = `INSERT INTO daily(day,${fields}) VALUES (?,${fields.map(()=>'?')})
  ON CONFLICT(day) DO UPDATE SET ${fields.map(k=>k+'='+k+'+excluded.'+k)}`;
const headers = {
  'Access-Control-Allow-Origin':origin, 'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'
};

const issuePattern=/^[a-f0-9]{8}\/(js|promise)\/(TypeError|ReferenceError|RangeError|SyntaxError|SecurityError|InvalidStateError|NotSupportedError|AbortError|Other)\/(init|entry|courses|loading|classes|import|settings|seats|confirm)\/[sml]\/(0|[1-9]\d{0,3})$/;
const reportIssue=`INSERT INTO client_errors(day,build,kind,error_type,phase,screen,line,hits)
  VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET hits=hits+excluded.hits`;

function valid(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) return false;
  if ('issues' in data) {
    if (!data.errors || !data.issues || typeof data.issues!=='object' || Array.isArray(data.issues)) return false;
    const entries=Object.entries(data.issues);
    if (!entries.length || entries.length>4 ||
        entries.some(([key,n])=>!issuePattern.test(key) || !Number.isSafeInteger(n) || n<1) ||
        entries.reduce((sum,[,n])=>sum+n,0)>data.errors) return false;
  }
  const keys=Object.keys(data).filter(key=>key!=='issues');
  if (!keys.length || keys.some(k=>!fields.includes(k) || !Number.isSafeInteger(data[k]) ||
      data[k]<1 || data[k]>(k==='seconds'?86400:k==='views'?1:100))) return false;
  const outcomes=['successes','conflicts','full','creditCap','contested','rejected','silent'];
  return outcomes.reduce((sum,k)=>sum+(data[k]||0),0)<=(data.attempts||0) &&
    (data.firstVisits||0)<=(data.browserDays||0) &&
    (data.browserDays||0)<=(data.views||0) &&
    (data.smallScreen||0)+(data.mediumScreen||0)+(data.largeScreen||0)<=(data.views||0) &&
    (data.timeouts||0)<=(data.attempts||0);
}

export default {
  async fetch(request,env) {
    const reply=status=>new Response(null,{status,headers});
    const url=new URL(request.url);
    if (url.pathname!=='/stats' || url.search) return reply(404);
    if (!['GET','POST'].includes(request.method)) return reply(405);
    const write=request.method==='POST';
    if (write && request.headers.get('Origin')!==origin) return reply(403);
    try {
      const key=(write?'write:':'read:')+(request.headers.get('CF-Connecting-IP')||'local');
      if (!(await env.LIMIT.limit({key})).success) return reply(429);
      const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
      if (write) {
        if (!/^text\/plain(;|$)/i.test(request.headers.get('Content-Type')||'')) return reply(415);
        const length=Number(request.headers.get('Content-Length'));
        if (!length || length>1024) return reply(413);
        const data=await request.json().catch(()=>null);
        if (!valid(data)) return reply(400);
        const daily=env.DB.prepare(insert).bind(day,...fields.map(k=>data[k]||0));
        if (data.issues) {
          const details=Object.entries(data.issues).map(([key,n])=>
            env.DB.prepare(reportIssue).bind(day,...key.split('/'),n));
          await env.DB.batch([daily,...details]);
        } else await daily.run();
        if (!data.views) return reply(204);
      }
      const result=await env.DB.prepare(`SELECT
        COALESCE(SUM(CASE WHEN day=? THEN browserDays ELSE 0 END),0) AS today,
        COALESCE(SUM(firstVisits),0) AS total FROM daily`).bind(day).all();
      const {today,total}=result.results[0];
      return Response.json({today,total},{headers});
    } catch { return reply(503); }
  }
};
