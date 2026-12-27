# Working in Briefroom

## Keep the change focused

- Read the request, inspect the owning packages and check `git status` first. Preserve other contributors’ changes. Work on one independently verifiable outcome per branch.
- Keep application and library code in `packages/*`. Use declared `workspace:*` dependencies and public package exports. Core stays independent of browser and desktop APIs. The UI is shared. Desktop consumes the built web package.
- Use the pnpm version pinned in the root manifest. Run `pnpm install --frozen-lockfile` and `pnpm install:browser` on a new checkout. Update the lockfile with pnpm when changing dependencies. Never commit local profiles, briefs, secrets or generated output.

## Prove the change

- Reproduce bugs before fixing them. Cover changed behavior with a focused assertion. Keep core tests deterministic. For user flows, exercise both clients in `packages/quality` with temporary data. Never send real messages or submit real applications from a test.
- Run `pnpm test` during iteration. Use `pnpm format` for safe automated fixes and review the resulting diff. Run `pnpm check` before pushing. It includes both clients. For dependency or CI changes also check a fresh frozen install and `pnpm audit --audit-level=high`.
- Inspect the staged diff and run `git diff --cached --check`. Do not skip hooks, weaken assertions, disable checks or edit unrelated files to get a pass. Fix the cause or report the failing command.
- Push a topic branch. Check the GitHub Actions run for that commit before integrating it. Keep main aligned with a tested revision. A commit that changes during review needs a new run.
- Report what changed, the evidence, and any remaining limitations. Distinguish a tested build from a deployment.
