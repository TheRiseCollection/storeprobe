# storeprobe

storeprobe checks an iOS or Android app against App Store and Google Play rules before you submit it.
Most checkers only read your code. storeprobe reads it too, then opens the web layer of Capacitor, WebView and web game builds in a mobile browser and watches what happens.

## Install and run

You need Node 22 or newer. storeprobe is not on npm yet, so run it from a clone for now:

```
git clone https://github.com/TheRiseCollection/storeprobe
cd storeprobe && npm install && npm run build
node dist/cli.js check ../my-app
```

Once it is published, the same check is:

```
npx storeprobe check ./my-app
```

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

| Group | Runs when | What it looks at |
| --- | --- | --- |
| static | the path is a folder | Info.plist, project.pbxproj, PrivacyInfo.xcprivacy, Podfile, Package.swift, AndroidManifest.xml, Gradle files, package.json and your own source |
| artifact | the path is an .ipa, .aab or .apk | every file in the archive, unzipped in memory. Nothing is installed. |
| pages | you pass a page URL | your privacy policy, support and account deletion pages, loaded in Chromium |
| runtime | the path, or its www/, dist/ or build/, has an index.html | your web build, served on localhost and opened as an iPhone 15 and a Pixel 7. Nothing is clicked, so every request it sees happened before consent. |

Options:

```
--checks <list>        groups to run, comma separated: static,artifact,pages,runtime
--format <fmt>         text (default), json, sarif or junit
--fail-on <level>      error (default), warn or never
--config <file>        config file (default: ./storeprobe.config.json if there is one)
--target-sdk <n>       lowest targetSdk Google Play accepts (default 36)
--web <dir>            web build to open for the runtime checks, if it is not found by itself
--privacy-url <url>    privacy policy page to check
--support-url <url>    support page to check
--deletion-url <url>   account deletion page to check
```

Exit codes: 0 when nothing is found at or above `--fail-on`, 1 when something is, 2 for bad usage, a bad config or a check that could not run.

## Use it in your CI

storeprobe is one command with a plain exit code, so it fits any pipeline. On GitHub, use the action:

```yaml
      - uses: actions/checkout@v4
      - uses: TheRiseCollection/storeprobe@main
        with:
          path: .
          format: sarif
          upload-sarif: true
```

[docs/ci.md](docs/ci.md) has copy-paste setups for GitHub Actions, GitLab CI, Bitrise, Codemagic, CircleCI, Jenkins and Fastlane.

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

## Output

A Capacitor app that uses the camera and AdMob but never told Apple why. The output is trimmed to three of its seven findings:

```
$ npx storeprobe check my-app
storeprobe 0.1.0 checked my-app

error  ios-usage-string  my-app/ios/App/App/ScanView.swift:9
       AVCaptureDevice is used but NSCameraUsageDescription is missing from Info.plist
       fix: Add the key to Info.plist with one plain sentence on why the app needs it, for example "Scan receipts with the camera."
       see: Apple 5.1.1, https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage

error  ios-required-reason  my-app/ios/App/App/ScanView.swift:10
       uses a required-reason API but the privacy manifest does not declare NSPrivacyAccessedAPICategoryUserDefaults
       fix: Add the category with an approved reason code under NSPrivacyAccessedAPITypes in PrivacyInfo.xcprivacy.
       see: Apple ITMS-91053, https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api

warn   ios-att-string  my-app/ios/App/Podfile:3
       an ads SDK is present but NSUserTrackingUsageDescription is missing
       fix: Add NSUserTrackingUsageDescription and show the ATT prompt before personalized ads. Without it, serve non-personalized ads only.
       see: Apple 5.1.2, https://developer.apple.com/documentation/apptrackingtransparency

4 error(s), 3 warning(s)
```

`--format json` prints the same findings as one JSON object with `errors` and `warnings` counts. `--format sarif` prints SARIF 2.1.0 for GitHub code scanning. `--format junit` prints JUnit XML for CI systems that show test results: errors are failures and warnings are skipped tests.

## Rules

| Rule | Group | Severity | Store | Checks | Reference |
| --- | --- | --- | --- | --- | --- |
| `ios-usage-string` | static | error | Apple | Every permission the app asks for has a purpose string | [5.1.1](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) |
| `ios-privacy-manifest` | static | warn | Apple | The app ships a privacy manifest | [Privacy manifest](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files) |
| `ios-required-reason` | static | error | Apple | Required-reason APIs are declared in the privacy manifest | [ITMS-91053](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api) |
| `ios-att-string` | static | warn | Apple | Apps with an ads SDK can ask for tracking permission | [5.1.2](https://developer.apple.com/documentation/apptrackingtransparency) |
| `admob-app-id` | static | error | Apple and Google | The AdMob app ID is configured | [AdMob setup](https://developers.google.com/admob/ios/quick-start) |
| `ios-export-compliance` | static | warn | Apple | Export compliance is answered in Info.plist | [Export compliance](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption) |
| `android-implied-feature` | static | warn | Google | Permissions do not hide the app from devices without the hardware | [Device filtering](https://developer.android.com/guide/topics/manifest/uses-feature-element#permissions) |
| `android-ad-id` | static | error | Google | Apps with an ads SDK keep the AD_ID permission | [Advertising ID](https://support.google.com/googleplay/android-developer/answer/6048248) |
| `android-ad-id-unused` | static | warn | Google | AD_ID is only declared when something uses it | [Advertising ID](https://support.google.com/googleplay/android-developer/answer/6048248) |
| `android-target-sdk` | static | error | Google | targetSdk meets the Google Play floor | [Target API level](https://developer.android.com/google/play/requirements/target-sdk) |
| `android-ump-consent` | static | error | Google | Apps with AdMob ask for consent before loading ads | [EU user consent policy](https://developers.google.com/admob/android/privacy) |
| `artifact-test-ad-id` | artifact | error | Apple and Google | The release build has no Google sample ad IDs | [AdMob test ads](https://developers.google.com/admob/android/test-ads) |
| `artifact-admob-app-id` | artifact | error | Apple and Google | The built app carries its AdMob app ID | [AdMob setup](https://developers.google.com/admob/android/quick-start) |
| `pages-privacy-policy` | pages | error | Apple and Google | The privacy policy URL loads over HTTPS and shows a real policy | [5.1.1(i), User Data](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) |
| `pages-support-url` | pages | error | Apple | The support URL loads and shows a way to contact you | [1.5](https://developer.apple.com/app-store/review/guidelines/#developer-information) |
| `pages-account-deletion` | pages | error | Apple and Google | Apps with accounts link a working account deletion page | [Account deletion, 5.1.1(v)](https://support.google.com/googleplay/android-developer/answer/13327111) |
| `pages-redirect` | pages | warn | Apple and Google | Store page URLs do not redirect to another host | [User Data](https://support.google.com/googleplay/android-developer/answer/10144311) |
| `runtime-tracker-before-consent` | runtime | error | Apple and Google | Tracking and analytics wait for consent | [5.1.2](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing) |
| `runtime-insecure-load` | runtime | error | Apple and Google | Every request uses HTTPS | [App Transport Security](https://developer.apple.com/documentation/security/preventing-insecure-network-connections) |
| `runtime-page-error` | runtime | error | Apple and Google | The app loads without uncaught errors | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `runtime-external-checkout` | runtime | warn | Apple | Digital goods are sold with in-app purchase | [3.1.1](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase) |
| `runtime-console-error` | runtime | error | Apple and Google | Nothing logs a console error at launch | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `runtime-blank-screen` | runtime | error | Apple and Google | Something is on screen after launch | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `runtime-placeholder-text` | runtime | error | Apple and Google | No placeholder text on the first screen | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `runtime-tap-target` | runtime | warn | Apple | Buttons and links are at least 44 by 44 points | [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) |

Every finding prints the rule id, so you can look it up here or turn it off in the config file.

## Limits

- A clean run is not an approval. Apple and Google review things storeprobe cannot see: your metadata, screenshots, business model and the reviewer's own judgment.
- Playwright drives Chromium, not your native app. The runtime checks only cover what runs in a web view. Native screens, in-app purchase sheets and the ATT prompt itself are never opened.
- The runtime checks open your build without the native shell, so a call into a Capacitor plugin has nothing to answer it. If your app waits on a plugin before it draws, expect a blank-screen finding.
- Text drawn into a canvas is not read. Placeholder text and tap target checks only see HTML elements.
- Static checks match names in source files. They do not compile anything. A permission API called from inside a library in Pods or node_modules is missed, apart from the Capacitor plugins storeprobe knows about.
- The targetSdk floor moves every August. The default is 36. Pass `--target-sdk` when Google raises it, and open an issue so the default moves too.
- A Google test ad ID is flagged wherever it appears in the build, even behind a debug flag. If the string ships, it counts.
- Archives over 4 GB (zip64) are not supported.

## Contributing

Bug reports and pull requests are welcome. A good bug report has the command you ran, the output, and what you expected.

To add a rule:

1. Add it to `src/rules.ts` with an id, severity, store, guideline, link to the Apple or Google page, and a one-line fix.
2. Add the check under `src/checks/`.
3. Add one fixture that passes and one that fails under `test/fixtures/`, and a test in `test/`.
4. Run `npm test`. It builds the TypeScript and runs every test with headless Chromium.

Please keep the dependency list short. Today it is Playwright and nothing else at runtime.

## License

MIT. See [LICENSE](LICENSE).
