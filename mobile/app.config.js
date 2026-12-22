const fs = require('node:fs');
const path = require('node:path');

/**
 * Дополняет app.json тем, что появляется позже, когда подключены Expo и Firebase:
 * - extra.eas.projectId в app.json включает обновления без новой сборки и уведомления с сервера;
 * - google-services.json рядом с этим файлом включает уведомления на Android.
 */
module.exports = ({ config }) => {
  const projectId = config.extra?.eas?.projectId;
  const google = path.join(__dirname, 'google-services.json');
  return {
    ...config,
    // Обновление подходит только сборкам с той же версией приложения.
    runtimeVersion: { policy: 'appVersion' },
    updates: projectId ? { url: `https://u.expo.dev/${projectId}`, requestHeaders: { 'expo-channel-name': 'production' } } : { enabled: false },
    android: { ...config.android, ...(fs.existsSync(google) ? { googleServicesFile: './google-services.json' } : {}) },
  };
};
