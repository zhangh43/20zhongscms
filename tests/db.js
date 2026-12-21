import { PGlite } from '@electric-sql/pglite'
import { migrate } from '../server/migrate.js'
import { createApp } from '../server/app.js'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Duplex } from 'node:stream'
import { once } from 'node:events'

// Exercise Express and PostgreSQL in process, including on machines without socket permissions.
export async function testApp(snapshot) {
  const db = new PGlite(snapshot ? { loadDataDir: snapshot } : {})
  const pool = {
    query: async (q, params) =>
      !params?.length && q.includes(';') ? (await db.exec(q)).at(-1) : db.query(q, params),
    connect: async () => ({ ...pool, release() {} }),
  }
  await migrate(pool)
  await migrate(pool)
  const app = createApp(pool)
  function browser() {
    let cookie = ''
    return async (path, body) => {
      let output = []
      const sock = new Duplex({
        read() {},
        write(c, enc, cb) {
          output.push(c)
          cb()
        },
      })
      const req = new IncomingMessage(sock),
        res = new ServerResponse(req)
      req.method = body ? 'POST' : 'GET'
      req.url = '/api/' + path
      const data = body ? Buffer.from(JSON.stringify(body)) : null
      req.headers = {
        host: '127.0.0.1:2020',
        origin: 'http://127.0.0.1:2020',
        cookie,
        'content-type': 'application/json',
        'content-length': String(data?.length || 0),
      }
      res.assignSocket(sock)
      req.complete = true
      const finish = once(res, 'finish')
      app(req, res)
      if (data) req.push(data)
      req.push(null)
      await finish
      if (res.getHeader('set-cookie')) cookie = String(res.getHeader('set-cookie')).split(';')[0]
      const bytes = Buffer.concat(output)
      const raw = bytes.subarray(bytes.indexOf('\r\n\r\n') + 4)
      return {
        status: res.statusCode,
        data: res.getHeader('content-type')?.startsWith('image') ? raw : JSON.parse(raw.toString()),
      }
    }
  }
  return { db, pool, browser }
}
