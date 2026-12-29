import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
const root=new URL('../dist/site/',import.meta.url)
const port=Number(process.env.PORT||4173)
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'}
http.createServer(async(req,res)=>{
  try {
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/(hnu-course-simulator\/)?/,'')||'index.html'
    if(!/^(?:(?:assets|data)\/)?[\w一-龥.-]+$/.test(name)||!types[extname(name)]) throw Error()
    const bytes=await readFile(new URL(name,root))
    res.writeHead(200,{'Content-Type':types[extname(name)]+'; charset=utf-8','Cache-Control':'no-store'})
    res.end(bytes)
  } catch {res.writeHead(404).end()}
}).listen(port,'127.0.0.1')
