# Vivaham V2 in the App Store and Google Play

One codebase. The web app in `src/` is wrapped by [Capacitor](https://capacitorjs.com) into a real iPhone app (`ios/`) and a real Android app (`android/`). Every web fix reaches all three after `npm run build:app`.

App id (permanent once published): `com.anandnarasipuram.vivaham`

## What was added for the stores
| Change | Why |
|---|---|
| `capacitor.config.json`, `ios/`, `android/` | the native shells |
| `src/lib/platform.js` | invite and reset links use the public web address (inside the app the page address is not a real website); WhatsApp / Maps links open the other app; copy and Share use the phone's own share sheet |
| Android back button | closes a sheet, then goes back, then leaves the app |
| `delete_my_account()` + Profile -> **Delete my account** | Apple and Google both require in-app account deletion |
| `public/privacy.html` + links on Login and Profile | both stores require a privacy policy address |
| Icons and splash (`resources/` -> generated) | all required sizes |
| Camera / photo texts, `vivaham://` link scheme | iOS Info.plist and Android manifest |
| Tests now load every migration; new tests for deletion | `npm test` -> 63 SQL, parity, 76 UI checks pass |

## One-time setup
1. **Supabase:** SQL Editor -> run `supabase/migrations/20261128_delete_account.sql` (safe to run twice).
2. **Accounts:** Apple Developer Program (99 USD / year) and Google Play Console (25 USD once). Apple approval can take a day or two, so enrol first.
3. **Tools on your Mac:** Xcode (App Store) and Android Studio.
4. **Deploy the web app first** (see `README.md`) so `VITE_PUBLIC_URL` is a real address, then:
   ```bash
   cp .env.example .env     # fill VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_PUBLIC_URL
   npm ci
   npm run build:app        # builds the web app and copies it into ios/ and android/
   ```
   Supabase -> Authentication -> URL Configuration: add `VITE_PUBLIC_URL` (with `/**`) to Redirect URLs.
5. **Icons and splash** (only if you change `resources/*.png`): `npm run assets`.

## iPhone (TestFlight, then App Store)
1. `npm run app:ios` opens Xcode.
2. Click **App** (blue icon) -> **Signing & Capabilities** -> tick *Automatically manage signing* -> choose your Team.
3. General -> Version `2.0.0`, Build `1` (raise Build by 1 for every upload).
4. Pick *Any iOS Device* -> **Product -> Archive** -> **Distribute App -> App Store Connect -> Upload**.
5. App Store Connect -> create the app (bundle id above) -> TestFlight to test with the family -> Submit for review.

## Android (internal test, then Production)
1. `npm run app:android` opens Android Studio (let Gradle sync finish).
2. **Build -> Generate Signed App Bundle -> Android App Bundle**. Create a new keystore, **back it up in two places** (losing it means you can never update the app).
3. Raise `versionCode` in `android/app/build.gradle` for every upload; `versionName` is `2.0.0`.
4. Play Console -> Create app -> Internal testing -> upload the `.aab`.
5. A new personal Play account must run a closed test with a minimum number of testers for about 14 days before Production. Check the current number in Play Console.

## Listing text (copy and paste)
**Name:** Vivaham: Wedding Organiser
**Subtitle / short description (80):** Plan the whole wedding together with your family.
**Category:** Lifestyle (Apple) / Events (Google). **Price:** Free. **Age rating:** 4+ / Everyone.
**Privacy policy URL:** `<VITE_PUBLIC_URL>/privacy.html`. **Support email:** anand.narasipuram@gmail.com (change it in `public/privacy.html` if you prefer another).
**Long description:**
> Vivaham keeps every part of an Indian wedding in one place, for the whole family. Add events, guests and RSVPs, shopping, food and menus, stays, vehicles, vendors, to-dos and a budget with payments. Invite relatives with a code and give each person a role: Admin, Family or Helper (helpers don't see prices). Works in English and Telugu. Free, no ads.

**Apple "App Privacy" answers:** Data collected: Name, Email, Phone number (guest numbers typed by users), Photos (optional), User content. All "linked to the user", used for **App Functionality** only. No tracking, no third-party advertising.
**Google "Data safety":** same list; data encrypted in transit; users can request deletion (in app and by email); not shared with third parties.

## Review notes (paste into App Store Connect "Notes")
> Create a wedding with the sample account below, or sign up with any email. Accounts can be deleted in Profile -> Delete my account. Camera and photos are used only to add event photos.
> Demo login: email `...`, password `...` (create this account and a small sample wedding before you submit).

Apple's guideline 4.2 rejects apps that are only a website in a frame. Vivaham is a signed-in family tool with roles, photo capture, native share and WhatsApp/phone hand-off, which normally passes. If Apple pushes back, the easiest additions are contacts import (V1 had it) and push reminders.

## Not included yet
- **Opening invite links straight in the app** (Universal Links / App Links): needs a domain you control. Today an invite link opens the web app in the browser; the 6-letter code works inside the app via *I have an invite code*. `vivaham://join?code=ABC` already works.
- **Phone number + OTP login** and **push notifications**.
- Fonts load from Google Fonts, so the first start needs internet.
- Telugu strings still need a native-speaker review.
- This was verified with the web build and tests in the cloud. I could not run Xcode or Android Studio here, so the first device build is on you (steps above).
