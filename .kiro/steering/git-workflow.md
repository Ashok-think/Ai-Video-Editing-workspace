# Git workflow for this repository

- The owner asked for changes to be committed and pushed **directly to `main`**. Do not open pull requests unless asked.
- Run `pnpm typecheck` and `pnpm test` (and the browser e2e tests when the UI changed) before pushing, because there is no PR review step.
- GitHub Actions minutes are limited. CI runs on Linux only for pushes to `main`. Windows and macOS run only when started by hand (Actions → CI → Run workflow → `all_os`). Do not start those runs or poll CI in loops; check once and report.
