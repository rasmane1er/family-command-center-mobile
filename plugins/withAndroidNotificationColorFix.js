const { withAndroidManifest } = require('@expo/config-plugins');

// expo-notifications (the `color` option) and @react-native-firebase/messaging
// (its own manifest, defaulting to white) both declare the default notification
// colour, and Android's manifest merger stops the build unless one says it wins.
const NAME = 'com.google.firebase.messaging.default_notification_color';

module.exports = function withAndroidNotificationColorFix(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    const application = manifest.application[0];
    application['meta-data'] = application['meta-data'] ?? [];
    let item = application['meta-data'].find((m) => m.$['android:name'] === NAME);
    if (!item) {
      item = { $: { 'android:name': NAME } };
      application['meta-data'].push(item);
    }
    item.$['android:resource'] = '@color/notification_icon_color';
    item.$['tools:replace'] = 'android:resource';
    return config;
  });
};
