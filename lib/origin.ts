import type { MiddlewareHandler } from 'hono'

export const requireSameOrigin = (origin: string | undefined, requestUrl: string) =>
  !!origin && origin === new URL(requestUrl).origin

export const requireSameOriginRequest: MiddlewareHandler = async (c, next) => {
  if (!requireSameOrigin(c.req.header('origin'), c.req.url)) return c.json({ error: 'Invalid origin' }, 403)
  await next()
}
