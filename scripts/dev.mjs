// npm run dev: сервер и Expo в одном окне.
// Expo получает настоящий терминал, иначе он не напечатает QR-код и не примет клавиши.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shell = process.platform === 'win32';
const SERVER_WAIT_MS = 20_000;

for (const dir of ['server', 'mobile']) {
  if (!existsSync(join(root, dir, 'node_modules'))) {
    console.error('Сначала выполните npm run setup');
    process.exit(1);
  }
}

const server = spawn('npm', ['run', 'dev', '--silent'], {
  cwd: join(root, 'server'),
  stdio: ['ignore', 'pipe', 'pipe'],
  shell,
});
let expo = null;

function startExpo() {
  if (expo !== null) return;
  expo = spawn('npx', ['expo', 'start', ...process.argv.slice(2)], { cwd: join(root, 'mobile'), stdio: 'inherit', shell });
  expo.on('exit', (code) => {
    server.kill('SIGTERM');
    process.exitCode = code ?? 0;
  });
}

// Expo стартует после сервера, чтобы адрес и тестовые аккаунты не разорвали QR-код.
const timer = setTimeout(startExpo, SERVER_WAIT_MS);
for (const stream of [server.stdout, server.stderr]) {
  createInterface({ input: stream }).on('line', (line) => {
    console.log(line === '' ? '' : `[сервер] ${line}`);
    if (line.includes('Тестовые аккаунты') || line.includes('запущен')) {
      clearTimeout(timer);
      setTimeout(startExpo, 500);
    }
  });
}
server.on('exit', (code) => {
  clearTimeout(timer);
  if (code !== 0 && code !== null) console.error('[сервер] остановился с ошибкой. Возможно, порт 4000 уже занят.');
  expo?.kill('SIGTERM');
  process.exitCode ??= code ?? 0;
});

// Ctrl+C получают все процессы терминала; здесь только ждём их завершения.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => {
  expo?.kill('SIGTERM');
  server.kill('SIGTERM');
});
