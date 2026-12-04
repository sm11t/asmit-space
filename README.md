# asmit.space

My portfolio. Plain HTML, CSS and JavaScript, with no build step.

## How it is hooked up

```
/                        landing page: the room, then an index of everything
/views/theroom.html      the room; click the monitor or the laptop
/views/monitorview.html  the desktop; folders and windows
/js/portfolio-data.js    the one list of work, projects and writing
```

`js/portfolio-data.js` is the only place an entry is added, renamed or removed.
The landing page (`home/`) and the desktop (`desktop/`) both draw from it. Its
copy follows the fact base in the resume engine (`wewillbethere/profile/profile.yaml`),
so the site and the resume say the same thing.

Each piece of work has its own page, with its own look, and the desktop opens
the same page in a window:

| Route | What |
|---|---|
| `/watchdna/` | WatchDNA: store locator, backend, pipelines, the app |
| `/myt/` | MyYogaTeacher: the health feature in Swift and UIKit |
| `/voice/` | MyYogaTeacher: voice to SQL |
| `/sunroom/`, `/sunroom-tech/` | Sunroom |
| `/kya/` | Torii |
| `/lead-engine/` | Lead Engine |
| `/stems/` | Pash, explained. The app itself is `/pash/` |
| `/helix/` | Helix: the HackPrinceton B2B real estate tool, as hologram pipelines |
| `/bizzi/` | Bizzi: the app itself in a phone frame, beside its agents |
| `/lab/*` | Earlier projects |
| `/brain/`, `/airpods/` | Writing |
| `/resume/` | The current resume; prints to one page |

A page hides its own "back" link when it is opened inside the desktop window
(the `embedded` class). Link straight to something on the desktop with
`/views/monitorview.html#open=<id>`, using an id from the data file.

`shell/tokens.css` is the palette for the site's own pages. GSAP,
ScrollTrigger and Lenis are vendored in `myt/vendor/`.

## Running it

Any static server from the repo root works:

    python3 -m http.server 8080

`npm start` runs `server.js`, which also proxies `/pash/api` to a local Pash
backend.

## The Bizzi demo

`/bizzi/app/` is the Bizzi app (Expo, React Native) compiled for the web. It is
a build output, so do not edit it by hand. To update it, in the `bizzinyc`
repo on the `portfolio-web` branch:

    npm run export:portfolio
    rsync -a --delete --exclude .htaccess dist-portfolio/ <this repo>/bizzi/app/

`/bizzi/` wraps it: the phone frame, the time-of-night control and the agent
console (`bizzi/js/`). The two talk over `postMessage`; the protocol is written
at the top of `src/features/demo/PortfolioBridge.tsx` in the app.
