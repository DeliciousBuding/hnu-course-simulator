import type { Slot } from './model'
export const DAY_CN = ['','星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
export function slotsOverlap(a:Slot[], b:Slot[]) {
  if (!a || !b || !a.length || !b.length) return false;
  for (const sa of a) {
    for (const sb of b) {
      if (sa.day !== sb.day || sa.period !== sb.period) continue;
      if (sa.weeks.some((w) => sb.weeks.includes(w))) return true;
    }
  }
  return false;
}

function fmtRuns(nums:number[]) {
  const arr = [...new Set(nums)].sort((a, b) => a - b);
  const out = [];
  let i = 0;
  while (i < arr.length) {
    let j = i;
    while (j + 1 < arr.length && arr[j + 1] === arr[j] + 1) j += 1;
    out.push(arr[i] === arr[j] ? `${arr[i]}` : `${arr[i]}-${arr[j]}`);
    i = j + 1;
  }
  return out.join(',');
}

const slotText=new WeakMap<Slot[],string>();
export function fmtSksj(slots:Slot[]) {
  if (!slots?.length) return '';
  if (slotText.has(slots)) return slotText.get(slots)!;
  const byDay = new Map<number,Slot[]>();
  for (const s of slots) {
    if (!byDay.has(s.day)) byDay.set(s.day, []);
    byDay.get(s.day)!.push(s);
  }
  const segs = [];
  for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
    const byWk = new Map<string,number[]>();
    for (const s of byDay.get(day)!) {
      const wk = fmtRuns(s.weeks);
      if (!byWk.has(wk)) byWk.set(wk, []);
      byWk.get(wk)!.push(s.period);
    }
    for (const [wk, periods] of byWk) {
      segs.push(`${wk}周 ${DAY_CN[day] || ''} ${fmtRuns(periods)}`);
    }
  }
  const text=segs.join('\n');
  slotText.set(slots,text);
  return text;
}
