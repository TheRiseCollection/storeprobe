# Running storeprobe in CI

storeprobe is one command, so it fits in any pipeline you already have:

```sh
npx storeprobe check .
```

It needs Node 22 or newer. The exit code is what your CI reads:

- `0`: nothing at or above `--fail-on`
- `1`: something at or above `--fail-on`
- `2`: bad usage, bad config, nothing to check in the folder, or the check itself failed

`--fail-on` takes `error` (the default), `warn` or `never`.

`--format` takes `text` (the default), `json`, `sarif` or `junit`. The report goes to stdout, so redirect it to a file when your CI wants one. In JUnit, errors are failures and warnings are skipped tests. The recipes below use JUnit wherever the CI can show it.

## Pages and runtime checks

The pages checks (`--privacy-url`, `--support-url`, `--deletion-url`) and the runtime checks (`--web`) load pages in headless Chromium. Static checks on a project folder or an .ipa, .aab or .apk do not.

If you use them, add storeprobe to your dev dependencies and install Chromium before the check:

```sh
npm install --save-dev storeprobe
npx playwright install --with-deps chromium
```

The GitHub Action does this for you when it sees those options.

## Config file

Put your settings in `storeprobe.config.json` in the folder you run from, and every recipe below stays one line. Any flag name works as a key. Flags on the command line win over the file.

```json
{
  "fail-on": "warn",
  "privacy-url": "https://example.com/privacy",
  "rules": {
    "android-ad-id-unused": "off"
  }
}
```

A rule can be `"off"`, `"warn"` or `"error"`. A relative `"web"` path is read from the config file's folder. Use `--config path/to/file.json` to point somewhere else.

## GitHub Actions

With the action. It runs on its own Node and gives your job's back after, installs Chromium only when the pages or runtime checks need it, and can send SARIF to code scanning:

```yaml
name: storeprobe
on: pull_request

jobs:
  storeprobe:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v7
      - uses: TheRiseCollection/storeprobe@main
        with:
          path: .
          format: sarif
          upload-sarif: true
```

Inputs:

| Input | Default | What it does |
|---|---|---|
| `path` | `.` | Project folder, web build folder, or an .ipa, .aab or .apk |
| `args` | empty | Extra options, split on spaces, for example `--fail-on warn --web dist` |
| `format` | `text` | `text`, `json`, `sarif` or `junit` |
| `upload-sarif` | `false` | Upload the report to code scanning. Needs `format: sarif` |
| `node-version` | `22` | Node version to run with |

Outputs are `report` (path to the report file) and `exit-code`. The report is also printed in the job log. Code scanning on a private repo needs GitHub Code Security turned on. Pin `@main` to a release tag or commit SHA once there is one.

Without the action, with plain npx:

```yaml
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npx storeprobe check .
```

## GitLab CI

`.gitlab-ci.yml`. The JUnit report shows up in the merge request and the pipeline's Tests tab.

```yaml
storeprobe:
  image: node:22
  script:
    - npx storeprobe check . --format junit > storeprobe.xml
  artifacts:
    when: always
    reports:
      junit: storeprobe.xml
```

## Bitrise

`bitrise.yml`. The report goes to the Tests tab.

```yaml
workflows:
  storeprobe:
    steps:
    - script@1:
        title: storeprobe
        inputs:
        - content: npx storeprobe check . --format junit > "$BITRISE_DEPLOY_DIR/storeprobe.xml"
    - custom-test-results-export@2:
        is_always_run: true
        inputs:
        - test_name: storeprobe
        - base_path: $BITRISE_DEPLOY_DIR/storeprobe.xml
        - search_pattern: "*"
    - deploy-to-bitrise-io@3:
        is_always_run: true
```

Check that your stack has Node 22 or newer with `node --version`.

## Codemagic

`codemagic.yaml`. The report shows in the build overview.

```yaml
workflows:
  storeprobe:
    name: storeprobe
    instance_type: mac_mini_m2
    environment:
      node: lts
    scripts:
      - name: storeprobe
        script: npx storeprobe check . --format junit > storeprobe.xml
        test_report: storeprobe.xml
```

To add it to an existing workflow, copy only the script entry.

## CircleCI

`.circleci/config.yml`. `store_test_results` runs even when the check fails, so the report always reaches the Tests tab.

```yaml
version: 2.1

jobs:
  storeprobe:
    docker:
      - image: cimg/node:lts
    steps:
      - checkout
      - run: mkdir -p reports && npx storeprobe check . --format junit > reports/storeprobe.xml
      - store_test_results:
          path: reports

workflows:
  check:
    jobs:
      - storeprobe
```

## Jenkins

`Jenkinsfile`. The agent needs Node 22 or newer.

```groovy
pipeline {
    agent any
    stages {
        stage('storeprobe') {
            steps {
                sh 'npx storeprobe check . --format junit > storeprobe.xml'
            }
        }
    }
    post {
        always {
            junit 'storeprobe.xml'
        }
    }
}
```

## Fastlane

Fastfile code runs inside the `fastlane` folder, so the project root is `..`. `sh` raises on a non-zero exit, so the lane stops before anything is uploaded.

```ruby
lane :storeprobe do
  sh("npx storeprobe check ..")
end

lane :release do
  storeprobe
  build_app(scheme: "MyApp", output_directory: "build", output_name: "MyApp")
  sh("npx storeprobe check ../build/MyApp.ipa")
  upload_to_app_store
end
```

The second check looks inside the built .ipa, which catches things the source folder cannot show.

## npm script

In `package.json`, after `npm install --save-dev storeprobe`:

```json
{
  "scripts": {
    "storeprobe": "storeprobe check ."
  }
}
```

Run it with `npm run storeprobe`.

## Pre-commit hook

A plain git hook. Save it as `.git/hooks/pre-commit` and run `chmod +x .git/hooks/pre-commit`:

```sh
#!/bin/sh
exec npx storeprobe check .
```

Or with the [pre-commit](https://pre-commit.com) framework, in `.pre-commit-config.yaml`:

```yaml
repos:
  - repo: local
    hooks:
      - id: storeprobe
        name: storeprobe
        entry: npx storeprobe check .
        language: system
        pass_filenames: false
```

Static checks take well under a second. Leave the pages and runtime checks to CI so commits stay fast.
