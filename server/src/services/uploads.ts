import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nanoid } from 'nanoid';
import { ApiError } from '../errors';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const KEY_PATTERN = /^u(\d+)-[\w-]{21}\.(jpg|png)$/;
/** Аватары лежат отдельно от документов: другой префикс, и одно нельзя открыть вместо другого. */
const AVATAR_PATTERN = /^a-[\w-]{21}\.(jpg|png)$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Тип определяется по содержимому файла, а не по заявленному заголовку. */
function detectType(data: Buffer): 'jpg' | 'png' | null {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg';
  return data.subarray(0, 8).equals(PNG_SIGNATURE) ? 'png' : null;
}

/** Приватное хранилище фото документов. Ключ содержит владельца. */
export class UploadStore {
  constructor(private readonly dir: string) {}

  save(userId: number, data: Buffer): Promise<string> {
    return this.write(`u${userId}`, data);
  }

  saveAvatar(data: Buffer): Promise<string> {
    return this.write('a', data);
  }

  private async write(prefix: string, data: Buffer): Promise<string> {
    const type = detectType(data);
    if (type === null) throw new ApiError('FILE_TYPE');
    await mkdir(this.dir, { recursive: true });
    const key = `${prefix}-${nanoid()}.${type}`;
    await writeFile(resolve(this.dir, key), data, { mode: 0o600 });
    return key;
  }

  async belongsTo(key: string, userId: number): Promise<boolean> {
    if (KEY_PATTERN.exec(key)?.[1] !== String(userId)) return false;
    return access(resolve(this.dir, key)).then(
      () => true,
      () => false,
    );
  }

  read(key: string): Promise<{ data: Buffer; mime: string }> {
    return this.load(key, KEY_PATTERN);
  }

  readAvatar(key: string): Promise<{ data: Buffer; mime: string }> {
    return this.load(key, AVATAR_PATTERN);
  }

  private async load(key: string, pattern: RegExp): Promise<{ data: Buffer; mime: string }> {
    if (!pattern.test(key)) throw new ApiError('NOT_FOUND');
    try {
      const data = await readFile(resolve(this.dir, key));
      return { data, mime: key.endsWith('.png') ? 'image/png' : 'image/jpeg' };
    } catch {
      throw new ApiError('NOT_FOUND');
    }
  }

  /** Все фото документов пользователя, даже загруженные, но не попавшие в заказ. */
  async documentsOf(userId: number): Promise<string[]> {
    const files = await readdir(this.dir).catch((): string[] => []);
    return files.filter((name) => KEY_PATTERN.exec(name)?.[1] === String(userId));
  }

  /** Безвозвратное удаление файла; отсутствующий файл — не ошибка. */
  async remove(key: string): Promise<void> {
    if (!KEY_PATTERN.test(key) && !AVATAR_PATTERN.test(key)) return;
    await rm(resolve(this.dir, key), { force: true });
  }
}
