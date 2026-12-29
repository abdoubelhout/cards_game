# Cosmetics Memory Game
Folders: `backend` (NestJS + pg), `game` (port 3000), `admin` (port 3001). Needs Node 20+ and PostgreSQL 13+.

Terminal 1:

    cd backend
    copy .env.example .env     # set your password and ADMIN_KEY
    npm install
    npm run setup
    npm start

Terminal 2: `cd game`, then `npm install`, `npm run build`, `npm start`
Terminal 3: the same in `admin`.

Sign in at http://localhost:3001, create a screen link and open it on the game screen.
Using Docker instead of local PostgreSQL: `docker compose up -d`, user and password `game`.

Not included: JWT login, themes, statistics, CSV export, rate limiting, tests. Keep images under 2 MB.
