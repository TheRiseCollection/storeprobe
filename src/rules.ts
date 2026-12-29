export type Severity = "error" | "warn";
export type Group = "static" | "artifact" | "pages" | "runtime" | "store";

export interface Rule {
  id: string;
  severity: Severity;
  group: Group;
  store: "Apple" | "Google" | "Apple and Google";
  guideline: string;
  url: string;
  title: string;
  fix: string;
}

export interface Finding {
  rule: Rule;
  message: string;
  file?: string;
  line?: number;
}

const APPLE_GUIDELINES = "https://developer.apple.com/app-store/review/guidelines/";

const list: Rule[] = [
  {
    id: "ios-usage-string", severity: "error", group: "static", store: "Apple", guideline: "5.1.1",
    url: `${APPLE_GUIDELINES}#data-collection-and-storage`,
    title: "Every permission the app asks for has a purpose string",
    fix: "Add the key to Info.plist with one plain sentence on why the app needs it, for example \"Scan receipts with the camera.\"",
  },
  {
    id: "ios-privacy-manifest", severity: "warn", group: "static", store: "Apple", guideline: "Privacy manifest",
    url: "https://developer.apple.com/documentation/bundleresources/privacy-manifest-files",
    title: "The app ships a privacy manifest",
    fix: "Add PrivacyInfo.xcprivacy to the app target (File > New > File, App Privacy) and list the data you collect.",
  },
  {
    id: "ios-required-reason", severity: "error", group: "static", store: "Apple", guideline: "ITMS-91053",
    url: "https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api",
    title: "Required-reason APIs are declared in the privacy manifest",
    fix: "Add the category with an approved reason code under NSPrivacyAccessedAPITypes in PrivacyInfo.xcprivacy.",
  },
  {
    id: "ios-att-string", severity: "warn", group: "static", store: "Apple", guideline: "5.1.2",
    url: "https://developer.apple.com/documentation/apptrackingtransparency",
    title: "Apps with an ads SDK can ask for tracking permission",
    fix: "Add NSUserTrackingUsageDescription and show the ATT prompt before personalized ads. Without it, serve non-personalized ads only.",
  },
  {
    id: "admob-app-id", severity: "error", group: "static", store: "Apple and Google", guideline: "AdMob setup",
    url: "https://developers.google.com/admob/ios/quick-start",
    title: "The AdMob app ID is configured",
    fix: "Add your AdMob app ID (ca-app-pub-...~...) as GADApplicationIdentifier in Info.plist, or as the com.google.android.gms.ads.APPLICATION_ID meta-data in AndroidManifest.xml.",
  },
  {
    id: "ios-export-compliance", severity: "warn", group: "static", store: "Apple", guideline: "Export compliance",
    url: "https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption",
    title: "Export compliance is answered in Info.plist",
    fix: "Set ITSAppUsesNonExemptEncryption to NO if the app only uses exempt encryption such as HTTPS. App Store Connect then stops asking on every build.",
  },
  {
    id: "android-implied-feature", severity: "warn", group: "static", store: "Google", guideline: "Device filtering",
    url: "https://developer.android.com/guide/topics/manifest/uses-feature-element#permissions",
    title: "Permissions do not hide the app from devices without the hardware",
    fix: "If the app works without the hardware, add <uses-feature android:name=\"...\" android:required=\"false\"/>.",
  },
  {
    id: "android-ad-id", severity: "error", group: "static", store: "Google", guideline: "Advertising ID",
    url: "https://support.google.com/googleplay/android-developer/answer/6048248",
    title: "Apps with an ads SDK keep the AD_ID permission",
    fix: "Delete the tools:node=\"remove\" entry for AD_ID. The ads SDK adds the permission itself.",
  },
  {
    id: "android-ad-id-unused", severity: "warn", group: "static", store: "Google", guideline: "Advertising ID",
    url: "https://support.google.com/googleplay/android-developer/answer/6048248",
    title: "AD_ID is only declared when something uses it",
    fix: "Remove the permission if nothing reads the advertising ID. If an analytics SDK does, keep it and say so in the Play Console Advertising ID form.",
  },
  {
    id: "android-target-sdk", severity: "error", group: "static", store: "Google", guideline: "Target API level",
    url: "https://developer.android.com/google/play/requirements/target-sdk",
    title: "targetSdk meets the Google Play floor",
    fix: "Raise targetSdk to the current floor and test the behavior changes for that API level. Use --target-sdk to change the floor.",
  },
  {
    id: "android-target-sdk-unread", severity: "warn", group: "static", store: "Google", guideline: "Target API level",
    url: "https://developer.android.com/google/play/requirements/target-sdk",
    title: "targetSdk is a number storeprobe can read",
    fix: "Write the number in build.gradle, or run storeprobe on the built .aab or .apk. In Flutter, flutter.targetSdkVersion follows your Flutter version.",
  },
  {
    id: "android-ump-consent", severity: "error", group: "static", store: "Google", guideline: "EU user consent policy",
    url: "https://developers.google.com/admob/android/privacy",
    title: "Apps with AdMob ask for consent before loading ads",
    fix: "Call requestConsentInfoUpdate and show the form when required, before the first ad request. Capacitor: AdMob.requestConsentInfo() then AdMob.showConsentForm().",
  },
  {
    id: "artifact-test-ad-id", severity: "error", group: "artifact", store: "Apple and Google", guideline: "AdMob test ads",
    url: "https://developers.google.com/admob/android/test-ads",
    title: "The release build has no Google sample ad IDs",
    fix: "Replace the sample IDs with your own ad unit IDs from the AdMob console and rebuild. Sample IDs fill every request and earn nothing.",
  },
  {
    id: "artifact-admob-app-id", severity: "error", group: "artifact", store: "Apple and Google", guideline: "AdMob setup",
    url: "https://developers.google.com/admob/android/quick-start",
    title: "The built app carries its AdMob app ID",
    fix: "Set GADApplicationIdentifier in Info.plist, or the com.google.android.gms.ads.APPLICATION_ID meta-data in AndroidManifest.xml, and rebuild. The SDK stops the app at launch without it.",
  },
  {
    id: "pages-privacy-policy", severity: "error", group: "pages", store: "Apple and Google", guideline: "5.1.1(i), User Data",
    url: `${APPLE_GUIDELINES}#data-collection-and-storage`,
    title: "The privacy policy URL loads over HTTPS and shows a real policy",
    fix: "Serve the policy as a public HTTPS page that returns 200 without a login, with the full text in the page (not a PDF, a parked domain or an app shell that never renders).",
  },
  {
    id: "pages-support-url", severity: "error", group: "pages", store: "Apple", guideline: "1.5",
    url: `${APPLE_GUIDELINES}#developer-information`,
    title: "The support URL loads and shows a way to contact you",
    fix: "Point the support URL at a public page that returns 200 and shows an email address, a mailto or tel link, or a contact form.",
  },
  {
    id: "pages-account-deletion", severity: "error", group: "pages", store: "Apple and Google", guideline: "Account deletion, 5.1.1(v)",
    url: "https://support.google.com/googleplay/android-developer/answer/13327111",
    title: "Apps with accounts link a working account deletion page",
    fix: "Publish a page that explains how to delete the account and its data without reinstalling the app, enter it in Play Console Data safety, and pass it with --deletion-url.",
  },
  {
    id: "pages-redirect", severity: "warn", group: "pages", store: "Apple and Google", guideline: "User Data",
    url: "https://support.google.com/googleplay/android-developer/answer/10144311",
    title: "Store page URLs do not redirect to another host",
    fix: "Enter the final URL in App Store Connect and Play Console, so reviewers land on your own domain.",
  },
  {
    id: "runtime-tracker-before-consent", severity: "error", group: "runtime", store: "Apple and Google", guideline: "5.1.2",
    url: `${APPLE_GUIDELINES}#data-use-and-sharing`,
    title: "Tracking and analytics wait for consent",
    fix: "Load analytics and ad scripts only after the user agrees: after the ATT prompt on iOS and the consent form in the EU.",
  },
  {
    id: "runtime-insecure-load", severity: "error", group: "runtime", store: "Apple and Google", guideline: "App Transport Security",
    url: "https://developer.apple.com/documentation/security/preventing-insecure-network-connections",
    title: "Every request uses HTTPS",
    fix: "Change the URL to https. iOS blocks plain http by default and Android 9+ blocks cleartext traffic, so the load fails in the app.",
  },
  {
    id: "runtime-page-error", severity: "error", group: "runtime", store: "Apple and Google", guideline: "2.1",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "The app loads without uncaught errors",
    fix: "Open the build in a browser with the console open, fix the error, and rebuild. A crash or blank screen at review is a rejection.",
  },
  {
    id: "runtime-external-checkout", severity: "warn", group: "runtime", store: "Apple", guideline: "3.1.1",
    url: `${APPLE_GUIDELINES}#in-app-purchase`,
    title: "Digital goods are sold with in-app purchase",
    fix: "Sell digital content and subscriptions with StoreKit or Google Play Billing. Outside checkout is fine for physical goods and services used outside the app.",
  },
  {
    id: "runtime-console-error", severity: "error", group: "runtime", store: "Apple and Google", guideline: "2.1",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "Nothing logs a console error at launch",
    fix: "Fix what logs the error, or stop logging expected cases as errors. A missing file in the build shows up here too.",
  },
  {
    id: "runtime-blank-screen", severity: "error", group: "runtime", store: "Apple and Google", guideline: "2.1",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "Something is on screen after launch",
    fix: "Load scripts and assets with relative paths, and draw a first screen before waiting on a plugin or a network call.",
  },
  {
    id: "runtime-placeholder-text", severity: "error", group: "runtime", store: "Apple and Google", guideline: "2.1",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "No placeholder text on the first screen",
    fix: "Replace it with the real copy, or hide the element until it has content.",
  },
  {
    id: "runtime-tap-target", severity: "warn", group: "runtime", store: "Apple", guideline: "HIG Accessibility",
    url: "https://developer.apple.com/design/human-interface-guidelines/accessibility",
    title: "Buttons and links are at least 44 by 44 points",
    fix: "Give the control a hit area of at least 44 by 44 CSS pixels with padding or min-width and min-height.",
  },
  {
    id: "ios-siwa", severity: "warn", group: "static", store: "Apple", guideline: "4.8",
    url: `${APPLE_GUIDELINES}#login-services`,
    title: "Apps with social login also offer Sign in with Apple",
    fix: "Add Sign in with Apple, or another login that keeps the email private and limits data to name and email. Skip only if the app is in a 4.8 exception, such as a company-only sign-in.",
  },
  {
    id: "ios-account-deletion", severity: "warn", group: "static", store: "Apple", guideline: "5.1.1(v)",
    url: `${APPLE_GUIDELINES}#data-collection-and-storage`,
    title: "Apps with sign-up let the user delete the account in the app",
    fix: "Add a Delete account button in settings that removes the account and its data. A link to a web page is not enough on iOS.",
  },
  {
    id: "ios-att-call", severity: "warn", group: "static", store: "Apple", guideline: "5.1.2",
    url: "https://developer.apple.com/documentation/apptrackingtransparency/attrackingmanager/requesttrackingauthorization(completionhandler:)",
    title: "NSUserTrackingUsageDescription goes with a tracking prompt",
    fix: "Call ATTrackingManager.requestTrackingAuthorization before tracking, or delete the NSUserTrackingUsageDescription key if the app does not track.",
  },
  {
    id: "ios-background-modes", severity: "warn", group: "static", store: "Apple", guideline: "2.5.4",
    url: `${APPLE_GUIDELINES}#software-requirements`,
    title: "Background modes are backed by code that uses them",
    fix: "Remove the UIBackgroundModes entry the app does not need. Apple rejects apps that declare audio, location or voip and never use it.",
  },
  {
    id: "ios-ats-arbitrary-loads", severity: "warn", group: "static", store: "Apple", guideline: "App Transport Security",
    url: "https://developer.apple.com/documentation/bundleresources/information-property-list/nsapptransportsecurity/nsallowsarbitraryloads",
    title: "App Transport Security is not switched off",
    fix: "Delete NSAllowsArbitraryLoads and serve the app over HTTPS. If one host needs HTTP, add it under NSExceptionDomains and justify it in App Store Connect.",
  },
  {
    id: "dev-server-url", severity: "error", group: "static", store: "Apple and Google", guideline: "2.1",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "The app config does not point at a local or staging server",
    fix: "Remove server.url from capacitor.config before the release build, so the app loads its bundled files instead of your dev machine.",
  },
  {
    id: "android-exported", severity: "error", group: "static", store: "Google", guideline: "Android 12 exported",
    url: "https://developer.android.com/about/versions/12/behavior-changes-12#exported",
    title: "Components with an intent filter say if they are exported",
    fix: "Add android:exported=\"true\" to the activity, service or receiver that other apps start, and \"false\" to the rest. The build fails on Android 12 and later without it.",
  },
  {
    id: "android-cleartext", severity: "warn", group: "static", store: "Google", guideline: "Network security config",
    url: "https://developer.android.com/privacy-and-security/security-config",
    title: "Cleartext HTTP traffic stays off",
    fix: "Delete android:usesCleartextTraffic=\"true\" and use HTTPS. If one host needs HTTP, allow only that domain in a network security config.",
  },
  {
    id: "android-restricted-permission", severity: "warn", group: "static", store: "Google", guideline: "Sensitive permissions",
    url: "https://support.google.com/googleplay/android-developer/answer/9888170",
    title: "Restricted permissions need a Play Console declaration",
    fix: "Remove the permission if a normal API does the job (photo picker, package visibility queries, the system dialer). Otherwise fill in the permission declaration form in Play Console before you submit.",
  },
  {
    id: "android-fgs-type", severity: "error", group: "static", store: "Google", guideline: "Foreground service types",
    url: "https://developer.android.com/about/versions/14/changes/fgs-types-required",
    title: "Foreground services declare a type",
    fix: "Add android:foregroundServiceType (for example dataSync) to the <service> and the matching FOREGROUND_SERVICE_* permission. Without a type the app crashes on Android 14 and later when the service starts.",
  },
  {
    id: "android-debuggable", severity: "error", group: "static", store: "Google", guideline: "Release build",
    url: "https://developer.android.com/guide/topics/manifest/application-element#debug",
    title: "The release build is not debuggable",
    fix: "Remove android:debuggable from the manifest and debuggable true from the release build type. Gradle sets it for debug builds only.",
  },
  {
    id: "artifact-16kb-page", severity: "error", group: "artifact", store: "Google", guideline: "16 KB page size",
    url: "https://developer.android.com/guide/practices/page-sizes",
    title: "Native libraries support 16 KB memory pages",
    fix: "Build with AGP 8.5.1 or newer and NDK r28 or newer, or add -Wl,-z,max-page-size=16384 to the linker flags, and update any prebuilt .so files. Google Play blocks updates without it from 1 February 2027.",
  },
  {
    id: "pages-app-ads-txt", severity: "error", group: "pages", store: "Apple and Google", guideline: "app-ads.txt",
    url: "https://support.google.com/admob/answer/9363762",
    title: "The developer site serves an app-ads.txt that lists your AdMob publisher",
    fix: "Serve https://<your domain>/app-ads.txt with a DIRECT line for your publisher, google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0 (your publisher ID is in AdMob under Settings, Account), and enter that domain as the developer URL in the store listing.",
  },
  {
    id: "pages-app-ads-txt-cert", severity: "warn", group: "pages", store: "Apple and Google", guideline: "app-ads.txt",
    url: "https://support.google.com/admob/answer/9363762",
    title: "The app-ads.txt line for your AdMob publisher carries Google's certification id",
    fix: "Add f08c47fec0942fa0 as the fourth field: google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0. The IAB spec makes the field optional, but Google recommends it.",
  },
  {
    id: "pages-developer-url", severity: "warn", group: "pages", store: "Apple and Google", guideline: "app-ads.txt",
    url: "https://support.google.com/admob/answer/9363762",
    title: "The developer URL does not redirect to another host",
    fix: "Enter the final URL as the developer website in App Store Connect and Play Console. Ad networks read app-ads.txt from the domain in the listing, so a redirect to another host can hide it.",
  },
  {
    id: "metadata-ios-keyword-repeat", severity: "warn", group: "static", store: "Apple", guideline: "Keywords",
    url: "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information",
    title: "Keywords do not repeat words from the app name or subtitle",
    fix: "Delete the keyword from keywords.txt. App Store search already indexes the name and subtitle, so a repeat only wastes characters.",
  },
  {
    id: "metadata-ios-keyword-plural", severity: "warn", group: "static", store: "Apple", guideline: "Keywords",
    url: "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information",
    title: "Keywords list a word once, not as both singular and plural",
    fix: "Keep one form in keywords.txt. App Store search matches the plural and the singular of a keyword.",
  },
  {
    id: "metadata-ios-keyword-unused", severity: "warn", group: "static", store: "Apple", guideline: "Keywords",
    url: "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information",
    title: "Keywords use most of the 100 characters",
    fix: "Add more keywords until keywords.txt is at least 80 of its 100 characters. Unused space is search reach you do not get.",
  },
  {
    id: "store-sub-terms", severity: "error", group: "store", store: "Apple", guideline: "3.1.2(c)",
    url: `${APPLE_GUIDELINES}#subscriptions`,
    title: "Apps with auto-renewing subscriptions link Terms of Use or a custom EULA",
    fix: "Add a Terms of Use link to the App Description in every locale (Apple's standard EULA is https://www.apple.com/legal/internet-services/itunes/dev/stdeula/), or upload a custom EULA under App Information in App Store Connect.",
  },
  {
    id: "store-sub-review-shot", severity: "error", group: "store", store: "Apple", guideline: "2.1(b)",
    url: `${APPLE_GUIDELINES}#app-completeness`,
    title: "Every subscription has a review screenshot",
    fix: "Open the subscription in App Store Connect and upload a screenshot of the screen where it is offered under Review Information. A subscription without one stays in Missing Metadata and cannot be reviewed.",
  },
  {
    id: "store-version-bump", severity: "error", group: "store", store: "Apple and Google", guideline: "Version number",
    url: "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information",
    title: "The version is above the live App Store version, and the versionCode above the Google Play production track",
    fix: "Raise CFBundleShortVersionString (MARKETING_VERSION) above the live App Store version, and versionCode in build.gradle above the highest one on the Play production track, then rebuild. Both stores reject an upload that does not go up.",
  },
  {
    id: "store-whats-new", severity: "warn", group: "store", store: "Apple and Google", guideline: "Version information",
    url: "https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information",
    title: "What's New is filled in for every locale",
    fix: "Write the release notes for each locale of the version in App Store Connect, and for each listing language of the release in Play Console (Production, Release notes).",
  },
];

export const RULES: Record<string, Rule> = Object.fromEntries(list.map((r) => [r.id, r]));

export function finding(id: string, message: string, file?: string, line?: number): Finding {
  const rule = RULES[id];
  if (!rule) throw new Error(`unknown rule: ${id}`);
  return { rule, message, file, line };
}
