// npm run setup: ставит зависимости server/ и mobile/ и создаёт server/.env.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Нужен Node.js 22.13 или новее, сейчас ${process.versions.node}. Скачайте LTS на https://nodejs.org`);
  process.exit(1);
}

for (const dir of ['server', 'mobile']) {
  console.log(`\nУстанавливаю зависимости: ${dir}/`);
  const result = spawnSync('npm', ['install', '--no-fund', '--no-audit'], {
    cwd: join(root, dir),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error(`\nНе получилось установить зависимости в ${dir}/. Проверьте интернет и повторите npm run setup.`);
    process.exit(result.status ?? 1);
  }
}

const env = join(root, 'server', '.env');
if (existsSync(env)) {
  console.log('\nserver/.env уже есть, оставляю как есть.');
} else {
  copyFileSync(join(root, '.env.example'), env);
  console.log('\nСоздан server/.env.');
}
console.log('\nГотово. Запуск: npm run dev');
