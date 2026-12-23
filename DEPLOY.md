# Production deployment

## 1. Environment

**Backend** (`backend/.env`):

```env
DATABASE_URL=mysql://user:pass@host:3306/hop_management
PORT=3023
FRONTEND_URL=https://your-app.example.com
JWT_SECRET=<32+ random chars>

EMAIL_USER=your@gmail.com
EMAIL_PASS=<app-password>
EMAIL_FROM="HOP Management <your@gmail.com>"

VAPID_PUBLIC_KEY=<from web-push generate>
VAPID_PRIVATE_KEY=<same command>
VAPID_SUBJECT=mailto:your@gmail.com

SEED_ADMIN_EMAIL=your@gmail.com
SEED_ADMIN_PASSWORD=<strong-password>
```

**Frontend** (`frontend/.env`):

```env
VITE_API_URL=https://api.your-app.example.com
VITE_VAPID_PUBLIC_KEY=<same as backend VAPID_PUBLIC_KEY>
```

Use a **real** `SEED_ADMIN_EMAIL` so login verification codes arrive in your inbox.

## 2. Database

```bash
npm run db:migrate -w backend
npm run db:seed -w backend
```

## 3. Build

```bash
npm run build
```

## 4. Run API

```bash
npm run start -w backend
```

Listens on `PORT` (default 3023). Ensure CORS: `FRONTEND_URL` must match your SPA origin.

## 5. Serve frontend

Host `frontend/dist` with nginx, Vercel, Netlify, etc.

**nginx example** (API + SPA):

```nginx
server {
  listen 443 ssl;
  server_name your-app.example.com;

  location /api/ {
    proxy_pass http://127.0.0.1:3023/api/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  location / {
    root /var/www/hop/frontend/dist;
    try_files $uri $uri/ /index.html;
  }
}
```

If API is on a **separate** host, set `VITE_API_URL` at build time and proxy is not required on the static host.

## 6. Push notifications

- Service worker: `backend/public/push-sw.js` (proxied in dev; copy or proxy in prod).
- Users enable push from **Notifications** page.

## 7. Health check

`GET /api/health` → `{ success: true, data: { api: true, database: true } }`
