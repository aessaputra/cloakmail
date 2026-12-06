import { serve } from '@hono/node-server'
import handler from './api/[...route].ts'

serve({ fetch: handler.fetch, port: 3000 }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`)
})
