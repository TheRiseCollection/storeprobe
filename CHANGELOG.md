# Changelog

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
