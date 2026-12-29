import { gradeOf } from './catalog'

const springRounds:[string,string,string,number[]?][]=[
  ['free','自由练习','全天开放'],
  ['1','第一批 · 2022 级五年制、2023 级等','12月27日\n12:30–14:30、18:00–19:00', [22,23]],
  ['2','第二批 · 2024 级','12月28日\n12:30–14:30、18:00–19:00',[24]],
  ['3','第三批 · 2025 级','12月29日\n12:30–14:30、18:00–19:00',[25]],
  ['4','第四批 · 2026 级','12月30日\n12:30–14:30、18:00–19:00',[26]],
  ['5a','第五批 · 2026 级','12月31日 12:30–14:30',[26]],
  ['5b','第五批 · 非 2026 级','12月31日 18:00–20:00',[22,23,24,25]],
  ['math','高等数学改选 · 2026 级','2027年3月5日 12:30–17:30',[26]]
];

export function semesterPolicy(term:string) {
  const spring=term==='2026-2027-2'
  function roundsFor(group?:string) {
    const grade=gradeOf(group)
    return springRounds.filter(([,,,grades])=>!grades || (spring && (!grade || grades.includes(grade))))
  }
  const defaultLimit=(group?:string)=>spring && gradeOf(group)===26 ? 27.5 : 26.75
  const firstRound=(group?:string)=>gradeOf(group) ? roundsFor(group)[1]?.[0] ?? 'free' : 'free'
  return {spring,roundsFor,defaultLimit,firstRound}
}
