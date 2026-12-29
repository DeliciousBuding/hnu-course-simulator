import { build } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { join } from 'node:path'

const {values:{catalog}}=parseArgs({options:{catalog:{type:'string'}}})
const sha=data=>createHash('sha256').update(data).digest('hex')
const data=catalog?JSON.parse(readFileSync(catalog,'utf8')):null
if(catalog) {
  if(!data || !/^\d{4}-\d{4}-[123]$/.test(data.term)||!Array.isArray(data.courses)||!data.courses.length)
    throw Error('无效的学期或课程清单')
  const ids=new Set()
  for(const c of data.courses) {
    if(!c.id||ids.has(c.id)||!c.code||!c.name||!c.tab||!Number.isFinite(c.credit)||!Array.isArray(c.slots))
      throw Error('发现重复通知单号或无效课程记录')
    ids.add(c.id)
  }
}
const dir=catalog?'.local':'dist'
const out=join(dir,'site')
const {output}=await build({build:{outDir:out,emptyOutDir:true},logLevel:'warn'})
const assets=new Map(output.map(item=>[item.fileName,item.type==='chunk'?item.code:item.source]))
const scripts=output.filter(item=>item.type==='chunk')
if(scripts.length!==1) throw Error('离线构建需要单个脚本入口')
const js=scripts[0].code
const buildId=sha(js).slice(0,8)
const html=assets.get('index.html')
const term=data?.term||html.match(/name="demo-term" content="([^"]+)"/)[1]
// GitHub normalizes non-ASCII release asset names during upload.
const file='hnu-course-simulator-'+term+'.html'
const version=JSON.parse(readFileSync('package.json')).version
if(!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid release version')
const link=data?'https://github.com/DeliciousBuding/hnu-course-simulator/releases/download/v'+version+'/'+file:'./'+file
const json=JSON.stringify(data)
const marker='<script id="catalog" type="application/json">null</script>'
if(!html.includes(marker)) throw Error('缺少清单入口')
const path=data?'data/catalog.'+sha(json).slice(0,20)+'.json':''
const guard=readFileSync('scripts/asset-errors.js','utf8').replaceAll('\r\n','\n').replace('BUILD_ID',buildId)
const guardHash=createHash('sha256').update(guard).digest('base64')
const online=html.replace('<title>',()=>'<script>'+guard+'</script>\n<title>').replace('</head>',path?'<link rel="preload" as="fetch" crossorigin href="./'+path+'">\n</head>':'</head>').replace(marker,()=>'<script id="catalog" type="application/json" data-build="'+buildId+'" data-term="'+term+'" data-download="'+link+'" data-src="'+(path?'./'+path:'')+'">null</script>')
  .replace("script-src 'self' 'unsafe-inline'","script-src 'self' 'sha256-"+guardHash+"'")
const offline=html.replace(/<script type="module"[^>]* src="[^"]+"><\/script>/,()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
  .replace(/<link rel="stylesheet"[^>]* href="\.\/([^"]+)">/g,(_,key)=>'<style>'+assets.get(key)+'</style>')
  .replace(marker,()=>marker.replace('null',()=>json.replaceAll('<','\\u003c')))
  .replace(/connect-src [^;]+;/,"connect-src 'none';")
if(/<script[^>]+ src=|<link rel="stylesheet"/.test(offline)||!offline.includes('<style>')||!offline.includes('<script type="module">')) throw Error('离线资源未内联')
const release=join(dir,'release')
mkdirSync(release,{recursive:true})
writeFileSync(join(release,file),offline)
const checksums=sha(offline)+'  '+file+'\n'
writeFileSync(join(release,'SHA256SUMS.txt'),checksums)
const files=new Map([['index.html',online]])
for(const [key,value] of assets) {
  if(key.endsWith('.map')) {
    mkdirSync(join(dir,'maps'),{recursive:true})
    writeFileSync(join(dir,'maps',buildId+'.map'),value)
    unlinkSync(join(out,key))
  } else if(key.startsWith('assets/')) files.set(key,value)
}
if(data) files.set(path,json)
else files.set(file,offline)
const manifest=[]
for(const [key,value] of files) {
  mkdirSync(join(out,key,'..'),{recursive:true})
  writeFileSync(join(out,key),value)
  manifest.push(sha(value)+'  site/'+key)
}
manifest.push(sha(offline)+'  release/'+file,sha(checksums)+'  release/SHA256SUMS.txt')
writeFileSync(join(dir,'build.sha256'),manifest.sort().join('\n')+'\n')
console.log(term,buildId,files.size,'site files',file,Buffer.byteLength(offline),'bytes')
