# Pacetrack

A small local app that shows every project as a line of milestones.

Run `node server.js` (or open `start.command`) and go to http://localhost:4747. There is nothing to install besides Node.js 18 or newer.

## Supabase (optional)

1. Create a project at supabase.com and run `supabase/schema.sql` in its SQL Editor.
2. Copy `.env.example` to `.env` and fill in the project URL and the secret key (Project Settings → API Keys).
3. Restart the app. The first start uploads what is in `data/data.json`.

## Web version

`index.html` also runs without the server on any static host: people create an account, and each one sees only their own projects.

1. Add yourself in Supabase under Authentication → Users, then run `supabase/web-access.sql`.
2. In `index.html`, set `SB` to your project URL and publishable key (that key is meant to be public).
3. In Supabase under Authentication → URL Configuration, set the Site URL to the public address. Links in confirmation and password emails return there.
4. To let people delete their own account, run `supabase/delete-account.sql`. The button in Settings appears once it is installed.

Try it locally at http://localhost:4747/?web.

## Data

Without `.env` everything is kept in `data/`. Neither `.env` nor `data/` is committed.

Font: [Inter](https://rsms.me/inter/), SIL Open Font License.
