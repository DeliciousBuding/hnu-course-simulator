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

function valid(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) return false;
  const keys=Object.keys(data);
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
        await env.DB.prepare(insert).bind(day,...fields.map(k=>data[k]||0)).run();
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
