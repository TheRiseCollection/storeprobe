export type Severity = "error" | "warn";
export type Group = "static" | "artifact" | "pages" | "runtime";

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
];

export const RULES: Record<string, Rule> = Object.fromEntries(list.map((r) => [r.id, r]));

export function finding(id: string, message: string, file?: string, line?: number): Finding {
  const rule = RULES[id];
  if (!rule) throw new Error(`unknown rule: ${id}`);
  return { rule, message, file, line };
}
