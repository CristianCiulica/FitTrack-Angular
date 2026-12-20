// Retire workers installed by older native builds without clearing Firebase sessions.
import { appendFileSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = {
  android: 'android/app/src/main/assets/public',
  ios: 'ios/App/App/public',
}[process.env.CAPACITOR_PLATFORM_NAME];

if (directory) {
  copyFileSync('node_modules/@angular/service-worker/safety-worker.js', join(directory, 'ngsw-worker.js'));
}

// The isolated Actions emulator uses web Firebase config and has no OAuth client.
const debugEmulator = process.env.GITHUB_ACTIONS === 'true' && process.env.FITTRACK_DEBUG_NO_OAUTH === '1';
if (process.env.CAPACITOR_PLATFORM_NAME === 'android' && !debugEmulator) {
  const assets = 'android/app/src/main/assets';
  const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
  const configPath = join(assets, 'capacitor.config.json');
  const config = readJson(configPath);
  const services = readJson('android/app/google-services.json');
  const client = services.client.find(entry =>
    entry.client_info.android_client_info.package_name === config.appId);
  const apiKey = client?.api_key?.[0]?.current_key;
  if (!apiKey) throw new Error('Missing Android Firebase API key for ' + config.appId);

  // Firebase restricts the website key by referrer. Use the registered Android client in the APK.
  const firebase = { apiKey, appId: client.client_info.mobilesdk_app_id };
  appendFileSync(join(directory, 'firebase-config.js'),
    `Object.assign(window.__FITTRACK_CONFIG__.firebase, ${JSON.stringify(firebase)});\n`);

  // An old worker may still control the first navigation after an in-place APK update.
  const indexPath = join(directory, 'index.html');
  writeFileSync(indexPath, readFileSync(indexPath, 'utf8')
    .replace('src="firebase-config.js"', 'src="firebase-config.js?ngsw-bypass=true"'));
  config.server = { ...config.server, appStartPath: '/?ngsw-bypass=true' };
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
}
