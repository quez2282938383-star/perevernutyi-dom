// npm run apk: собрать APK на серверах Expo.
// npm run update-app -- "Что изменилось": отправить обновление в уже установленные приложения.
// npm run push-key: загрузить в Expo секретный ключ Firebase.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mobile = join(root, 'mobile');
const readJson = (name) => JSON.parse(readFileSync(join(mobile, name), 'utf8'));
const stop = (text) => {
  console.error(`\n${text}`);
  process.exit(1);
};

const command = process.argv[2];
if (!existsSync(join(mobile, 'node_modules'))) stop('Сначала выполните: npm run setup');

const { expo } = readJson('app.json');
if (!expo.extra?.eas?.projectId) stop('В mobile/app.json нет projectId. Смотрите CONNECT.md, раздел 2.');

if (command === 'apk') {
  if (!existsSync(join(mobile, 'google-services.json'))) stop('Нет файла mobile/google-services.json. Смотрите CONNECT.md, раздел 3.');
  const packages = readJson('google-services.json').client.map((c) => c.client_info.android_client_info.package_name);
  if (!packages.includes(expo.android.package)) stop(`google-services.json создан для другого приложения. Нужно имя пакета ${expo.android.package}.`);
}

// Адрес сервера берётся из eas.json: без него обновлённое приложение не нашло бы сервер.
const env = {
  ...process.env,
  ...readJson('eas.json').build.preview.env,
  // Папка проекта не в git, а сборке нужна и соседняя папка shared/.
  EAS_NO_VCS: '1',
  EAS_PROJECT_ROOT: root,
};

const message = process.argv.slice(3).join(' ').replace(/["%`$\\\r\n]/g, ' ').trim() || 'Обновление';
const args = {
  apk: ['build', '--profile', 'preview', '--platform', 'android'],
  update: ['update', '--channel', 'production', '--environment', 'production', '--platform', 'android', '--message', `"${message}"`],
  'push-key': ['credentials', '--platform', 'android'],
}[command];
if (args === undefined) stop('Команды: npm run apk, npm run update-app, npm run push-key');

if (command !== 'push-key') console.log(`Сервер приложения: ${env.EXPO_PUBLIC_API_URL}\n`);
const run = (list) => spawnSync(`npx --yes eas-cli@latest ${list.join(' ')}`, { cwd: mobile, stdio: 'inherit', shell: true, env }).status ?? 1;

if (run(['whoami']) !== 0 && run(['login']) !== 0) process.exit(1);
process.exit(run(args));
