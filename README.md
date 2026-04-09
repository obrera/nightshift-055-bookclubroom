# BookClubRoom

BookClubRoom is Nightshift build 055: a dark-mode collaborative reading app with TypeScript on both sides, SQLite persistence, role-backed auth, shared club membership, threaded book discussion, reading sessions, and persisted session task tracking.

Live URL: https://bookclubroom055.colmena.dev
GitHub repo: https://github.com/obrera/nightshift-055-bookclubroom

## User-facing capabilities

- Email/password auth with persisted cookie sessions and actor attribution.
- Shared club rooms with organizer/member roles plus invite-code membership.
- Book suggestion workflow with Open Library enrichment, voting, and threaded comments.
- Organizer-scheduled reading sessions linked to winning suggestions.
- Session task tracking with persistence, member assignment, due dates, status changes, and timeline logging.
- Club activity timeline covering joins, proposals, comments, votes, sessions, and task updates.

## Stack

- React 19 + Vite
- Express 5
- SQLite via `better-sqlite3`
- TypeScript throughout
- Dockerfile and `docker-compose.yml` for container deployment

## Persistence model

SQLite data lives in `data/bookclubroom.sqlite`. The backend persists:

- users
- auth sessions
- clubs
- club memberships
- book suggestions
- suggestion comments
- suggestion votes
- reading sessions
- reading session tasks
- activity logs

## Local development

```bash
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies API calls to the Express server on `http://localhost:3000`.

## Production build

```bash
npm install
npm run build
npm run start
```

The server serves the Vite client bundle from `dist/client` and uses `PORT=3000` by default.

## Dokploy / container deployment

This repo includes:

- `Dockerfile` for a single-container build/runtime image
- `docker-compose.yml` with a persistent `./data:/app/data` mount

Suggested Dokploy domain: `bookclubroom055.colmena.dev`

## Verification status

Application implementation was completed in this repo, but this sandbox could not complete network-bound verification steps. `npm install` failed here because outbound access to the npm registry returned `EAI_AGAIN`, so a full local dependency install, GitHub push, and Dokploy deployment could not be executed from this environment.
