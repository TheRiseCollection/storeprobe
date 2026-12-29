# Releasing

A release is a pushed tag. Nothing is stored: npm trusts the workflow itself (trusted publishing, OIDC), so there is no npm token in the repo.

1. Set `version` in package.json, merge it to main.
2. `git tag v0.1.1 && git push origin v0.1.1`

[release.yml](../.github/workflows/release.yml) then checks the tag matches package.json, builds, packs and tests in one job, and runs `npm publish --provenance` on that package in a second job that installs nothing. For a tag without a dash (not `v1.0.0-rc.1`) it also moves the major tag, `v0` for `v0.x.y`, which is what `uses: TheRiseCollection/storeprobe@v0` follows.

## One-time setup

Trusted publishing can only be set on a package that exists, so the first publish is manual:

1. From a clone, `npm login`, then `npm publish --access public`.
2. On npmjs.com open the package, Settings, Trusted publishing, and choose GitHub Actions.
3. Fill in organization `TheRiseCollection`, repository `storeprobe`, workflow `release.yml`. Leave environment empty. Save.

From the next tag on, the workflow publishes by itself. Optionally, in the same settings page, set publishing access to "Require two-factor authentication and disallow tokens".
