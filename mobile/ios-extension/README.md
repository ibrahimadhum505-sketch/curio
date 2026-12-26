# iOS Share Extension (`SaveToNoteShareExtension`)

Because Apple restricts third-party buttons from appearing inside the initial `Copy | Look Up | Share` callout bar, the native iOS integration is a **Share Extension** labeled **Save to Note**.

Building iOS targets requires **macOS + Xcode**. On Windows, these files are ready to attach as soon as you build on a Mac (or via EAS Build).

## Add the Target in Xcode (5 steps)

1. On macOS, generate the iOS project:
   ```bash
   cd mobile
   npx expo prebuild --platform ios
   open ios/Curio.xcworkspace
   ```
2. In Xcode: **File → New → Target… → Share Extension**
   - Product Name: `SaveToNoteShareExtension`
   - Language: `Swift`
   - Bundle Identifier: `com.curio.notes.SaveToNoteShareExtension`
   - When prompted, click **Activate** for the scheme.
3. Replace the generated `ShareViewController.swift` and `Info.plist` inside `ios/SaveToNoteShareExtension/` with:
   - `mobile/ios-extension/ShareViewController.swift`
   - `mobile/ios-extension/Info.plist`
4. Remove `MainInterface.storyboard` from the extension target (and delete `NSExtensionMainStoryboard` — our `Info.plist` uses `NSExtensionPrincipalClass` for the silent/headless save flow).
5. Build and run `Curio` on a physical iPhone or Simulator. Highlight text in Safari → tap **Share** → scroll down to **Edit Actions…** (optional) to favorite **Save to Note**.

> **Security Note:** Before shipping to production with Supabase Auth, add an App Group entitlement to both `Curio` and `SaveToNoteShareExtension` so the extension can read the signed-in user's JWT from a shared Keychain/UserDefaults container instead of using the anonymous MVP key.
