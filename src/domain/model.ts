export interface Slot { day:number; period:number; weeks:number[] }
export interface Course {
  id:string; code:string; name:string; tab:string; credit:number; slots:Slot[]
  openClass?:string; teacher?:string; place?:string; campus?:string; category?:string
  note?:string; noticeType?:string; enrolled?:number
}
export interface Teaching {
  sport?:string; exam?:string; attribute?:string; verified?:boolean
  '2020'?:string; '2024'?:string
}
export type Review=Record<string,[string,string,string,string]>
export interface Catalog {
  term:string; courses:Course[]
  teaching?:Record<string,Teaching>
  curriculum?:{special?:Record<string,string>;plans?:Record<string,string[]>;reviewed?:Record<string,Review>}
  capacity?:{reference:Record<string,number>;estimated:Record<string,number>}
}
export interface Practice {
  enrolled:string[]; extras:Course[]; autoIds?:string[]
  group?:string; round?:string; remaining:Record<string,number>; seatVersion:number
  scenario:string; maxCredits:number; customLimit:boolean; countdownEndsAt:number
  records:{at:number;text:string}[]
  signatures?:Record<string,number>
}
export const labels=['主修选课','四史、创新创业、二外选课','通识选修课','方案外选课','重修选课','辅修选课']
export function hash32(str:string) {
  let h=0x811c9dc5
  for(let i=0;i<str.length;i++) h=Math.imul(h^str.charCodeAt(i),0x01000193)>>>0
  return h
}
