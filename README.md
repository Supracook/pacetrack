# Pacetrack

A small local app that shows every project as a line of milestones.

Run `node server.js` (or open `start.command`) and go to http://localhost:4747. There is nothing to install besides Node.js 18 or newer.

## Supabase (optional)

1. Create a project at supabase.com and run `supabase/schema.sql` in its SQL Editor.
2. Copy `.env.example` to `.env` and fill in the project URL and the secret key (Project Settings → API Keys).
3. Restart the app. The first start uploads what is in `data/data.json`.

Without `.env` everything is kept in `data/`. Neither `.env` nor `data/` is committed.

Font: [Inter](https://rsms.me/inter/), SIL Open Font License.
