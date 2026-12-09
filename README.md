# storeprobe

Get rejected by storeprobe, not by App Review.

It checks your iOS or Android app against App Store and Google Play rules before you submit, so the angry email arrives while you are still at your desk.

## Quick start

Needs Node 22+. Not on npm yet, so run it from a clone:

```
git clone https://github.com/TheRiseCollection/storeprobe
cd storeprobe && npm install && npm run build
node dist/cli.js check ../my-app
```

Point it at a project folder, a web build, or a built `.ipa`, `.aab` or `.apk`. (Web checks use Chromium: `npx playwright install chromium`.)

## What it looks like

```
$ node dist/cli.js check my-app
error  ios-usage-string  my-app/ios/App/App/ScanView.swift:9
       AVCaptureDevice is used but NSCameraUsageDescription is missing from Info.plist
       fix: Add the key to Info.plist with one plain sentence on why the app needs it
       see: Apple 5.1.1

...
4 error(s), 3 warning(s)
```

## What it catches

- Camera, location or mic use with no reason string for the reviewer
- A missing privacy manifest, or one that skips the APIs you use
- AdMob IDs that are missing, or still Google's sample ones
- Trackers firing before the user said yes
- Android targetSdk too old, and permissions that quietly hide your app from devices
- Privacy, support and account deletion pages that 404 or redirect
- Blank screens, crashes, http loads and placeholder text on launch
- Digital goods sold outside in-app purchase

All 25 rules, and what it can't see: [docs/rules.md](docs/rules.md).

## In CI

```yaml
- uses: actions/checkout@v4
- uses: TheRiseCollection/storeprobe@main
  with:
    path: .
```

GitLab, Bitrise, Codemagic, CircleCI, Jenkins and Fastlane live in [docs/ci.md](docs/ci.md).

## Config

Flags, formats (text, JSON, SARIF, JUnit) and `storeprobe.config.json`: [docs/config.md](docs/config.md).

## License

MIT. See [LICENSE](LICENSE).
