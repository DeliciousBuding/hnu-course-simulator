function parseTable(text:string) {
  const separator = text.split('\n')[0].includes('\t') ? '\t' : ',';
  const rows = [];
  let row:string[]=[], field='', quoted=false;
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (ch==='"') {
      if (quoted && text[i+1]==='"') { field+='"'; i++; }
      else quoted=!quoted;
    } else if (!quoted && (ch===separator || ch==='\n')) {
      row.push(field.trim()); field='';
      if (ch==='\n') { if (row.some(Boolean)) rows.push(row); row=[]; }
    } else field+=ch;
  }
  if (quoted) throw Error('引号不匹配，请检查文件格式。');
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function weeksOf(text:string) {
  const values=new Set<number>();
  for (const piece of text.split(/[,，、]/)) {
    const m=piece.trim().match(/^(\d+)(?:[-~至](\d+))?([单双])?$/);
    if (!m || +m[1]<1 || +m[1] > +(m[2] || m[1]) || +(m[2] || m[1])>53) throw Error('教学周格式不正确');
    for (let n=+m[1]; n<=+(m[2]||m[1]); n++) {
      if (!m[3] || (n%2===1)===(m[3]==='单')) values.add(n);
    }
  }
  if (!values.size) throw Error('没有有效教学周');
  return [...values];
}

export function parseTime(text:string) {
  if (!text || /^(待定|未安排|无)$/.test(text)) return [];
  const slots=[];
  for (let line of text.split(/[\n;；]+/)) {
    line=line.replace(/\s/g,'');
    if (!line) continue;
    const standard=line.match(/^(.+?)周(?:星期|周)([一二三四五六日天])第?([\d,，、~至-]+)节?$/);
    const school=line.match(/^(?:.*?)(?:周|星期)([一二三四五六日天])第(\d+)节第[（(](.+?)[）)]周.*$/);
    if (!standard && !school) throw Error('无法识别上课时间，请按“1-16周 星期二 3-4”填写');
    const day=' 一二三四五六日'.indexOf((standard?standard[2]:school![1]).replace('天','日'));
    const weeks=weeksOf(standard?standard[1]:school![3]);
    if (school && school[2].length>1 && school[2].length%2) throw Error('节次格式不正确');
    const periods=standard ? weeksOf(standard[3]) : school![2].match(/.{1,2}/g)!.map(Number);
    if (periods.some(p=>p<1 || p>12)) throw Error('节次应为 1 至 12');
    for (const period of periods) slots.push({day,period,weeks});
  }
  return slots;
}

export function importRows(raw:string,term:string) {
  const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/^\n+|\n+$/g,'');
  if (!text) throw Error('请粘贴已有课程或选择文件。');
  if (/^\s*[\[{]/.test(text)) {
    const data=JSON.parse(text);
    const rows=Array.isArray(data) ? data : data.enrolled;
    if (!Array.isArray(rows)) throw Error('请选择已选课程 JSON，不能把整份课程清单作为已选。');
    if (data.term && data.term!==term) throw Error('所选文件属于其他学期。');
    return rows.map(row=>typeof row==='string'?{id:row}:row);
  }
  const table=parseTable(text);
  const keys:Record<string,string>={ '通知单号':'id','通知单编号':'id','课程编号':'code','课程编码':'code','课程名称':'name','课程名':'name',
    '学分':'credit','开课时间地点':'time','上课时间':'time','上课教师':'teacher','授课教师':'teacher',
    '上课校区':'campus','校区':'campus','上课地点':'place','教室':'place' };
  if (!table.length) throw Error('未发现课程记录。');
  const header=table[0].map(s=>keys[s] || s);
  if (!header.some(key=>['id','name','code'].includes(key))) {
    if (table.some(row=>row.length!==1)) throw Error('多列数据请带上课程名称、学分等表头。');
    return table.map(row=>({id:row[0]}));
  }
  return table.slice(1).map((row,index)=>{
    if (row.length>header.length) throw Error('第 '+(index+1)+' 条列数超出表头，请用双引号包住含逗号的内容。');
    return Object.fromEntries(header.map((key,i)=>[key,row[i]||'']));
  });
}
