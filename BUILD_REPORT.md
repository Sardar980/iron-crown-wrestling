# BUILD REPORT — IRON CROWN: WRESTLING REVOLUTION
### Android 12–16 Production Artifacts, Sizes & SHA256 Verification

**Application ID:** `com.mobeendigitalsolutions.ironcrownwrestling`  
**Version:** `1.0.0` (`versionCode = 1`)  
**Target Platform:** Android 12 – Android 16 (`minSdkVersion = 31`, `compileSdkVersion = 36`, `targetSdkVersion = 36`)  
**Orientation:** `sensorLandscape` (automatic landscape lock)  
**Build Date:** 2026-12-30  

---

## 1. Android Build Artifacts & SHA256 Checksums

| Artifact | Path | Exact Size | Human Size | Signing Status | SHA256 |
| :--- | :--- | ---: | ---: | :--- | :--- |
| **Debug APK (Installable)** | `release/iron-crown-wrestling-v1.0.0-debug.apk` | 34,387,300 B | 32.79 MB | Debug-signed | `8595ac1f8a95c7b3819753c5a373bf1b9c960f53caf245492a184a77bef3d0f1` |
| **Release APK** | `release/iron-crown-wrestling-v1.0.0-release-unsigned.apk` | 32,590,909 B | 31.08 MB | Unsigned (awaiting keystore) | `45528dcfa86f2357196c7b29501a6f38de4d1367d39d4c4959e1855d8c03f32c` |
| **Release AAB (Play Bundle)** | `release/iron-crown-wrestling-v1.0.0-release-unsigned.aab` | 27,823,856 B | 26.53 MB | Unsigned (awaiting keystore) | `0170dfc1e698aeed855d2713fb28efcc1c45f911d20b27fe35ca18b5ab9233a5` |

---

## 2. Installed Content Size & Asset Breakdown (Zero Padding)

| Content Category | Uncompressed Size | Contents |
| :--- | ---: | :--- |
| Rigged 3D Human Characters (`public/assets/models/`) | 32.0 MB | 26 unique MakeHuman CC0 anatomical `.glb` files (27,428 tris, 23 bones, 1024×1024 PBR each) |
| Original Wrestling Audio (`public/assets/audio/`) | 5.6 MB | 49 MP3 tracks (19 entrance/menu themes, 4 crowd layers, 15 SFX, 11 announcer/referee/commentary clips) |
| Arena PBR Textures (`public/assets/textures/`) | 328 KB | Ring canvas, apron banner, ringside mat |
| Compiled Engine & UI Bundle (`dist/assets/`) | ~810 KB | TypeScript/Vite game engine + Three.js WebGL2 runtime |
| **Total Uncompressed Web/3D Content (`dist/`)** | **~38.0 MB** | **100% genuine gameplay content (zero filler/padding)** |
| **Estimated Installed Footprint on Android** | **~58–68 MB** | APK/AAB unpacked assets + Android WebView shader cache |
| **Optional Downloadable Asset Packs** | **0 MB bundled (supported)** | Clean architecture supports external HD 2K texture/audio DLC packs without bloating base APK |

---

## 3. Release Signing Instructions

Per release security policy, unsigned Release APK and Release AAB binaries are built when production keystore credentials are not configured in the environment. To build Play Store signed artifacts locally or in CI, export:

```bash
export ICWR_KEYSTORE_PATH=/path/to/mobeen-release.jks
export ICWR_KEYSTORE_PASS=<keystore-password>
export ICWR_KEY_ALIAS=<key-alias>
export ICWR_KEY_PASS=<key-password>

cd /home/antigravity/iron-crown-wrestling/android
./gradlew assembleRelease bundleRelease
```

`android/app/build.gradle` automatically enables `signingConfigs.release` when `ICWR_KEYSTORE_PATH` points to an existing keystore file.
