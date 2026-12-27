const origin = 'https://deliciousbuding.github.io';
const fields = ['views','normal','rush','super','drills','presets','imports','downloads',
  'attempts','successes','conflicts','timeouts','seconds','errors'];
const insert = `INSERT INTO daily(day,${fields}) VALUES (?,${fields.map(()=>'?')})
  ON CONFLICT(day) DO UPDATE SET ${fields.map(k=>k+'='+k+'+excluded.'+k)}`;
const sums = fields.map(k=>'COALESCE(SUM('+k+'),0) AS '+k).join(',');
const headers = {
  'Access-Control-Allow-Origin':origin, 'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'
};

function valid(data) {
  if (!data || typeof data!=='object' || Array.isArray(data)) return false;
  const keys=Object.keys(data);
  if (!keys.length || keys.some(k=>!fields.includes(k) || !Number.isSafeInteger(data[k]) ||
      data[k]<1 || data[k]>(k==='seconds'?86400:k==='views'?1:100))) return false;
  return (data.successes||0)+(data.conflicts||0)<=(data.attempts||0) &&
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
        if (!length || length>512) return reply(413);
        const data=await request.json().catch(()=>null);
        if (!valid(data)) return reply(400);
        await env.DB.prepare(insert).bind(day,...fields.map(k=>data[k]||0)).run();
        return reply(204);
      }
      const rows=await env.DB.prepare(`SELECT ${sums} FROM daily WHERE day=?
        UNION ALL SELECT ${sums} FROM daily`).bind(day).all();
      const [today,total]=rows.results;
      for (const row of [today,total]) row.practices=row.normal+row.rush+row.super+row.drills;
      return Response.json({day,today,total},{headers});
    } catch { return reply(503); }
  }
};
