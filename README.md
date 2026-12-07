# Cloakmail

Frontend client untuk addy.io. Vite + React + TypeScript + Mantine, dengan API Hono dan PostgreSQL Neon di Vercel.

## Setup

```bash
npm install
cp .env.example .env.local
```

Isi `.env.local`:

- `BETTER_AUTH_URL`: canonical URL auth saat deploy (misalnya `https://cloakmail.example.com`); harus sama dengan origin publik aplikasi dan dipakai untuk callback OIDC.
- `DATABASE_URL`: pooled Neon connection string untuk runtime.
- `DATABASE_URL_UNPOOLED`: direct connection string untuk migration; salin ke `DATABASE_URL` sementara saat migration.
- `BETTER_AUTH_SECRET`, `SETTINGS_ENCRYPTION_KEY`, `ADMIN_USER_ID`, `ADMIN_EMAIL`, dan `ADMIN_PASSWORD`.
- Login OIDC hanya diterima bila issuer sama dengan konfigurasi tersimpan dan email identitas OIDC sama dengan email user admin di database.

Tinjau `db/migrations/001_auth_settings.sql`, lalu jalankan `npm run db:migrate` dengan `APPLY_AUTH_MIGRATIONS=true` hanya pada database yang memang dituju. Jangan jalankan migration ke Neon production tanpa meninjau file dan target database.

Buat user admin sekali dengan `npm run seed:admin` setelah migration. Script menolak menambah user kedua.

## Development

```bash
npm run dev      # frontend di http://localhost:5173
npm run dev:api  # API di http://localhost:3000
```

Vite mem-proxy `/api` ke server Hono lokal. Endpoint cek koneksi database: `GET /api/health`.

Untuk membuat ulang skema Better Auth, jalankan `npm run db:generate`. Output ditulis ke `db/auth_schema.generated.sql`, tidak menimpa migration. Tinjau output sebelum dipakai.

## Deploy

Import repo ke Vercel. Set environment variables di dashboard Vercel. File `api/[...route].ts` otomatis menjadi Vercel Function; frontend Vite tetap di-build seperti biasa. Terapkan migration dan seed admin secara terpisah sebelum membuka aplikasi.