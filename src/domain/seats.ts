import { hash32,type Course,type Catalog } from './model'

type SeatInput=Pick<Course,'id'|'enrolled'>

export function seatModel(capacity:NonNullable<Catalog['capacity']>) {
  function capacityOf(c:SeatInput) {
    return capacity.reference[c.id] ?? capacity.estimated[c.id]
  }
  function baseSeats(c:SeatInput) {
    const limit=capacityOf(c)
    // 估算容量不能证明已满，缺少参考容量时至少留一个练习名额。
    if(limit!=null) return Math.max(capacity.reference[c.id]!=null ? 0 : 1,limit-(c.enrolled??0))
    const h=hash32(c.id)%100
    return h<34 ? h%3+1 : h%35+4
  }
  function initial(c:SeatInput,competitive:boolean) {
    const base=baseSeats(c)
    return competitive ? Math.min(base,1+hash32('rush:'+c.id)%3) : base
  }
  return {capacityOf,baseSeats,initial}
}
