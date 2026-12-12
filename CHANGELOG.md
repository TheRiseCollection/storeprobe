# Changelog

## 0.3.0

- 50 rules, up from 41, and a fifth group, `store`.
- `pages-app-ads-txt` (error) and `pages-developer-url` (warn), with `--developer-url`: the developer site must serve an app-ads.txt that lists your AdMob publisher as `google.com, pub-XXXX, DIRECT, f08c47fec0942fa0`, and not redirect to another host. Skipped when the project has no AdMob app ID.
- `metadata-ios-keyword-repeat`, `metadata-ios-keyword-plural` and `metadata-ios-keyword-unused` (all warn) on fastlane iOS keywords.txt.
- The opt-in `store` group, run with `--asc-key`, `--asc-key-id` and `--asc-issuer`: `store-sub-terms`, `store-sub-review-shot`, `store-version-bump` and `store-whats-new`. It reads App Store Connect with GET requests only, signed with an ES256 token made by node:crypto, and adds no dependency.
- `--bundle-id`, and `--play-key` (accepted; Google Play checks wait on a read-only way to read tracks).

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
