# Briefroom

A personal workspace for delegating a goal to a Chief of Staff and reviewing the result in the same conversation.

## Start locally

Use Node.js 22.18+ and pnpm 10.20.0. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm install:browser
pnpm dev
```

Open the local URL Vite prints. To launch the desktop version, run `pnpm desktop`. It builds the web package and loads the result in Electron. The first desktop launch may download Electron.

## Try the agent engine

The terminal client uses your local [Codex app server](https://developers.openai.com/codex/app-server/). Install the Codex CLI and use `codex login` with ChatGPT. The engine checks the account type and requires a read-only sandbox with manual approval routing. Tested with Codex CLI 0.180.0.

```sh
pnpm agent --check
pnpm agent
pnpm agent --resume <thread-id>
```

The first command opens a temporary thread without a model turn. The second starts a conversation. Enter one message per line. Ctrl+C during a turn requests an interruption. Use `/exit` to leave. The terminal prints the resume command for that conversation. Normal turns count toward your Codex plan limits. Use the same Codex account and home to resume.

This early version declines permission requests. The read-only sandbox limits local writes. Codex may still have access to files and connected tools through your local configuration. Use a trusted environment with only the integrations you intend to expose.

## Verification and delivery

`pnpm check` runs Biome lint and formatting checks, TypeScript, unit tests, the production build, and smoke tests in Chromium and Electron. The first run downloads Electron if needed. Linux machines without browser libraries can use `pnpm --filter @briefroom/quality exec playwright install --with-deps --only-shell chromium`.

- During development run `pnpm test` for unit tests or `pnpm format` to apply automated fixes.
- A local install sets up the tracked pre-push hook. It checks a clean snapshot of each outgoing commit tip using the frozen lockfile. Existing custom hooks are preserved. If you already use one, call `.githooks/pre-push` with the push input in your hook.
- [CI](.github/workflows/ci.yml) repeats the checks on branch pushes and pull requests into main, and checks high or critical dependency advisories. Push a topic branch first. GitHub requires **Briefroom checks** to pass before the revision can land on `main`, including for administrators. Update branches that fall behind `main` before merging.
- Each successful run records SHA-256 checksums of the tested web files in the Actions summary. Successful pushes to `main` automatically save the tested web build as a public artifact for seven days. Other branches can request an artifact under **Actions → CI → Run workflow → Save the tested web build**. Only the contents of `packages/web/dist/` are uploaded. This does not deploy a site or publish a signed desktop release.
- [Contributor instructions](AGENTS.md) describe how agents should scope and verify changes.

## Packages

Every application and library lives in `packages/`. Dependencies between packages use `workspace:*` and package exports.

| Package                     | Responsibility                                    | Depends on   |
| --------------------------- | ------------------------------------------------- | ------------ |
| [core](packages/core)       | Read and format a brief                           | —            |
| [engine](packages/engine)   | Provider sessions and terminal client             | —            |
| [ui](packages/ui)           | Editor, styles, local persistence and text export | core         |
| [web](packages/web)         | Browser entry point and Vite build                | ui           |
| [desktop](packages/desktop) | Electron window running the web build             | web          |
| [quality](packages/quality) | Client smoke tests and local hook setup           | desktop, web |

The starter supports one local draft per browser profile or desktop installation. Download a text copy to keep it. Web and desktop use separate local storage. The terminal engine runs separately. Neither editor sends drafts to a provider.

## First design question

What should happen from the moment I ask for help to the moment I can trust that the work is done?

For example, I ask the Jobs Chief to find suitable openings. I want to see which roles fit, why they fit, and what would go into each application. I should be able to tell which applications are drafts and which have actually been submitted.

## License

Briefroom is licensed under the [Apache License, Version 2.0](LICENSE).
