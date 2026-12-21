import { createPool, migrate } from './migrate.js'
import { createApp } from './app.js'
const pool = createPool()
await migrate(pool)
const port = Number(process.env.PORT || 2020)
const server = createApp(pool).listen(port, process.env.HOST || '127.0.0.1', () =>
  console.log('新都 · 课堂已启动，端口', port),
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    server.close(() => pool.end())
  })
