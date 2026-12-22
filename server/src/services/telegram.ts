import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client';
import { ApiError } from '../errors';
import { readConfig, writeConfig } from './appConfig';
import type { ResetService } from './resets';

const POLL_SEC = 25;
const RESET_MINUTES = 15;

const chatsSchema = z.array(z.object({ id: z.number(), name: z.string() }));
type Chat = z.infer<typeof chatsSchema>[number];

const updateSchema = z.object({
  update_id: z.number(),
  message: z
    .object({
      chat: z.object({ id: z.number(), type: z.string() }),
      from: z.object({ id: z.number(), first_name: z.string().default('') }).optional(),
      text: z.string().optional(),
      contact: z.object({ phone_number: z.string(), user_id: z.number().optional() }).optional(),
    })
    .optional(),
});
type Update = z.infer<typeof updateSchema>;

export interface TelegramStatus {
  bot: string | null;
  link: string | null;
  chats: Chat[];
  /** Последняя ошибка связи, понятная человеку. */
  problem: string | null;
}

const ASK =
  'Здравствуйте! Чтобы получить код для нового пароля, нажмите кнопку ниже и поделитесь своим номером телефона.\n\n' +
  'Сәлеметсіз бе! Жаңа құпиясөз кодын алу үшін төмендегі түймені басып, телефон нөміріңізбен бөлісіңіз.';

/**
 * Бот выдаёт коды восстановления и присылает администраторам уведомления.
 * Сам спрашивает у Telegram новые сообщения, поэтому публичный адрес серверу не нужен.
 */
export class TelegramBot {
  private stopper: AbortController | null = null;
  private problem: string | null = null;

  constructor(
    private readonly db: Db,
    private readonly resets: ResetService,
    private readonly base = 'https://api.telegram.org',
  ) {}

  private async call(token: string, method: string, body: object, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout((POLL_SEC + 15) * 1000);
    const response = await fetch(`${this.base}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
    });
    const data = z
      .object({ ok: z.boolean(), result: z.unknown().optional(), error_code: z.number().optional() })
      .parse(await response.json());
    if (!data.ok) throw new TelegramError(data.error_code ?? response.status);
    return data.result;
  }

  /** Запуск при старте сервера и после подключения ключа. */
  async start(): Promise<void> {
    this.stop();
    const token = await readConfig(this.db, 'telegram_token');
    if (token === null) return;
    const stopper = new AbortController();
    this.stopper = stopper;
    void this.poll(token, stopper.signal);
  }

  stop(): void {
    this.stopper?.abort();
    this.stopper = null;
    this.problem = null;
  }

  private async poll(token: string, signal: AbortSignal): Promise<void> {
    let offset = 0;
    while (!signal.aborted) {
      try {
        const raw = await this.call(token, 'getUpdates', { offset, timeout: POLL_SEC, allowed_updates: ['message'] }, signal);
        this.problem = null;
        for (const item of z.array(z.unknown()).parse(raw)) {
          const parsed = updateSchema.safeParse(item);
          if (!parsed.success) {
            const id = z.object({ update_id: z.number() }).safeParse(item);
            if (id.success) offset = id.data.update_id + 1;
            continue;
          }
          offset = parsed.data.update_id + 1;
          // Ошибка одного сообщения не должна останавливать бота.
          await this.handle(token, parsed.data).catch(() => undefined);
        }
      } catch (error) {
        if (signal.aborted) return;
        const code = error instanceof TelegramError ? error.code : 0;
        if (code === 401) {
          this.problem = 'Ключ бота больше не действует. Вставьте новый';
          return;
        }
        this.problem = code === 409 ? 'Этот бот уже запущен на другом компьютере' : 'Нет связи с Telegram, пробую ещё раз';
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  }

  private async handle(token: string, { message }: Update): Promise<void> {
    if (message === undefined || message.chat.type !== 'private' || message.from === undefined) return;
    const chatId = message.chat.id;
    const say = (text: string, extra: object = {}) => this.call(token, 'sendMessage', { chat_id: chatId, text, ...extra });

    const link = /^\/start admin_([\w-]+)$/.exec(message.text ?? '')?.[1];
    if (link !== undefined) {
      if (link !== (await readConfig(this.db, 'telegram_link'))) {
        await say('Ссылка устарела. Откройте новую в админ-панели, раздел «Уведомления».');
        return;
      }
      const chats = (await this.chats()).filter((c) => c.id !== chatId);
      await writeConfig(this.db, 'telegram_chats', JSON.stringify([...chats, { id: chatId, name: message.from.first_name || 'Без имени' }]));
      await writeConfig(this.db, 'telegram_link', newLink());
      await say('Готово! Сюда будут приходить новые заказы и сообщения об ошибках.');
      return;
    }

    const { contact } = message;
    if (contact === undefined) {
      await say(ASK, {
        reply_markup: {
          keyboard: [[{ text: '📱 Отправить номер / Нөмірді жіберу', request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      });
      return;
    }
    // Переслать можно и чужой контакт. Свой номер подтверждает только совпадение владельца.
    if (contact.user_id !== message.from.id) {
      await say('Нужен ваш собственный номер. Нажмите кнопку «Отправить номер».\nӨз нөміріңіз керек. «Нөмірді жіберу» түймесін басыңыз.');
      return;
    }
    const digits = contact.phone_number.replace(/\D/g, '');
    const user = await this.resets.findVisitor(`+${digits}`);
    const done = { reply_markup: { remove_keyboard: true } };
    if (user === null) {
      await say('Аккаунта с этим номером нет. Зарегистрируйтесь в приложении.\nБұл нөмірмен аккаунт жоқ. Қолданбада тіркеліңіз.', done);
      return;
    }
    if (user === 'staff') {
      await say('Это аккаунт сотрудника. Новый пароль задаст администратор.\nБұл қызметкер аккаунты. Жаңа құпиясөзді әкімші орнатады.', done);
      return;
    }
    const code = await this.resets.issue(user.id, RESET_MINUTES, true);
    await say(
      code === null
        ? 'Код уже отправлен. Новый можно запросить через минуту.\nКод жіберілді. Жаңасын бір минуттан кейін сұрауға болады.'
        : `Код: ${code}\nВведите его в приложении. Действует ${RESET_MINUTES} минут. Никому его не сообщайте.\n\nКодты қолданбаға енгізіңіз. ${RESET_MINUTES} минут жарамды. Ешкімге айтпаңыз.`,
      done,
    );
  }

  private async chats(): Promise<Chat[]> {
    return chatsSchema.parse(JSON.parse((await readConfig(this.db, 'telegram_chats')) ?? '[]'));
  }

  async connect(token: string): Promise<TelegramStatus> {
    let bot: string;
    try {
      bot = z.object({ username: z.string() }).parse(await this.call(token, 'getMe', {})).username;
    } catch {
      throw new ApiError('TELEGRAM_FAILED');
    }
    await writeConfig(this.db, 'telegram_token', token);
    await writeConfig(this.db, 'telegram_bot', bot);
    await writeConfig(this.db, 'telegram_link', newLink());
    await writeConfig(this.db, 'telegram_chats', '[]');
    await this.start();
    return this.status();
  }

  async disconnect(): Promise<TelegramStatus> {
    this.stop();
    for (const key of ['telegram_token', 'telegram_bot', 'telegram_link', 'telegram_chats'] as const) {
      await writeConfig(this.db, key, null);
    }
    return this.status();
  }

  async removeChat(id: number): Promise<TelegramStatus> {
    await writeConfig(this.db, 'telegram_chats', JSON.stringify((await this.chats()).filter((c) => c.id !== id)));
    return this.status();
  }

  async status(): Promise<TelegramStatus> {
    const bot = await readConfig(this.db, 'telegram_bot');
    const link = await readConfig(this.db, 'telegram_link');
    return {
      bot,
      link: bot === null || link === null ? null : `https://t.me/${bot}?start=admin_${link}`,
      chats: await this.chats(),
      problem: this.problem,
    };
  }

  /** Сообщение всем подключённым администраторам. */
  async notify(text: string): Promise<void> {
    const token = await readConfig(this.db, 'telegram_token');
    if (token === null) return;
    await Promise.allSettled(
      (await this.chats()).map((chat) => this.call(token, 'sendMessage', { chat_id: chat.id, text: text.slice(0, 4000) })),
    );
  }
}

class TelegramError extends Error {
  constructor(readonly code: number) {
    super(`telegram ${code}`);
  }
}

const newLink = () => randomBytes(12).toString('base64url');
