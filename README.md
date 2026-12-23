# Eridanus

Exploration-first mini web game inspired by 魔塔, focused on handcrafted maze exploration, story/quests/treasure, and fast deterministic combat.

## Development

Requires [Bun](https://bun.sh).

```sh
bun install
dvc pull # images and sounds, see below
bun run dev
```

## Game assets

`public/assets/` (sprites, portraits, sound effects) is tracked with [DVC](https://dvc.org), not Git: Git holds the pointer `public/assets.dvc`, and the files live in the Google Drive folder named in `.dvc/config`. Install DVC once with [uv](https://docs.astral.sh/uv/): `uv tool install dvc==3.67.1 --with dvc-gdrive==3.0.1 --with pyOpenSSL==24.2.1`; the first `dvc pull` or `dvc push` opens a Google sign-in for an account that can open the folder. To sign in through your own OAuth client instead of DVC's, set `gdrive_client_id` and `gdrive_client_secret` in `.dvc/config.local`, which Git ignores.

After pulling or switching branches, run `dvc pull` before you touch an asset: Git updates the pointer, not the files, and `dvc add` on a stale folder would roll other assets back.

After adding or changing an asset:

```sh
dvc add public/assets
dvc push                # before pushing the commit, or CI cannot find the files
git commit              # includes public/assets.dvc
```

CI and the Cloudflare build have no Google sign-in. They read the folder as a service account that has Viewer access to it, whose JSON key is the `GDRIVE_CREDENTIALS_DATA` secret in both places: the GitHub repository's Actions secrets, and the Cloudflare Worker's build variables and secrets. `scripts/restore-assets.sh` does the pull and runs before every `bun run build`, so a build without the assets, or with files that no longer match the pointer, fails instead of deploying the wrong art.

Pull requests from forks and Dependabot get no secret and use the asset cache that CI on `main` saves. GitHub drops a cache that goes unused for seven days; if such a pull request then fails on missing assets, run the CI workflow on `main` (Actions → CI → Run workflow) and rerun its checks.

## Quality gates

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test:unit
bun run test:unit:coverage # writes coverage/lcov.info
bun run test:e2e
bun run build
```

## Deployment

Pushes to `main` deploy the normal CI-built `dist/` artifact to GitHub Pages (https://cwchanap.github.io/Eridanus/) after all CI jobs pass. The Pages source is GitHub Actions; the quality gates above remain authoritative for every change.

### Cloudflare Workers

`wrangler.jsonc` serves `dist/` as Workers static assets under the Worker name `eridanus`. The Worker is deployed by Cloudflare's own Git integration ([Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)), configured in the dashboard rather than GitHub Actions, so no Cloudflare secrets live in this repo.

One-time setup in the Cloudflare dashboard:

1. Workers & Pages → Create application → GitHub, and pick this repository. Name the Worker `eridanus`; it must match `name` in `wrangler.jsonc` or the build fails.
2. Git branch `main`, build command `bun run build`, deploy command `npx wrangler deploy` (the default).
3. Under the Worker's Settings → Build → Build variables, set `BUN_VERSION` to `1.4.2` to match the version pinned in `package.json`; Cloudflare's default is older.
4. In the same place, add the secret `GDRIVE_CREDENTIALS_DATA` (see "Game assets"), for production and again for Preview builds, which keep their own list. Each branch's Preview copies that list when it is first created, so a later change does not reach it: set the secret on that Preview, or delete the Git branch and push it again (deleting only the Preview keeps the old copy).

Cloudflare builds and deploys on every push to `main` and only runs the build command, so typecheck, lint, and tests stay GitHub CI gates that do not block the Cloudflare deploy. Saves live in each host's own `localStorage`, so progress does not carry between the Pages and Worker URLs.

Other branches get a Preview when Settings → Build → Branch control → Enable Preview Builds is on. That build runs `npx wrangler preview` (the default Preview command), which needs Wrangler 4.135.0 or later; Workers Builds uses the Wrangler version in `package.json`, so `wrangler` is a pinned devDependency and the empty `previews` block in `wrangler.jsonc` is where Preview-only settings would go. Untick Enable Preview Builds if PR branches should not build on Cloudflare at all.

To deploy from a local checkout instead, run `bun run build` then `bunx wrangler deploy` after `bunx wrangler login`.

## Architecture

- Pure TypeScript owns durable gameplay rules and save state.
- Phaser renders one reusable authored-map scene and forwards input.
- A framework-free DOM overlay renders HUD, interaction copy, combat controls, and save recovery.
- Content is authored as closed typed entities plus compact ASCII map rows.
