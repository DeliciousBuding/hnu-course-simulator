// Native controls outside the React table regions.
type Controls = Record<'timer-start' | 'refresh' | 'more' | 'choose-class' | 'enter' | 'full-screen' | 'expand' | 'prev' | 'next' | 'forget-class' | 'class-apply' | 'fill-example' | 'apply' | 'reenter' | 'confirm-ok',HTMLElementTagNameMap['button']> &
  Record<'download',HTMLElementTagNameMap['a']> &
  Record<'round' | 'module' | 'size' | 'entry-mode' | 'usage-opt',HTMLElementTagNameMap['select']> &
  Record<'lock-entry' | 'pageNumber' | 'entry-limit' | 'class-name' | 'import-file',HTMLElementTagNameMap['input']> &
  Record<'filters',HTMLElementTagNameMap['form']> &
  Record<'settings' | 'classes' | 'import' | 'log' | 'seats' | 'rules' | 'expired' | 'confirm',HTMLElementTagNameMap['dialog']> &
  Record<'import-text',HTMLElementTagNameMap['textarea']>
export function $<K extends string>(id:K): K extends keyof Controls ? Controls[K] : HTMLElement
export function $(id:string) {
  const node=document.getElementById(id)
  if(!node) throw Error('Missing control '+id)
  return node
}
