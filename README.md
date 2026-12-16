# Gather

Gather is a team scheduling app. The current web workspace is an interactive product preview built on Next.js; the NestJS API remains a health-check starter.

## Current preview

- A shared directory and calendar that can be filtered by team tags.
- People can have multiple team tags while their account, role preferences and unavailable dates stay in one profile.
- Recurring services are configured alongside recurring roles. Each service has its own schedule, and roles belong to one service, so people can opt into the Sunday morning version of a role without opting into Sunday evening or Wednesday evening.
- Services can recur on selected weeks of a weekday or on a specific day of each month. Roles can recur on selected service weeks, which supports alternating plans such as orchestra weeks and congregational singing weeks.
- A service can contain assignable roles from several teams, such as greeters, room setup, music and communion. Roles support a fixed headcount or All available people, with individual date assignments that can be edited from the schedule.
- Preview changes are saved in the current browser using local storage.

The preview uses sample data. It does not yet provide real accounts, secure authentication, shared server-side data, Google sign-in, or calendar synchronization.

## Development

Install dependencies with `npm install`. From the project root, run `npm run dev` and leave it running while you edit. The web app refreshes as you save, and the API recompiles and restarts when its source changes. You can skip `npm run build` during development.

- Web app: `http://localhost:3000`
- API health check: `http://localhost:3001`

Use `npm run dev:web` or `npm run dev:api` to watch a single app.

The API currently returns a health check only.
