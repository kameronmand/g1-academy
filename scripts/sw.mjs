import { readdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const dir = process.argv[2] || 'dist'
const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== 'sw.js')
  .map((x) => './' + (x.parentPath + '/' + x.name).split(dir + '/').pop())
  // Sites redirects /index.html to /. A cached redirect fails navigation on refresh.
  .map((file) => (file === './index.html' ? './' : file))
writeFileSync(
  dir + '/sw.js',
  `
const cacheName='g1-static-${randomUUID()}'
const files=${JSON.stringify(files)}
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('g1-static-')&&n!==cacheName).map(n=>caches.delete(n)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url)
 if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return
 const target=e.request.mode==='navigate'?'./':e.request
 e.respondWith(caches.open(cacheName).then(async c=>(await c.match(target,{ignoreVary:true}))||fetch(e.request)))
})
`,
)
