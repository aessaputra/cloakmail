# Cloakmail

Frontend client untuk addy.io. Vite + React + TypeScript + Mantine, dengan API Hono dan PostgreSQL Neon di Vercel.

## Setup

```bash
npm install
cp .env.example .env.local
```

Isi `DATABASE_URL` di `.env.local` dengan connection string Neon.

## Development

```bash
npm run dev      # frontend di http://localhost:5173
npm run dev:api  # API di http://localhost:3000
```

Vite mem-proxy `/api` ke server Hono lokal. Endpoint cek koneksi database: `GET /api/health`.

## Deploy

Import repo ke Vercel. Set environment variable `DATABASE_URL` di dashboard Vercel. File `api/[...route].ts` otomatis menjadi Vercel Function; frontend Vite tetap di-build seperti biasa.
