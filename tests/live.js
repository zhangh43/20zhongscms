import assert from 'node:assert/strict'
const base = 'http://127.0.0.1:2020'
const get = (path) => fetch(base + path, { signal: AbortSignal.timeout(5000) })
assert.equal((await (await get('/api/health')).json()).ok, true)
assert.match(await (await get('/')).text(), /新都课堂/)
assert.equal((await get('/api/state')).status, 401)
for (const file of [
  '/main.css',
  '/main.js',
  '/campus.webp',
  '/20_logo.png',
  '/favicon.svg',
  '/avatars.webp',
  '/starry.webp',
])
  assert.equal((await get(file)).status, 200)
console.log('2020 端口网页、静态资源、数据库健康与登录保护通过')
