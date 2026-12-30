# BUILD REPORT — IRON CROWN: WRESTLING REVOLUTION v1.1.0

**Brand:** IRON CROWN: WRESTLING REVOLUTION  
**Creator:** Sardar Mobeen • Mobeen Digital Solutions  
**Package ID:** `com.mobeendigitalsolutions.ironcrownwrestling`  
**Version:** `1.1.0` (`versionCode 2`)  
**Target Android Support:** Android 12–16 (`minSdkVersion = 31`, `compileSdkVersion = 36`, `targetSdkVersion = 36`, `screenOrientation = sensorLandscape`)  
**Backup Preserved:** Git tag `v1.0.0` and branch `backup/v1.0.0` remain intact and unmodified.

---

## 1. Exact Release Artifact Sizes & SHA256 Checksums

| Artifact File | Type | Exact Size (Bytes) | Size (MB) | SHA256 Checksum | Signing Status |
| :--- | :--- | ---: | ---: | :--- | :--- |
| `release/iron-crown-wrestling-v1.1.0-debug.apk` | Debug APK (sideload test) | 41,928,878 | 39.99 MB | `7c3564627499ea4b79934bbcecb11f0df90c10a5d3ea0f1a40bc39b059f4087c` | **PASS** (Debug keystore, APK Signature Scheme v2) |
| `release/iron-crown-wrestling-v1.1.0-release-unsigned.apk` | Release APK (unsigned) | 40,069,987 | 38.21 MB | `54bb727bdf74fa14524c0b591ce8bb217c7f09622b9f9588d009bc8da4bb9767` | **UNSIGNED** (No private release keystore in VM) |
| `release/iron-crown-wrestling-v1.1.0-release-unsigned.aab` | Play Store App Bundle (unsigned) | 35,227,942 | 33.60 MB | `232e85935af74c3a2a881031882890e3938a64ba4d4c62ba5ebb8da16f365ae1` | **UNSIGNED** (Sign with upload key before Play upload) |

---

## 2. Footprint Breakdown (Base APK vs Optional HD Asset Packs — ZERO Fake Padding)

| Component | Exact Measured Size (Bytes) | Size (MB) | Notes |
| :--- | ---: | ---: | :--- |
| Base Production Web Bundle (`dist/`, uncompressed) | 66,578,209 | 63.49 MB | 28 GLBs (53.82 MB), 66 alt skins (1.88 MB), 49 audio MP3s (5.50 MB), Brand Kit, 7 Posters, JS/CSS |
| Base APK Download Size (`release-unsigned.apk`) | 40,069,987 | 38.21 MB | Compressed Android APK ready for signing |
| Base AAB Size (`release-unsigned.aab`) | 35,227,942 | 33.60 MB | Play Store bundle |
| Optional Pack: `roster_hd` (66 files — 2K PNG Albedo & 1K Normals) | 104,236,396 | 99.41 MB | SHA256 `dde4ce244e70fd4b819a1d8290ed5d464c0c871a92e57620098cfc51380fec4d` |
| Optional Pack: `arenas_hd` (4 files — 2K Stadium/TV Canvas PBR) | 15,080,147 | 14.38 MB | SHA256 `0172542767a3604d77085455f69d8cd313e9d79ec014516fee8587b57d46a92a` |
| Optional Pack: `events_posters` (29 files — 7x 4K Landscape/Portrait/Square/Wallpaper) | 14,897,079 | 14.21 MB | SHA256 `59a0c793d34e63a443caa5e490b42e5f8b5ccde14f3cc20403ca88e3a179d602` |
| Optional Pack: `audio_broadcast` (50 files — Themes, Crowd & Labeled Synth Voices) | 5,763,317 | 5.50 MB | SHA256 `193aed8eec6b2b365c9c5a534d8fd6ef2f45423a9371a72f1891bbcb6e766cc4` |
| Optional Pack: `hardcore_pack` (4 files — Kendo, Sledgehammer, Steel/Wood PBR) | 1,007,071 | 0.96 MB | SHA256 `8a241bb79cc0033d25c6a621d4c343a8b25c684cc7aac62bc2ddb313cde8d256` |
| Optional Pack: `mocap_anims` (1 file — Extended Keyframe Choreography JSON) | 7,777 | 0.01 MB | SHA256 `1e01d1bf6039420493c9b6f854e0fa5ee53f6850bb70d1c30e7307e05926aa40` |
| **Total Optional Downloadable Asset Packs** | **140,991,787** | **134.46 MB** | **Honest Reporting:** Genuine real assets only; does NOT reach 1.5 GB and contains zero dummy/duplicate padding. |
| **Total Combined Uncompressed Content (Base + All 6 Packs)** | **207,569,996** | **197.95 MB** | Expandable via `AssetPackManager` manifest to 1.5 GB–2.0 GB+ when additional real 4K/recorded studio packs are published. |

---

## 3. Android 12–16 Binary Inspection Audit (Raw Tool Results)

| Verification Tool | Command / Target | Exact Observed Result | Status |
| :--- | :--- | :--- | :--- |
| `apkanalyzer apk summary` | `iron-crown-wrestling-v1.1.0-debug.apk` | `com.mobeendigitalsolutions.ironcrownwrestling` • `versionCode 2` • `versionName 1.1.0` | **PASS** |
| `apkanalyzer manifest` | `min-sdk` / `target-sdk` | `minSdk=31` (Android 12), `targetSdk=36` (Android 16) | **PASS** |
| Native ABIs (`unzip -l`) | Check for `lib/*/*.so` in APK | `SO_COUNT=0` (No `.so` native libraries — pure Java/Kotlin + WebGL2 Capacitor WebView app; runs universally on `arm64-v8a`, `armeabi-v7a`, `x86_64`) | **PASS (Universal / 0 `.so`)** |
| 16 KB ELF Page Alignment (`readelf`) | Inspect `.so` LOAD segment alignment | `0` native `.so` libraries exist inside the APK/AAB | **NOT APPLICABLE** |
| `zipalign -c 4` | Debug APK & Unsigned Release APK | `DEBUG_ZIPALIGN=OK`, `RELEASE_ZIPALIGN=OK` | **PASS** |
| `apksigner verify --verbose` | `iron-crown-wrestling-v1.1.0-debug.apk` | `Verifies` — APK Signature Scheme v2: `true`, Signers: `1` | **PASS** |
| `apksigner verify --verbose` | `iron-crown-wrestling-v1.1.0-release-unsigned.apk` | `DOES NOT VERIFY` (`ERROR: Missing META-INF/MANIFEST.MF`) — expected because no release keystore exists in VM | **EXPECTED UNSIGNED** |

---

## 4. Secure Release Signing Guide (NEVER Commit Keystores)

`.gitignore` explicitly excludes `*.jks`, `*.keystore`, `keystore.properties`, and `android/keystore.properties`. A clean template is provided at `android/keystore.properties.example`.

### Step 1 — Generate Your Private Release Keystore
```bash
keytool -genkeypair -v \
  -keystore ~/iron-crown-release.jks \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -alias iron-crown-upload \
  -dname "CN=Sardar Mobeen, OU=Mobeen Digital Solutions, O=Mobeen Digital Solutions, L=Islamabad, C=PK"
```

### Step 2 — Configure `android/keystore.properties` (Local Only)
```bash
cp android/keystore.properties.example android/keystore.properties
# Edit storeFile, storePassword, keyAlias, and keyPassword inside android/keystore.properties
```
*(Or export `ICWR_KEYSTORE_PATH`, `ICWR_KEYSTORE_PASS`, `ICWR_KEY_ALIAS`, `ICWR_KEY_PASS` in CI/CD.)*

### Step 3 — Build & Verify Signed Release APK + AAB
```bash
npm run android:apk
npm run android:aab
/opt/android-sdk/build-tools/35.0.0/apksigner verify --verbose android/app/build/outputs/apk/release/app-release.apk
```
