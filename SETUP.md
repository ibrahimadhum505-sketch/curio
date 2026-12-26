# Curio — Cross-Platform Note & Vocabulary Capture Setup

Highlight text from native OS/browser selection menus (zero injected popups) and sync it instantly via Supabase (`cncielddmovetqpvnizb`).

## Folder Structure

- `supabase/schema.sql` — PostgreSQL `notes` table, indexes, RLS policies, Realtime publication, and commented production Auth upgrade SQL (already applied to `cncielddmovetqpvnizb`).
- `web/` — Vite + React + TypeScript real-time note reader (`#fafaf7` Curio theme).
- `extension/` — Chrome / Edge / Brave Manifest V3 extension (`contextMenus` → `"Save to Note"`).
- `mobile/` — Expo (React Native + TypeScript) app with custom config plugin `plugins/withCurioProcessText.js`:
  - `android/` — Generated via `npx expo prebuild --platform android`, with `.ProcessTextActivity` wired into `AndroidManifest.xml`.
  - `ios-extension/` — Ready-to-attach Xcode Share Extension files (`ShareViewController.swift`, `Info.plist`).

---

## 1. Run the Web App (`/web`)

```powershell
cd "c:\Users\DELL\OneDrive\Desktop\Ibrahim A\Curio\web"
npm install
npm run dev
```

Open `http://localhost:5173`. Production build check:

```powershell
npm run build
```

Credentials are pre-filled in `web/.env` (gitignored). See `web/.env.example` for template keys.

---

## 2. Load the PC Browser Extension (`/extension`)

1. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select:
   ```
   c:\Users\DELL\OneDrive\Desktop\Ibrahim A\Curio\extension
   ```
4. Highlight any text on a webpage → **Right-click** → **Save to Note**.
   - You'll receive a native OS notification confirming `"Saved to Note"`.
   - Click the Curio toolbar icon to view the last 5 saved notes, test the connection, or update your Supabase URL / key.

> **Note:** If you point the extension popup at a *different* Supabase URL than `cncielddmovetqpvnizb.supabase.co`, update `host_permissions` in `extension/manifest.json` and reload the extension.

---

## 3. Run & Test the Android App (`/mobile`)

### Prerequisites on Windows
- Install **Java JDK 17** (Temurin / Eclipse Adoptium) and ensure `java -version` works in PowerShell.
- Install **Android Studio** + **Android SDK** (`ANDROID_HOME` set, platform-tools in `PATH`).
- Connect an Android device with USB debugging enabled (or start an Android Emulator).

### Build & Run
```powershell
cd "c:\Users\DELL\OneDrive\Desktop\Ibrahim A\Curio\mobile"
npm install
npx expo prebuild --platform android
npx expo run:android
```

### Verify Native `ACTION_PROCESS_TEXT`
1. Open Chrome, Wikipedia, or any text app on your Android phone/emulator.
2. Long-press to highlight any word or phrase.
3. In the floating system toolbar (Copy / Share / …), tap **Save to Note**.
4. You should stay right on the reading screen, see a native Android `Toast` (`"Saved to Note"`), and watch the note appear live in `/web` and the Curio mobile app!

---

## 4. Build the iOS Share Extension (`mobile/ios-extension/`)

iOS Xcode targets must be compiled on **macOS**. Follow [mobile/ios-extension/README.md](mobile/ios-extension/README.md) on a Mac to attach `SaveToNoteShareExtension` (`ShareViewController.swift` + `Info.plist`).

---

## 5. Security Before Production

Currently `public.notes` uses **open MVP RLS policies** so the browser extension, Android toolbar, and iOS Share Extension can save immediately without sign-in.

Before sharing publicly:
1. Enable Supabase Auth (email/magic link or Google OAuth).
2. Run the commented **Production Auth Upgrade** SQL block at the bottom of `supabase/schema.sql`.
3. Add login + token storage to `/web`, `/extension`, and `/mobile` (with an iOS App Group for the Share Extension).
