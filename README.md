# Attendance Tracker

A mobile-friendly register for recurring classes. Teachers share one password. Administrators share another. No individual accounts, email addresses or student logins are required. Anyone with the teacher password can update any class. This design cannot attribute changes to a specific teacher.

## Deploy your own copy

Use Node 24 and Wrangler 4. The app has no frontend build or runtime dependencies. Run commands from this directory. Use your own Cloudflare account and a new, empty D1 database.

1. Run `npx wrangler@4 login` and `npx wrangler@4 d1 create attendance`.
2. Copy `wrangler.example.json` to `wrangler.jsonc`. Supply the database ID, database name, Worker name, title and symbol. Keep the DB binding named DB. Use a separate configuration for each installation.
3. Run `node setup.mjs` once. The ignored file `initial.secret.txt` contains two random passwords. Transfer them to a password manager. The ignored SQL file contains salted hashes. Keep both files private.
4. Run `npx wrangler@4 d1 execute attendance --remote --file initial.local.sql` using your database name. Never initialize a database that already has settings.
5. Run `npx wrangler@4 deploy`. Confirm the scheduled trigger appears and open the HTTPS address that Wrangler prints.
6. Sign in as administrator. Change the teacher password first and the administrator password last. Each change signs out all sessions. Remove the two generated initialization files after confirming access. Do not place real data or passwords in Git.

For local testing use a separate working copy, replace --remote with --local, then run `npx wrangler@4 dev`. Use localhost. Run `node --test test.mjs` for isolated SQLite checks. Local scheduled events can be triggered through Wrangler's local scheduled-event endpoint. Source updates use a separate manual deploy. A Git push alone does not publish changes.

## Operation

- Administrators create classes with one or two teachers. Times are informational and use IST. Names accept Unicode. Bulk additions accept up to 20 comma-separated names per operation.
- A submission saves the current selection. Unchecked students are absent. Updating replaces the same day's selection. A revision check rejects stale edits. Refresh and reapply the intended changes after a conflict.
- The scheduled task checks once a minute for submitted classes whose attendance day has ended. The next authenticated request also checks for overdue work. Finalization increments the class counter and checked student counts together, then clears the selection. No daily ledger is kept. No submission means no class credit.
- Each class stores its small student roster as JSON in one row so a revision check protects the entire sheet. This is intended for small groups. Sessions and failed-login throttling use separate temporary records.
- The administrator reminder appears after 30 calendar days. It never resets data automatically. Soft reset clears totals and pending selections. Hard also removes students. Complete also deletes classes. All preserve passwords and preferences. There is no application backup or undo. Provider retention policies may still apply.
- Only the Cloudflare account owner or separately authorized infrastructure operators should access D1. To recover a lost administrator password, generate a fresh hash locally with the exported hash function, replace the admin hash in settings through the owner console and increment epoch and rev to revoke existing sessions and invalidate stale views. Never insert a plaintext password.
- Endpoint access requires same-origin JSON requests and secure cookies. The two shared passwords are salted with independent random values using PBKDF2-SHA256. Use long random passwords and rotate after staff changes. Protect the hosting account with multifactor authentication.
