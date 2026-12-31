# Changelog

## Unreleased

- `android-target-sdk` reads `targetSdk { version = release(36) }` and `targetSdkVersion "android-36"`. A number that was too low in either form used to pass without a word.

## 0.4.0

- A folder with nothing to check (no iOS or Android project, fastlane metadata or web build) exits 2. It used to say "no problems found".
- An Android project whose manifest is not under `src/main` is checked. It used to be skipped.
- `android-target-sdk-unread` (warn): targetSdk is a name, such as Flutter's `flutter.targetSdkVersion`, so it was not checked. A number in `variables.gradle` or `libs.versions.toml` is read. 52 rules, up from 51.
- The text report ends with the groups that ran and the ones that were skipped.
- `--version`.
- The GitHub Action installs Chromium for a web build in `build/` or at the root too, and gives your job its own Node version back.

## 0.3.1

- README banner loads from an absolute URL, so it shows on the npm page too.

## 0.3.0

- 51 rules, up from 41, and a fifth group, `store`.
- `pages-app-ads-txt` (error) and `pages-developer-url` (warn), with `--developer-url`: the developer site must serve an app-ads.txt that lists your AdMob publisher as `google.com, pub-XXXX, DIRECT, f08c47fec0942fa0`, and not redirect to another host. Skipped when the project has no AdMob app ID.
- `pages-app-ads-txt-cert` (warn): a DIRECT line for your publisher without Google's certification id, or with another one, is a warning, not an error, because the IAB spec makes the field optional. A missing file or no matching publisher is still an error.
- `metadata-ios-keyword-repeat`, `metadata-ios-keyword-plural` and `metadata-ios-keyword-unused` (all warn) on fastlane iOS keywords.txt.
- The opt-in `store` group, run with `--asc-key`, `--asc-key-id` and `--asc-issuer`: `store-sub-terms`, `store-sub-review-shot`, `store-version-bump` and `store-whats-new`. It reads App Store Connect with GET requests only, signed with an ES256 token made by node:crypto, and adds no dependency.
- `--bundle-id`.
- Google Play in the store group, with `--play-key <service-account.json>` and `--package-name` (default: the project's applicationId). The service account signs an RS256 token with node:crypto, no new dependency. `store-version-bump` also checks the versionCode against the production track, and `store-whats-new` the production release notes for every listing language. The Play API reads only inside an edit, so storeprobe sends exactly three requests that are not GET (token, open an edit, delete it), always deletes the edit, and never saves one.
- The `store-whats-new` fix text no longer mentions fastlane.

## 0.2.0

- 41 rules, up from 25.
- `storeprobe init` writes a starter config and, if there is a .github folder, a workflow.
- `--baseline` and `--update-baseline` let you adopt storeprobe on an old app and fail only on new findings.
- `storeprobe explain <rule-id>` shows what a rule checks, why, and how to fix it.
- Store listing checks: fastlane metadata text lengths and screenshot sizes.
- A release workflow that publishes to npm from a version tag.

## 0.1.0

- First release: 25 rules for iOS and Android projects, built apps, store pages and web builds.
- Text, JSON, SARIF and JUnit output, a config file, and a GitHub Action.
