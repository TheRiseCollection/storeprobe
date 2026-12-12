<img src="https://raw.githubusercontent.com/TheRiseCollection/storeprobe/main/assets/social-preview.png" alt="storeprobe: check an app against App Store and Google Play rules before you submit it">

# storeprobe

**App Review takes days to tell you what storeprobe tells you in seconds.**

You submit. You wait. Three days later: *"Guideline 5.1.1. Your app accesses the camera but the purpose string is missing."* One line in Info.plist, and now you wait again.

storeprobe checks first.

```
npx storeprobe check ./my-app
```

Point it at a project folder, a web build, or an .ipa, .aab or .apk. It checks permission strings, privacy manifests, AdMob IDs, targetSdk, your privacy and support pages, and what your web build does before anyone taps anything. Each finding says what's wrong, how to fix it and which rule it breaks:

```
error  ios-usage-string  ScanView.swift:9
       AVCaptureDevice is used but NSCameraUsageDescription is missing from Info.plist
       fix: Add the key to Info.plist with one plain sentence on why the app needs it
       see: Apple 5.1.1
```

51 rules so far. [docs/rules.md](docs/rules.md) lists every one, with a link to the Apple or Google rule behind it.

## Put it in CI

There's a GitHub Action: `uses: TheRiseCollection/storeprobe@main`. [docs/ci.md](docs/ci.md) has setups for GitLab, Bitrise, Codemagic, CircleCI, Jenkins and Fastlane. It exits non-zero on errors, so a bad build never makes it to the store.

## Old app, lots of findings?

- `--baseline storeprobe-baseline.json` ignores what's already there, so you only fail on new problems. `--update-baseline` writes the file.
- `storeprobe explain <rule-id>` says what a rule checks, why, and how to fix it.
- `storeprobe init` writes a starter config, and a workflow if you have a .github folder. It never overwrites a file without `--force`.
- With a fastlane metadata folder, text lengths and screenshot sizes are checked against the store limits too.
- `--developer-url https://example.com` checks your developer site does not redirect elsewhere and that its /app-ads.txt lists your AdMob publisher.
- `--asc-key AuthKey_XXXX.p8 --asc-key-id XXXX --asc-issuer <issuer id>` adds the opt-in store group: it reads your app from App Store Connect (GET requests only) and checks subscription terms and review screenshots, the version bump and What's New. Add `--bundle-id` if the project does not say which app it is.
- `--play-key service-account.json` adds the Google Play half of the same group: the versionCode must be above the production track's, and the release notes filled in for every listing language. `--package-name` overrides the applicationId from the project. storeprobe opens an edit to read, then always deletes it. It never saves one.

Flags, output formats and the config file are in [docs/config.md](docs/config.md). Releases are pushed `v*` tags, see [docs/releasing.md](docs/releasing.md).

The web checks need a browser once: `npx playwright install chromium`.

Built by [THE RISE COLLECTION](https://www.therisecollection.co/portfolio/storeprobe). MIT licensed.
