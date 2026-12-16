# sanpo. 散歩

**A little progress, every day.**

A free, local-first productivity workspace combining a Pomodoro timer, Kanban boards and the Harada Open Window 64 method. Designed with monochrome Swiss brutalism, mechanical interactions and a small cat mascot.

[Live website](https://sanpo.wayyzebaig.workers.dev/) · Version 0.2.1

![Dashboard preview (V0.2)](docs/dashboard.png)

## Features

- Focus timer with custom durations, breaks, ambient audio, daily targets and session statistics.
- Multiple Kanban boards, editable columns, task priorities, deadlines, subtasks, search and archiving.
- Harada 9×9 goal chart, routines, journal and browser-based PDF export.
- Linked goals, tasks and focus sessions; celebratory cat mascot.
- Monthly activity calendar and JSON data backup.
- Guest access with local browser storage.

## Tech stack

HTML, CSS, vanilla JavaScript, browser Local Storage and Web Audio API. Cloudflare Workers Static Assets hosting. No application runtime dependencies.

## Project structure

```text
public/
  index.html
  css/style.css
  js/app.js
docs/
  dashboard.png
  profile.png
wrangler.jsonc
README.md
```

## Local development

From the repository root, run:

```sh
python3 -m http.server 8000 --directory public
```

Open http://localhost:8000. Stop the server with Ctrl+C.

## Deployment

This project is configured for the existing Cloudflare Worker named `sanpo`. Connect the repository in Cloudflare Workers & Pages → sanpo → Settings → Builds. Select `main` as the production branch, leave the build command empty, keep the root directory at the repository root and use `npx wrangler deploy` as the deploy command. Enable preview builds if desired.

For a manual CLI deployment, authenticate with `npx wrangler login` and run `npx wrangler deploy` from the repository root. Do not commit credentials or tokens.

## Current limitations and roadmap

- Account registration and cross-device synchronization are not implemented. Data stays in the current browser and origin; export a backup before clearing browser storage.
- Browser background timers and audio depend on browser/OS policies.
- PDF export uses the browser print dialog.
- Next: optional authentication, private cloud sync, accessibility and cross-browser testing, PWA support.

## Development notes

The repository layout separates the V0.2 standalone build into HTML, CSS and JavaScript without changing its application logic or storage key. This initial restructuring was verified by reconstructing the original HTML exactly and checking JavaScript syntax. Production deployment and browser regression tests remain to be performed.

## V0.2.1

- Removed the overview headline and tagline.
- Centered the board selector and aligned the task selector chevron.
- Renamed the Harada empty-state heading to “The next goal”.
- Deployment: Cloudflare Workers with GitHub CI/CD.

<!-- Repository write-access verification; development branch only. -->
