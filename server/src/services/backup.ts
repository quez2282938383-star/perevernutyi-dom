import { copyFile, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const KEEP = 30;
const NAME = /^pd-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const stamp = (now: Date) => {
  const p = (v: number) => String(v).padStart(2, '0');
  return `pd-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}-${p(now.getMinutes())}`;
};

const takenAt = (name: string): number => {
  const [y = 0, mo = 1, d = 1, h = 0, mi = 0] = name.match(/\d+/g)?.map(Number) ?? [];
  return new Date(y, mo - 1, d, h, mi).getTime();
};

/**
 * Копии встроенной базы вне папки проекта. Рядом кладётся файл с секретами:
 * без него восстановленные QR-билеты не прошли бы проверку подписи.
 */
export class BackupService {
  constructor(
    readonly dir: string,
    private readonly dump: () => Promise<Blob>,
    private readonly secretFiles: string[],
  ) {}

  async list(): Promise<string[]> {
    const names = await readdir(this.dir).catch((): string[] => []);
    return names.filter((n) => NAME.test(n)).sort();
  }

  async create(now = new Date()): Promise<string> {
    const name = stamp(now);
    // Сначала временная папка: прерванная копия не притворится готовой.
    const draft = join(this.dir, `${name}.tmp`);
    await rm(draft, { recursive: true, force: true });
    await mkdir(draft, { recursive: true, mode: 0o700 });
    await writeFile(join(draft, 'db.tar.gz'), Buffer.from(await (await this.dump()).arrayBuffer()), { mode: 0o600 });
    for (const file of this.secretFiles) {
      if (existsSync(file)) await copyFile(file, join(draft, file.split(/[\\/]/).pop() ?? 'file'));
    }
    await rm(join(this.dir, name), { recursive: true, force: true });
    await rename(draft, join(this.dir, name));
    for (const old of (await this.list()).slice(0, -KEEP)) await rm(join(this.dir, old), { recursive: true, force: true });
    return name;
  }

  /** Раз в сутки; пропущенная из-за выключенного компьютера копия делается при запуске. */
  async createIfDue(now = new Date()): Promise<string | null> {
    const last = (await this.list()).at(-1);
    return last !== undefined && now.getTime() - takenAt(last) < DAY_MS ? null : this.create(now);
  }
}
