# ClientFlow mobile companion

Expo/React Native source for Android and iOS. Supports password/TOTP/recovery login, secure session storage, workspace switching, paginated clients/projects/invoices, client and project creation, task creation/status updates, time logging and simple invoice drafting. Every API request enforces current membership permissions. Workspace switching rotates the bearer token without extending the original seven-day expiry.

```bash
npm ci
npm run typecheck
# Set a reachable HTTPS deployment URL; localhost on a phone refers to the phone.
EXPO_PUBLIC_API_URL=https://YOUR_APP_HOST npm start
```

## Signed builds

1. Choose unique Android package/iOS bundle identifiers in app.json.
2. Log in to your Expo account and link the project with `npx eas-cli init`.
3. Set EXPO_PUBLIC_API_URL in the appropriate EAS environment to your deployed HTTPS app URL. This URL is public configuration; never put private credentials into EXPO_PUBLIC variables.
4. Use `npx eas-cli build --platform android --profile preview` for a device-installable APK. The included eas.json also has a production profile for an Android app bundle.
5. Use `npx eas-cli build --platform ios --profile production` with your Apple developer account and signing credentials.
6. Test login/2FA, revoked membership, workspace switching, create flows, poor connectivity and logout on physical devices before distribution. Review store privacy disclosures and target-platform requirements.

Builds were not signed or tested on devices in this environment. Source typecheck and backend API tests do not prove native runtime behavior. Local SDK builds also require Android Studio or Xcode.

## Boundaries

Invoices created in the companion have one line, quantity one and no tax; complex pricing, uploads, contracts, settings and provider connections remain in the web app. Records are not cached for offline editing. On a network failure, confirm the resulting record before repeating a non-invoice create action. Invoice requests reuse their idempotency key while the form remains open. Offline sign-out removes local credentials but cannot immediately revoke the server token.

References: [Expo build profiles](https://docs.expo.dev/build/eas-json/) and [Android APK builds](https://docs.expo.dev/build-reference/apk/).
