# Attendance Tracker

A responsive attendance register for recurring classes. Teachers can take attendance from a phone, correct it before the day ends, and see cumulative totals. Administrators manage classes, rosters, the day boundary and appearance. Built with browser JavaScript, Cloudflare Workers and D1.

[Get started](#deploy-your-own-copy) · [Accessibility](#appearance) · [Teaching schedule](#teaching-schedule) · [How attendance works](#operation) · [MIT license](LICENSE)

## Preview

These screenshots use a disposable local database with fictional classes.

### Sign-in
![Password sign-in with the default light theme and temple artwork](docs/sign-in.png)

### Landscape dashboard
![Three sample classes in the forest theme with the wide illustration](docs/dashboard-landscape.png)

### Portrait dashboard and accessibility
<img src="docs/dashboard-portrait.png" width="320" alt="Phone layout with the portrait illustration and stacked class cards"> <img src="docs/accessibility.png" width="320" alt="Personal text size and theme settings with the logout button">

## Appearance

![Landscape accessibility controls](docs/accessibility-landscape.png)

Open **Accessibility** in the header to choose text size or theme, then save. Teachers and administrators have the same options. Preferences stay in this browser profile on this device, even after logout. People sharing a browser profile share these preferences. New profiles default to System and Extra large. Log out from the same menu.

| Theme | Appearance |
| --- | --- |
| system | Follows the device light or dark preference |
| light / dark | Warm cream or dark brown |
| ocean / forest / violet | Blue, green or purple on light surfaces |
| midnight | Navy with light blue controls |
| contrast | Black, white and yellow with a plain dashboard banner |

Set the title and symbol in [the example configuration](wrangler.example.json). A saved title overrides the configuration. Replace these public WebP files to supply your own artwork. The browser switches dashboard images on rotation.

| Screen | Artwork |
| --- | --- |
| Sign-in | [sign-in.webp](public/sign-in.webp) |
| Landscape | [dashboard-landscape.webp](public/dashboard-landscape.webp) |
| Portrait | [dashboard-portrait.webp](public/dashboard-portrait.webp) |

## Before deploying

This app uses one shared password per role. Every teacher can view and edit every class. It cannot attribute an edit to an individual. Use long, distinct random passwords even though the minimum is four characters. Choose an individual-account system if you need an audit trail or per-class access restrictions.

The day boundary uses India Standard Time (UTC+05:30). This project keeps totals and the current submission, with no permanent daily history. Use fictional data when trying out resets.

## Deploy your own copy

Use Node 24 and Wrangler 4. The app has no frontend build or runtime dependencies. Run commands from this directory. Use your own Cloudflare account and a new, empty D1 database.

1. Run `npx wrangler@4 login` and `npx wrangler@4 d1 create attendance`.
2. Copy `wrangler.example.json` to `wrangler.jsonc`. Supply the database ID, database name, Worker name, title and symbol. Keep the DB binding named DB. Use a separate configuration for each installation.
3. Run `node setup.mjs` once. The ignored file `initial.secret.txt` contains two random passwords. Transfer them to a password manager. The ignored SQL file contains salted hashes. Keep both files private.
4. Run `npx wrangler@4 d1 execute attendance --remote --file initial.local.sql` using your database name. Never initialize a database that already has settings.
5. Run `npx wrangler@4 deploy`. Confirm the scheduled trigger appears and open the HTTPS address that Wrangler prints.
6. Sign in as administrator. Change the teacher password first and the administrator password last. Each change signs out all sessions. Remove the two generated initialization files after confirming access. Do not place real data or passwords in Git.

For local testing use a separate working copy, replace --remote with --local, then run `npx wrangler@4 dev`. Use localhost. Run `node --test test.mjs` for isolated SQLite checks. Local scheduled events can be triggered through Wrangler's local scheduled-event endpoint. Source updates use a separate manual deploy. A Git push alone does not publish changes.

## Teaching schedule

Select **Schedule** to view teaching tasks. Select **Classes** to return to attendance. Administrators can add, edit or remove a teacher and task card. Tasks are independent of classes and attendance. Only a complete reset clears the schedule.

![Teacher view of three sample teaching tasks](docs/schedule.png)

For existing installations, run the updated schema before deploying the new Worker. It creates missing tables without clearing existing records. Use your own database name in `npx wrangler@4 d1 execute attendance --remote --file schema.sql`. Do not rerun setup. The legacy shared theme field is ignored.

## Operation

- Administrators create classes with one or two teachers. Times are informational and use IST. Names accept Unicode. Bulk additions accept up to 20 comma-separated names per operation.
- A submission saves the current selection. Unchecked students are absent. Updating replaces the same day's selection. A revision check rejects stale edits. Refresh and reapply the intended changes after a conflict.
- The scheduled task checks once a minute for submitted classes whose attendance day has ended. The next authenticated request also checks for overdue work. Finalization increments the class counter and checked student counts together, then clears the selection. No daily ledger is kept. No submission means no class credit.
- Each class stores its small student roster as JSON in one row so a revision check protects the entire sheet. This is intended for small groups. Sessions and failed-login throttling use separate temporary records.
- The administrator reminder appears after 30 calendar days. It never resets data automatically. Soft reset clears totals and pending selections. Hard also removes students. Complete also deletes classes. All preserve passwords and preferences. There is no application backup or undo. Provider retention policies may still apply.
- Only the Cloudflare account owner or separately authorized infrastructure operators should access D1. To recover a lost administrator password, generate a fresh hash locally with the exported hash function, replace the admin hash in settings through the owner console and increment epoch and rev to revoke existing sessions and invalidate stale views. Never insert a plaintext password.
- Endpoint access requires same-origin JSON requests and secure cookies. The two shared passwords are salted with independent random values using PBKDF2-SHA256. Use long random passwords and rotate after staff changes. Protect the hosting account with multifactor authentication.

## Contributing

Use a disposable local register and run `node --test test.mjs` before opening a pull request. Include reproduction steps for interface changes and check narrow and wide screens. Keep database exports, configuration, passwords and identifying screenshots out of commits and issues. See [security guidance](SECURITY.md).

## License and artwork

The code and documentation are available under the [MIT License](LICENSE). The three background illustrations are AI-generated. The sign-in image was made with OpenAI image generation and the two dashboard images with Google Gemini. The same MIT permission applies to the illustrations and screenshots to the extent the contributors hold rights in them. No exclusive rights in AI-generated material are asserted.

## Sharing and home-screen icons

The public folder includes an SVG favicon, PNG icons, a web app manifest and a preview image. Set a custom display name and absolute link preview URL by adding a build command to your private Wrangler configuration, for example `"build": { "command": "node brand.mjs https://example.org My Register" }`. Set `assets.directory` to `./.site` for that build. Keep ASSETS as the binding. The default public folder works without the custom build. Installed shortcuts and messaging apps can cache earlier names and images.
