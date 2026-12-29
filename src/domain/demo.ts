import { labels, type Course } from './model'
export function demoCatalog():Course[] {
  const names = ['城市设计','高等数学','C++程序设计语言','大学物理','机器学习','离散数学','概率论','基础写作','材料力学','数字逻辑','生物学导论','经济学原理','数据结构','数值分析','大学英语','羽毛球','环境保护概论','音乐鉴赏','科技史','人工智能导论','工程制图','设计基础','创业实践','社会调查'];
  const rows = [];
  for (let n = 0; n < 192; n++) {
    const group = n < 120 ? 0 : n < 136 ? 1 : n < 168 ? 2 : 3;
    const code = 'DEMO' + String(101 + n).padStart(3,'0');
    const name = n===4 || n===5 ? '高等数学AⅡ' : n === 2 ? names[2] : names[n % names.length === 2 ? 4 : n % names.length];
    const day = (n * 3) % 7 + 1;
    const start = (n % 5) * 2 + 1;
    const weeks = Array.from({length:16},(_,i) => i + 1);
    const slots = [start,start+1].map(period => ({day,period,weeks}));
    if (!n) slots.push(...[5,6].map(period => ({day:3,period,weeks})));
    rows.push({ id:code + '-01', code, name, tab:labels[group], category:group ? '选修' : '专业核心',
      teacher:'示例教师' + (n % 16 + 1), credit:n < 2 ? 5 : 2 + n % 3, slots,
      place:n ? '示例楼 ' + (101 + n % 20) : '', campus:n ? ['南校区','财院校区','科创港校区'][n % 3] : '',
      openClass:n===191?'示例重修班':n<3?'示例专业2401-2403班':n===3?'示例专业2402班':n===4?'示例专业2601班':n===6||n===35?'示例专业2404班':'示例教学班 ' + (n+1), note:'', noticeType:'普通' });
  }
  return rows;
}
