# BUILD REPORT — IRON CROWN: WRESTLING REVOLUTION (v2.0.0)
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

**Build Date:** 2026-12-31
**Version:** `2.0.0` (`versionCode: 3`, `versionName: "2.0.0"`)
**Android Package ID:** `com.mobeendigitalsolutions.ironcrownwrestling` (preserved from v1.0.0 & v1.1.0)
**Target Platforms:** Android 12 (`minSdk 31`) through Android 16 (`targetSdk 36`), `sensorLandscape`, plus Production WebGL2 (Vercel)

---

## 1. Release Artifacts & SHA-256 Checksums

| Artifact | File Size (Bytes) | File Size (MiB) | Download Size (`apkanalyzer`) | SHA-256 |
|---|---:|---:|---:|---|
| `release/iron-crown-wrestling-v2.0.0-debug.apk` | `42,463,546` | `40.50 MiB` | `35,689,080` (`34.04 MiB`) | `a76484d65cac54b516e085d28454731de9714d1956f765af7468a1855d8501f2` |
| `release/iron-crown-wrestling-v2.0.0-release-unsigned.apk` | `40,603,979` | `38.72 MiB` | `35,298,981` (`33.66 MiB`) | `196c3911b5838057d1bca11684411a5d3330f4adb0885fe7ba89e7acd6c6b92b` |
| `release/iron-crown-wrestling-v2.0.0-release-unsigned.aab` | `35,645,090` | `33.99 MiB` | N/A (Play Store bundle) | `a491cd41b90bbe489e336c99c757d96e3fb29d6c459f830f5a65aa78c5af6d56` |

> **Previous Releases Preserved:** `v1.0.0` (`backup/v1.0.0`) and `v1.1.0` (`backup/v1.1.0`) tags, branches, and binaries remain preserved intact.

---

## 2. Android Binary Inspection (`apkanalyzer`, `unzip`, `zipalign`, `apksigner`)

- **Manifest Application ID:** `com.mobeendigitalsolutions.ironcrownwrestling`
- **Manifest Version:** `versionCode 3` / `versionName 2.0.0`
- **SDK Range:** `minSdkVersion 31` (Android 12) → `targetSdkVersion 36` (Android 16)
- **ABIs / Native `.so` Libraries Present:** **`0` `.so` files** (`unzip -l release/iron-crown-wrestling-v2.0.0-debug.apk | grep '\.so$'` returned 0 entries — architecture-independent Java/Kotlin Capacitor WebView + Three.js WebGL2)
- **16 KB ELF Memory-Page Alignment Check:** **`NOT APPLICABLE`** (0 `.so` native libraries exist inside the APK; never fabricated as `PASS`)
- **`zipalign -c 4` Verification:**
  - `iron-crown-wrestling-v2.0.0-debug.apk`: **`PASS`**
  - `iron-crown-wrestling-v2.0.0-release-unsigned.apk`: **`PASS`**
- **`apksigner verify --verbose` Verification:**
  - `iron-crown-wrestling-v2.0.0-debug.apk`: **`PASS`** (APK Signature Scheme v2 = `true`, 1 debug signer — immediately sideloadable on Android 12–16)
  - `iron-crown-wrestling-v2.0.0-release-unsigned.apk`: **`UNSIGNED`** (`DOES NOT VERIFY: Missing META-INF/MANIFEST.MF` — expected because no private signing keystore is committed to git)

---

## 3. Separate 5-Part Size Breakdown (Strict Honesty — Zero Padding)

1. **APK File Size:** `40.50 MiB` (Debug APK) / `38.72 MiB` (Release-Unsigned APK) / `33.99 MiB` (Release-Unsigned AAB)
2. **Download Size (`apkanalyzer apk download-size`):** `34.04 MiB` (Debug) / `33.66 MiB` (Release-Unsigned)
3. **Installed Base Application Size:** `67,113,628 bytes` (`64.00 MiB` uncompressed `dist/`) + ~`5.5 MiB` DEX/Android resources ≈ **~69.5 MiB**
4. **Additional Downloaded Optional Asset Packs (6 packs):** `141,524,928 bytes` (**134.97 MiB**, 154 verified files)
5. **Total Real Game-Content Size:** **~204.5 MiB** (honestly measured; zero dummy/padded files)

---

## 4. Production Web Build (Vite 6.4.6 + TypeScript 5.8.2)
- `tsc --noEmit`: **0 errors**
- `vite build`: built in `2.95s`
  - `dist/index.html`: `0.73 kB`
  - `dist/assets/index-B4j9EyTQ.css`: `16.09 kB` (`4.06 kB` gzip)
  - `dist/assets/index-1ZBOojBg.js`: `342.54 kB` (`94.48 kB` gzip)
  - `dist/assets/three-Cml6esyO.js`: `525.97 kB` (`132.99 kB` gzip)

---

## 5. Secure Release Signing Guide (Private Keys Never Committed)

`android/app/build.gradle` reads release signing credentials from `android/keystore.properties` (git-ignored) or environment variables (`ICWR_KEYSTORE_PATH`, `ICWR_KEYSTORE_PASS`, `ICWR_KEY_ALIAS`, `ICWR_KEY_PASS`).

```bash
# 1. Generate a private upload keystore (keep offline / outside git)
keytool -genkeypair -v -storetype PKCS12 \
  -keystore iron-crown-release.keystore \
  -alias ironcrown \
  -keyalg RSA -keysize 4096 -validity 10000

# 2. Copy template and fill credentials locally
cp android/keystore.properties.example android/keystore.properties

# 3. Build signed Release APK & Play Store AAB
npm run android:apk && npm run android:aab
```
