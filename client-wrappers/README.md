# client-wrappers

The native apps that wrap the live web app (`frontend/`). The web app stays the one code base; these folders only hold the shell of each platform. They were copied from Seven Friends (`client-wrappers/` there) and renamed: app id / bundle id `io.karinsjigsaw.app`, name "Karin's jigsaw", address `https://karins-jigsaw.web.app` (`server.url` in `frontend/capacitor.config.json`).

| Folder | What | More |
|---|---|---|
| `android/` | Capacitor wrapper (Gradle, Java) | `android/README.md` |
| `ios/` | Capacitor wrapper (Xcode, Swift Package Manager) | `ios/README.md` |
| `windows/` | .NET 8 WPF app with a WebView2 window, plus an Inno Setup installer and an MSIX package | `windows/README.md` |

Run everything from the project root with the npm scripts (`android:sync`, `android:open`, `android:config`, `ios:sync`, `ios:open`, `ios:config`, `windows:run`, `windows:release`, `windows:msix`). The scripts are in `scripts/`. Capacitor finds the two folders through `frontend/capacitor.config.json` (`android.path`, `ios.path`).

## Always the play module
Every wrapper opens the root of the site, `https://karins-jigsaw.web.app/`, where a visit begins (it goes to the app, `frontend/src/play/`, with the welcome splash first): `server.url` in `frontend/capacitor.config.json` (Android and iOS; `android:sync` and `ios:sync` copy it into the apps) and `AppUrl` in `windows/MainWindow.xaml.cs`. Change them together.

## What was changed from the Seven Friends copy
- **TODO: Take a photo is switched off** (`TODO.md`): the apps ask for no permission but the internet. What is said about the camera below is how it is when it is back.
- **The pictures** are made from `frontend/public/logo.svg` by `npm run icons` (`scripts/make-icons.mjs`; run `npm i --no-save sharp` first): launcher icons, splash screens, `windows/app.ico`, `windows/msix/Assets/` and the web icons. Change the logo or the constants in the script and run it again.
- **No alarms, no sounds, no push**: the poke alarm, the notification sound channels, the sound files and push notifications (Firebase Messaging, APNs, `@capacitor/push-notifications`) are removed on purpose (Android, iPhone, Windows); do not bring them back until push is wanted. The apps ask for no permission except the internet and **the camera, only where Take a photo on Add picture needs it** (no microphone, location or notifications). How a photo is taken is said by `cameraWay` in `frontend/src/app/core/platform.ts`: on a phone or tablet a file field with `capture` opens the camera app (**Android**: no permission, as long as none is declared; the manifest only says it looks for a camera app, `queries`. **iPhone**: `NSCameraUsageDescription` in `Info.plist`, without which iOS closes the app); on a computer the page shows the camera itself (**Windows**: `PermissionRequested` in `MainWindow.xaml.cs` lets the app's own pages ask for the camera, nothing else). **A change here reaches people only with a new APK, iPhone build or Windows installer**; none of it has been tried on a phone yet. The Windows app has no tray icon, no toasts and no start with Windows: closing the window ends it.
- **Firebase**: the app is not yet in the Firebase project (`io.karinsjigsaw.app` is new there, so `google-services.json` and `GoogleService-Info.plist` do not exist: `npm run android:config` / `ios:config` make them). **Sign in with Google in the Android and iPhone apps** uses the phone's own account picker, the plugin `@capacitor-firebase/authentication` (as in Seven Friends; `AuthService.signInWithGoogleNative`), since Google refuses a sign-in in a web view. It needs, once: the app in the Firebase project (`npm run android:config`, which also adds the SHA-1 of ANDROID_SHA1 and makes `google-services.json`; it changes the shared project, so it is run by hand), the SHA-1 and SHA-256 of the key the APK is signed with among the fingerprints of the Android app in the Firebase console, and a new APK (`npm run android:sync`, then the Gradle build).
- Not built or tried on a phone yet.
