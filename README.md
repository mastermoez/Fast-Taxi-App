# NightCab Android Taxi App

Dark-theme Expo / React Native starter app.

## Included
- Driver demo login
- GPS location permission and map marker
- Manual GPS point updates during a trip
- Trip history saved on device
- Fare calculator (base fare + distance × rate)
- Editable driver name and vehicle plate
- Android APK build profile via EAS

## Run locally
1. Install Node.js (LTS).
2. Extract this folder.
3. Run `npm install`
4. Run `npx expo start`
5. Scan QR with Expo Go, or press `a` to launch Android emulator.

## Build an installable Android APK
1. Create an Expo account and install EAS CLI: `npm install -g eas-cli`
2. In this folder run `eas login`
3. Run `eas build --platform android --profile preview`
4. Follow EAS prompts. When the cloud build finishes, download the APK from the build page.

## Demo login
Any non-empty Driver ID and Password will enter the app. This is only a local demo gate, not secure authentication. Add a real backend before production.

## Notes
- Trip records and driver/vehicle settings persist locally using AsyncStorage.
- GPS map uses device location after permission is granted.
- GPS route collection is manual: tap Update GPS Point to append a point. Continuous/background tracking, route distance calculation, Google Directions, fare payments, cloud sync and real account verification are not implemented yet.
- For production, configure Google Maps platform keys if required by the Android build setup and implement secure authentication / cloud backup.
