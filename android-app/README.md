# Shanto MedEdu Android app

This folder packages the existing website into an Android app using Capacitor.

## Build
Run from this folder:

```bash
npm install
npm run build:android
```

The debug APK is generated at:

`android/app/build/outputs/apk/debug/app-debug.apk`

## Important behaviour and limitations
- The app packages the repository's existing `index.html` login page and `exam.html`; the existing website files are not replaced.
- The service worker caches the app shell after the first successful load.
- The app's existing records are stored in the WebView's local storage. They are separate from the browser website's local storage.
- Existing Google Sheet sync remains the website/app's current export mechanism. Offline POST attempts are queued locally and retried when connectivity returns, where supported.
- The current Sheet integration describes the Sheet as a live copy overwritten by app sync. It does not implement safe Sheet-to-app import or conflict-resolved two-way sync. Do not edit the Sheet expecting changes to appear in the app or website.
- Do not clear app storage or uninstall the app without exporting a backup first.
- This is a debug APK. A production release needs a separately managed signing key and release build.
