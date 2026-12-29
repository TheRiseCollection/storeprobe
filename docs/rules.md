# Rules

storeprobe has 52 rules in 5 groups. Every finding prints its rule id, so you can look it up here or turn it off in the config file ([config.md](config.md)).

## Groups

| Group | Runs when | What it looks at |
| --- | --- | --- |
| static | the path is a folder | Info.plist, project.pbxproj, PrivacyInfo.xcprivacy, Podfile, Package.swift, AndroidManifest.xml, Gradle files, package.json and your own source |
| artifact | the path is an .ipa, .aab or .apk | every file in the archive, unzipped in memory. Nothing is installed. |
| pages | you pass a page URL | your privacy policy, support and account deletion pages, loaded in Chromium. `--developer-url` also fetches your app-ads.txt. |
| runtime | the path, or its www/, dist/ or build/, has an index.html | your web build, served on localhost and opened as an iPhone 15 and a Pixel 7. Nothing is clicked, so every request it sees happened before consent. |
| store | you pass `--asc-key`, `--asc-key-id` and `--asc-issuer`, or `--play-key` | your app as App Store Connect has it (versions, What's New, subscriptions, the description and the EULA) and as Google Play has it (production track and release notes). Read-only. |

## Rule list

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
| `android-target-sdk-unread` | static | warn | Google | targetSdk is a number storeprobe can read, not a name such as `flutter.targetSdkVersion` | [Target API level](https://developer.android.com/google/play/requirements/target-sdk) |
| `android-ump-consent` | static | error | Google | Apps with AdMob ask for consent before loading ads | [EU user consent policy](https://developers.google.com/admob/android/privacy) |
| `metadata-ios-length` | static | error | Apple | fastlane iOS metadata fits the App Store Connect limits | [Field limits](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| `metadata-play-length` | static | error | Google | fastlane Play metadata fits the Google Play limits | [Store listing limits](https://support.google.com/googleplay/android-developer/answer/9859152) |
| `metadata-ios-screenshot-size` | static | warn | Apple | fastlane iOS screenshots have a size App Store Connect accepts | [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) |
| `metadata-play-screenshot-size` | static | warn | Google | fastlane Play screenshots have a size Google Play accepts | [Preview assets](https://support.google.com/googleplay/android-developer/answer/9866151) |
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
| `ios-siwa` | static | warn | Apple | Apps with social login also offer Sign in with Apple | [4.8](https://developer.apple.com/app-store/review/guidelines/#login-services) |
| `ios-account-deletion` | static | warn | Apple | Apps with sign-up let the user delete the account in the app | [5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) |
| `ios-att-call` | static | warn | Apple | NSUserTrackingUsageDescription goes with a tracking prompt | [5.1.2](https://developer.apple.com/documentation/apptrackingtransparency/attrackingmanager/requesttrackingauthorization(completionhandler:)) |
| `ios-background-modes` | static | warn | Apple | Background modes are backed by code that uses them | [2.5.4](https://developer.apple.com/app-store/review/guidelines/#software-requirements) |
| `ios-ats-arbitrary-loads` | static | warn | Apple | App Transport Security is not switched off | [App Transport Security](https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowsarbitraryloads) |
| `dev-server-url` | static | error | Apple and Google | The app config does not point at a local or staging server | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `android-exported` | static | error | Google | Components with an intent filter say if they are exported | [Android 12 exported](https://developer.android.com/about/versions/12/behavior-changes-12#exported) |
| `android-cleartext` | static | warn | Google | Cleartext HTTP traffic stays off | [Network security config](https://developer.android.com/privacy-and-security/security-config) |
| `android-restricted-permission` | static | warn | Google | Restricted permissions need a Play Console declaration | [Sensitive permissions](https://support.google.com/googleplay/android-developer/answer/9888170) |
| `android-fgs-type` | static | error | Google | Foreground services declare a type | [Foreground service types](https://developer.android.com/about/versions/14/changes/fgs-types-required) |
| `android-debuggable` | static | error | Google | The release build is not debuggable | [Release build](https://developer.android.com/guide/topics/manifest/application-element#debug) |
| `artifact-16kb-page` | artifact | error | Google | Native libraries support 16 KB memory pages | [16 KB page size](https://developer.android.com/guide/practices/page-sizes) |
| `pages-app-ads-txt` | pages | error | Apple and Google | The developer site serves an app-ads.txt that lists your AdMob publisher | [app-ads.txt](https://support.google.com/admob/answer/9363762) |
| `pages-app-ads-txt-cert` | pages | warn | Apple and Google | The app-ads.txt line for your AdMob publisher carries Google's certification id | [app-ads.txt](https://support.google.com/admob/answer/9363762) |
| `pages-developer-url` | pages | warn | Apple and Google | The developer URL does not redirect to another host | [app-ads.txt](https://support.google.com/admob/answer/9363762) |
| `metadata-ios-keyword-repeat` | static | warn | Apple | Keywords do not repeat words from the app name or subtitle | [Keywords](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| `metadata-ios-keyword-plural` | static | warn | Apple | Keywords list a word once, not as both singular and plural | [Keywords](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| `metadata-ios-keyword-unused` | static | warn | Apple | Keywords use most of the 100 characters | [Keywords](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| `store-sub-terms` | store | error | Apple | Apps with auto-renewing subscriptions link Terms of Use or a custom EULA | [3.1.2(c)](https://developer.apple.com/app-store/review/guidelines/#subscriptions) |
| `store-sub-review-shot` | store | error | Apple | Every subscription has a review screenshot | [2.1(b)](https://developer.apple.com/app-store/review/guidelines/#app-completeness) |
| `store-version-bump` | store | error | Apple and Google | The version is above the live App Store version, and the versionCode above the Google Play production track | [Version number](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| `store-whats-new` | store | warn | Apple and Google | What's New is filled in for every locale | [Version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |

## Limits

- A clean run is not an approval. Apple and Google review things storeprobe cannot see: your metadata, screenshots, business model and the reviewer's own judgment.
- Playwright drives Chromium, not your native app. The runtime checks only cover what runs in a web view. Native screens, in-app purchase sheets and the ATT prompt itself are never opened.
- The runtime checks open your build without the native shell, so a call into a Capacitor plugin has nothing to answer it. If your app waits on a plugin before it draws, expect a blank-screen finding.
- Text drawn into a canvas is not read. Placeholder text and tap target checks only see HTML elements.
- Static checks match names in source files. They do not compile anything. A permission API called from inside a library in Pods or node_modules is missed, apart from the Capacitor plugins storeprobe knows about.
- The targetSdk floor moves every August. The default is 36. Pass `--target-sdk` when Google raises it, and open an issue so the default moves too.
- A Google test ad ID is flagged wherever it appears in the build, even behind a debug flag. If the string ships, it counts.
- Archives over 4 GB (zip64) are not supported.
- The Google Play Developer API reads tracks and listings only inside an edit. With `--play-key`, storeprobe sends exactly three requests that are not GET: the token request, opening an edit, and deleting that edit, which happens even when a check fails. It never saves an edit, so nothing in Play Console changes. The service account needs access to the app in Play Console, Users and permissions.
- The Play half of `store-version-bump` compares with the production track only, and reads a literal versionCode from build.gradle. `store-whats-new` reads the production release with the highest versionCode and the languages of the store listing. A production track with no release is skipped with a note.
- `pages-app-ads-txt` is an error only when there is no DIRECT line for your publisher. A DIRECT line without Google's certification id, or with another one, is `pages-app-ads-txt-cert`, a warning, because the IAB spec makes that field optional.
- `pages-app-ads-txt` compares the AdMob publisher in Info.plist and AndroidManifest.xml with the file on the exact host of `--developer-url`. It follows redirects, but Google's crawler only follows them within the same root domain.
- The keyword rules use English plural endings (s, es, ies). Other languages are checked for repeats and length only.

## Adding a rule

Bug reports and pull requests are welcome. A good bug report has the command you ran, the output, and what you expected.

To add a rule:

1. Add it to `src/rules.ts` with an id, severity, store, guideline, link to the Apple or Google page, and a one-line fix.
2. Add the check under `src/checks/`.
3. Add one fixture that passes and one that fails under `test/fixtures/`, and a test in `test/`.
4. Run `npm test`. It builds the TypeScript and runs every test with headless Chromium.

Please keep the dependency list short. Today it is Playwright and nothing else at runtime.
