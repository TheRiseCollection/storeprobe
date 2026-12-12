# Config and flags

## Flags

The path can be a project folder, a web build folder, or a built `.ipa`, `.aab` or `.apk`. storeprobe runs every check group that fits the path. Use `--checks` to pick groups yourself:

```
npx storeprobe check ./my-app --checks static
npx storeprobe check build/app-release.aab
npx storeprobe check ./my-app --privacy-url https://example.com/privacy \
  --support-url https://example.com/support --deletion-url https://example.com/delete-account
```

The pages and runtime groups drive headless Chromium through Playwright. Install the browser once:

```
npx playwright install chromium
```

Options:

```
--checks <list>        groups to run, comma separated: static,artifact,pages,runtime,store
--format <fmt>         text (default), json, sarif or junit
--fail-on <level>      error (default), warn or never
--config <file>        config file (default: ./storeprobe.config.json if there is one)
--target-sdk <n>       lowest targetSdk Google Play accepts (default 36)
--bundle-id <id>       app to look up for the store group (default: read from the project)
--asc-key <file>       App Store Connect API key (.p8). Needs --asc-key-id and --asc-issuer, and runs the store group
--asc-key-id <id>      key ID of the API key
--asc-issuer <id>      issuer ID, shown above the keys in App Store Connect, Users and Access, Integrations
--play-key <file>      Google Play service account JSON: runs the Play half of the store group (opens an edit, reads, deletes it)
--package-name <id>    app to look up on Google Play (default: applicationId in the project)
--web <dir>            web build to open for the runtime checks, if it is not found by itself
--privacy-url <url>    privacy policy page to check
--support-url <url>    support page to check
--deletion-url <url>   account deletion page to check
--developer-url <url>  developer website from the store listing: no redirect to another host, and its
                       /app-ads.txt lists the AdMob publisher found in the project (skipped without an AdMob ID)
```

Exit codes: 0 when nothing is found at or above `--fail-on`, 1 when something is, 2 for bad usage, a bad config or a check that could not run.

## Output formats

`--format json` prints the findings as one JSON object with `errors` and `warnings` counts. `--format sarif` prints SARIF 2.1.0 for GitHub code scanning. `--format junit` prints JUnit XML for CI systems that show test results: errors are failures and warnings are skipped tests.

## Config file

Keep your settings in `storeprobe.config.json` next to where you run it, so every pipeline stays one line. Flags on the command line win over the file.

```json
{
  "fail-on": "warn",
  "privacy-url": "https://example.com/privacy",
  "support-url": "https://example.com/support",
  "rules": {
    "ios-export-compliance": "off",
    "runtime-tap-target": "error"
  }
}
```

Set a rule to `off`, `warn` or `error` under `rules`, using the ids in [rules.md](rules.md).
