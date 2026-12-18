# TrustBite

TrustBite is a React + TypeScript frontend served by an Express/Node.js application. It uses SQLite (`node:sqlite`) for persistence and WebSockets for live updates.

## Run locally

Requirements: Node.js 22.5 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

Set a stable `SESSION_SECRET` in `.env` before using authentication.

## Production deployment (Railway)

- Build command: `npm run build`
- Start command: `npm start`
- Runtime: Node.js 22.5 or newer
- Set `NODE_ENV=production`
- Set `SESSION_SECRET` to a stable random secret (do not rotate it casually; existing sessions will become invalid).
- Set `TRUSTBITE_ADMIN_PASSCODE` to a strong private passcode.
- Add a Railway Volume mounted at `/app/data` and set `DATA_DIR=/app/data`.
- The SQLite database and uploaded photos are stored under that directory.

Do not commit `.env`, `trustbite.db`, SQLite WAL files, or the `uploads/` directory.

The app serves the Vite production build from `dist/` and the API/WebSocket server from the same Express process. Deploy it as one Node service, not as a separate static frontend and API.
