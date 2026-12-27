# Briefroom

A personal workspace for delegating a goal to a Chief of Staff and reviewing the result in the same conversation.

## Start locally

Use Node.js 22.18+ and pnpm 10.20.0. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL Vite prints. To launch the desktop version, run `pnpm desktop`. It builds the web package and loads the result in Electron. The first desktop launch may download Electron.

Run `pnpm check` for TypeScript checks, unit tests, and a production web build.

## Packages

Every application and library lives in `packages/`. Dependencies between packages use `workspace:*` and package exports.

| Package | Responsibility | Depends on |
| --- | --- | --- |
| [core](packages/core) | Read and format a brief | — |
| [ui](packages/ui) | Editor, styles, local persistence and text export | core |
| [web](packages/web) | Browser entry point and Vite build | ui |
| [desktop](packages/desktop) | Electron window running the web build | web |

The starter supports one local draft per browser profile or desktop installation. Download a text copy to keep it. Web and desktop use separate local storage. There is no backend or agent runtime yet.

## First design question

What should happen from the moment I ask for help to the moment I can trust that the work is done?

For example, I ask the Jobs Chief to find suitable openings. I want to see which roles fit, why they fit, and what would go into each application. I should be able to tell which applications are drafts and which have actually been submitted.
