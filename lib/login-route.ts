import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { requireSameOrigin } from './origin.ts'

export type SignIn = (password: string, request: Request) => Promise<Response | null>

export const loginRoute = (signIn: SignIn) => {
  const app = new Hono()
  app.post('/api/login', bodyLimit({ maxSize: 2048 }), async (c) => {
    if (!requireSameOrigin(c.req.header('origin'), c.req.url)) {
      return c.json({ error: 'Invalid origin' }, 403)
    }
    const body = await c.req.json<{ password?: string }>().catch((): { password?: string } => ({}))
    if (typeof body.password !== 'string' || body.password.length === 0 || body.password.length > 128) {
      return c.json({ error: 'Password is required' }, 400)
    }
    const response = await signIn(body.password, c.req.raw)
    return response ?? c.json({ error: 'Sign-in failed' }, 401)
  })
  return app
}
