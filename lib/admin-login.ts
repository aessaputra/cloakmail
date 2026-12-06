import { auth, pool } from './auth.ts'

export const signInAdmin = async (password: string, request: Request): Promise<Response | null> => {
  const adminId = process.env.ADMIN_USER_ID
  const admin = adminId ? await pool.query<{ email: string }>('SELECT email FROM "user" WHERE id = $1 LIMIT 1', [adminId]) : null
  const email = admin?.rows[0]?.email
  if (!email) return null
  const headers = new Headers(request.headers)
  headers.delete('content-length')
  headers.set('content-type', 'application/json')
  return auth.handler(new Request(new URL('/api/auth/sign-in/email', request.url), {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
  }))
}
