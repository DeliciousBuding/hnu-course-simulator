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

const issuePattern=/^[a-f0-9]{8}\/(js|promise|react)\/(TypeError|ReferenceError|RangeError|SyntaxError|SecurityError|InvalidStateError|NotSupportedError|AbortError|Other)\/(init|entry|courses|loading|classes|import|settings|seats|confirm)\/[sml]\/(0|[1-9]\d{0,3})(?:\/(0|[1-9]\d{0,6}))?$/;
const reportIssue=`INSERT INTO client_errors(day,build,kind,error_type,phase,screen,line,hits)
  VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET hits=hits+excluded.hits`;

const reportSite=`INSERT INTO error_sites(day,build,kind,error_type,phase,screen,line,col,hits)
  VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET hits=hits+excluded.hits`;
const reportMetric=`INSERT INTO build_metrics(day,build,metric,hits) VALUES (?,?,?,?)
  ON CONFLICT DO UPDATE SET hits=hits+excluded.hits`;
const metricPattern=/^(loadScript|loadStyle|loadCatalog|bootFailed|migrated|migrationFailed|reviewNeeded|storageFailed|(open|enter|query|page|sync)_(fast|medium|slow|long)(_[sml])?|catalog_(cache|network|unknown|retry)_(fast|medium|slow|long)_[sml]|(first|retry)_(network|timeout|parse|invalid|http[45]\d\d))$/;

function valid(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) return false;
  if ('build' in data && (typeof data.build!=='string'||!/^[a-f0-9]{8}$/.test(data.build))) return false;
  if ('metrics' in data) {
    if (!data.build||!data.metrics||typeof data.metrics!=='object'||Array.isArray(data.metrics)) return false;
    const metrics=Object.entries(data.metrics);
    if (!metrics.length||metrics.length>28||metrics.some(([key,n])=>
      !metricPattern.test(key)||!Number.isSafeInteger(n)||n<1||n>100)) return false;
  }
  if ('issues' in data) {
    if (!data.errors || !data.issues || typeof data.issues!=='object' || Array.isArray(data.issues)) return false;
    const entries=Object.entries(data.issues);
    if (!entries.length || entries.length>4 ||
        entries.some(([key,n])=>!issuePattern.test(key) || (data.build && !key.startsWith(data.build+'/')) || !Number.isSafeInteger(n) || n<1) ||
        entries.reduce((sum,[,n])=>sum+n,0)>data.errors) return false;
  }
  const keys=Object.keys(data).filter(key=>!['issues','build','metrics'].includes(key));
  if ((!keys.length && !data.metrics) || keys.some(k=>!fields.includes(k) || !Number.isSafeInteger(data[k]) ||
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
        const writes=[];
        if (fields.some(k=>data[k])) writes.push(env.DB.prepare(insert).bind(day,...fields.map(k=>data[k]||0)));
        for (const [key,n] of Object.entries(data.issues||{})) {
          const parts=key.split('/');
          writes.push(env.DB.prepare(parts.length===7?reportSite:reportIssue).bind(day,...parts,n));
        }
        if (data.build) {
          const metrics={...data.metrics};
          if (data.views) metrics.views=data.views;
          if (data.errors) metrics.errors=data.errors;
          for (const [name,n] of Object.entries(metrics))
            writes.push(env.DB.prepare(reportMetric).bind(day,data.build,name,n));
        }
        if (writes.length===1) await writes[0].run();
        else await env.DB.batch(writes);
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
