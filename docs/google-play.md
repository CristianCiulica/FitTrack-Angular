# FitTrack for Google Play

Release candidate 1.0.2 (3) · com.fittrack.app · Android 7.0+ · target API 36

This is a preparation guide. Check the version code against every existing Play track before upload. If 3 was used, increment it and rename the release notes accordingly. Never change the package name for an existing listing.

## Build and verification

- The Google Play candidate workflow runs on the preparation branch. It does not publish to a store. Use its listing artifact for the [English text](../fastlane/metadata/android/en-US/) and graphics. The browser fixture renders synthetic accounts without production requests. Review the five 1080 × 1920 PNGs against the Android release, the 512 × 512 icon and the 1024 × 500 JPEG before submission.
- For a local build, use Node 22, Java 21 and Android SDK 36. Run `npm ci`, configure Firebase as in the [README](../README.md) and put the Android client for this Firebase project in `android/app/google-services.json`. Check the production API host. The CI equivalent uses the six FIREBASE_* values from the device workflow and ANDROID_GOOGLE_SERVICES_JSON.
- Keep the existing upload key private. Configure FITTRACK_UPLOAD_KEYSTORE (absolute path), FITTRACK_UPLOAD_STORE_PASSWORD, FITTRACK_UPLOAD_KEY_ALIAS and FITTRACK_UPLOAD_KEY_PASSWORD in the local build environment, then run `npm run android:release`. For CI the file is supplied as a protected secret named FITTRACK_UPLOAD_KEYSTORE_BASE64 instead of a path. Never paste passwords or key material in issues, logs or chat. Restrict signing to trusted releases. The workflow retains a signed artifact for seven days only when configured.
- The upload file is `android/app/build/outputs/bundle/release/app-release.aab`. Verify with `jarsigner -verify -verbose -certs` and compare the certificate from `keytool -printcert -jarfile` with the upload certificate in App integrity. Use Play App Signing. Register the Play app signing SHA-1 and SHA-256 in the corresponding Firebase Android client and verify Google login from Play internal testing.
- Inspect the final merged manifest, SDK Index and native library 16 KB page support in App Bundle Explorer. Review the pre-launch report and regression-test on an actual Android phone. Run `cd android && bash gradlew :app:connectedDebugAndroidTest` on an emulator or connected phone as a separate startup check.

## Store and reviewer setup

- Use Health & Fitness as the proposed category. Confirm the contact shown in Contact Developer is monitored. Publish the current [privacy page](https://fittrack-angular-7ca07.web.app/privacy-policy.html) and [account deletion page](https://fittrack-angular-7ca07.web.app/delete-account.html). Verify both while signed out, including the path through login to Settings. The copies in this branch do not update Firebase Hosting automatically.
- In App access supply an always-available dedicated reviewer login with sample data through Play Console only. Confirm the credentials on a fresh install without relying on the developer’s device. Follow [review steps](store-listing.md). Check the target audience, ads declaration, content rating, countries, pricing, developer verification and any regional requirements with the account owner.
- Complete the [health declaration](https://support.google.com/googleplay/android-developer/answer/14738291) for activity and fitness, nutrition and weight management. Health Connect permission android.permission.health.READ_STEPS is for showing today’s total only after the user requests it on Home. Steps stay in memory, are never written back or uploaded and remain separate from logged workouts. Record a demo of consent, denial, reading and revocation on Android 14+.
- For the [foreground service declaration](https://support.google.com/googleplay/android-developer/answer/13392821), select location. The user starts a GPS run and needs distance, pace and route continuity with the screen locked. Without this service the route could have gaps. Record a real device video showing Run, Start, permission, the ongoing notification, screen lock, return and Stop. Verify the service ends. The source manifest does not request ACCESS_BACKGROUND_LOCATION.
- Start on internal testing. For [personal accounts created after 13 November 2023](https://support.google.com/googleplay/android-developer/answer/14151465), where applicable, gather at least 12 continuous opt-ins for 14 days on closed testing before applying for production access. Keep feedback and fixes for the application.

## Data safety worksheet

Check the [current form](https://support.google.com/googleplay/android-developer/answer/10787469) against the signed build, backend logs, provider agreements and retention settings. Include the WebView and SDKs. Validate service-provider exceptions separately. Do not mark an off-device transfer as ephemeral merely because the app does not save it.

| Data to review | Purpose and destination |
| --- | --- |
| Email, account ID, name and profile details, optional avatar | Firebase authentication, profile and account sync |
| Fitness and health information, diet, weight, body measurements and exercise history | Account features and goal calculations, API and MongoDB |
| Approximate and precise location | Optional GPS routes saved with runs, Open-Meteo and BigDataCloud for weather, map area and IP for OpenStreetMap |
| Meal photos, grams and corrections | Optional analysis through the server and OpenAI. Entries saved on confirmation. Verify provider retention. Daily quota counters use a day-specific account code with three-day expiry |
| In-app searches, food codes, recipe links | Product lookup through Open Food Facts and server-side recipe import. Barcode camera frames remain on the device |
| Diagnostics, app interactions and identifiers | Verify [bundled ML Kit](https://developers.google.com/ml-kit/android-data-disclosure), sign-in SDKs and server metrics |
| Support messages | Only sent if the user confirms an email in their mail app |

Test deletion with a disposable account, including remote profile and diary removal, cache clearance and retry after interruption. Check backup retention and any required exceptions before declaring deletion terms. Test missing and denied permissions, offline sync, photo quota exhaustion, cold-start tutorial resumption and an exported workout PNG.
