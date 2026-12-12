<img src="assets/icon.svg" width="64" height="64" alt="storeprobe icon">


# storeprobe

storeprobe checks an iOS or Android app for the things App Review and Google Play reject apps over. Run it before you submit.

It looks at permission strings, privacy manifests, AdMob IDs, targetSdk, your privacy and support pages, and what your web build does before anyone taps anything.

```
npx storeprobe check ./my-app
```

You can point it at a project folder, a web build, or an .ipa, .aab or .apk. The web checks need Chromium once: `npx playwright install chromium`.

A finding looks like this:

```
error  ios-usage-string  ScanView.swift:9
       AVCaptureDevice is used but NSCameraUsageDescription is missing from Info.plist
       fix: Add the key to Info.plist with one plain sentence on why the app needs it
       see: Apple 5.1.1
```

There are 50 rules so far. [docs/rules.md](docs/rules.md) lists them all, each with a link to the Apple or Google rule behind it.

For CI there's a GitHub Action (`uses: TheRiseCollection/storeprobe@main`). [docs/ci.md](docs/ci.md) has setups for GitLab, Bitrise, Codemagic, CircleCI, Jenkins and Fastlane. Flags, output formats and the config file are in [docs/config.md](docs/config.md).

More commands and checks:

- `storeprobe init` writes a starter config and, if you have a .github folder, a workflow. It never overwrites a file without `--force`.
- `--baseline storeprobe-baseline.json` ignores findings already in the file, so you fail only on new ones. `--update-baseline` writes it. Findings match by rule and file, not line.
- `storeprobe explain <rule-id>` prints what a rule checks, why, the fix and the guideline link.
- If a fastlane metadata folder exists, text lengths and screenshot sizes are checked against the store limits.
- `--developer-url https://example.com` checks your developer website does not redirect elsewhere and that its /app-ads.txt lists the AdMob publisher found in the project.
- Keyword checks on fastlane iOS metadata: repeats of the name or subtitle, singular and plural both listed, and a keywords.txt well under 100 characters.
- `--asc-key AuthKey_XXXX.p8 --asc-key-id XXXX --asc-issuer <issuer id>` adds the opt-in store group: it reads your app from App Store Connect (GET requests only) and checks subscription terms and review screenshots, the version bump and What's New. Add `--bundle-id` if the project does not say which app it is.
- Releases are pushed `v*` tags. [docs/releasing.md](docs/releasing.md) has the one-time npm setup.

MIT licensed.
