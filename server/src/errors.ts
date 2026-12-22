import type { ApiErrorBody, Localized } from '../../shared/types';

const MESSAGES = {
  VALIDATION: { status: 422, ru: 'Проверьте заполнение полей', kk: 'Өрістердің толтырылуын тексеріңіз' },
  UNAUTHORIZED: { status: 401, ru: 'Войдите в аккаунт', kk: 'Аккаунтқа кіріңіз' },
  FORBIDDEN: { status: 403, ru: 'Недостаточно прав для этого действия', kk: 'Бұл әрекетке құқығыңыз жеткіліксіз' },
  NOT_FOUND: { status: 404, ru: 'Не найдено', kk: 'Табылмады' },
  INVALID_CREDENTIALS: {
    status: 401,
    ru: 'Неверный номер телефона или пароль',
    kk: 'Телефон нөмірі немесе құпиясөз қате',
  },
  WRONG_PASSWORD: { status: 403, ru: 'Неверный пароль', kk: 'Құпиясөз қате' },
  TOO_MANY_ATTEMPTS: {
    status: 429,
    ru: 'Слишком много попыток, попробуйте через 15 минут',
    kk: 'Әрекет саны тым көп, 15 минуттан кейін қайталап көріңіз',
  },
  RATE_LIMITED: {
    status: 429,
    ru: 'Слишком много запросов, попробуйте чуть позже',
    kk: 'Сұраныс тым көп, сәл кейінірек қайталап көріңіз',
  },
  PHONE_TAKEN: {
    status: 409,
    ru: 'Этот номер телефона уже зарегистрирован',
    kk: 'Бұл телефон нөмірі тіркелген',
  },
  RULES_NOT_ACCEPTED: {
    status: 422,
    ru: 'Подтвердите правила и ограничения',
    kk: 'Ережелер мен шектеулерді растаңыз',
  },
  GROUP_MIN_10: {
    status: 422,
    ru: 'Групповой тариф действует от 10 человек',
    kk: 'Топтық тариф 10 адамнан бастап қолданылады',
  },
  DOCUMENT_REQUIRED: {
    status: 422,
    ru: 'Прикрепите фото льготного документа',
    kk: 'Жеңілдік құжатының фотосын тіркеңіз',
  },
  CART_EMPTY: { status: 422, ru: 'Выберите хотя бы один билет', kk: 'Кемінде бір билет таңдаңыз' },
  DATE_CLOSED: { status: 422, ru: 'В этот день музей закрыт. Выберите другую дату', kk: 'Бұл күні музей жабық. Басқа күнді таңдаңыз' },
  DATE_LATE: {
    status: 422,
    ru: 'На сегодня запись уже закрыта. Выберите другой день',
    kk: 'Бүгінге жазылу жабылды. Басқа күнді таңдаңыз',
  },
  CHANGE_TOO_LATE: {
    status: 409,
    ru: 'Изменить билет можно до конца дня накануне визита',
    kk: 'Билетті келу күнінің алдындағы күннің соңына дейін өзгертуге болады',
  },
  CANCEL_PAID: {
    status: 409,
    ru: 'Билет уже оплачен. Для возврата денег свяжитесь с нами',
    kk: 'Билет төленген. Ақшаны қайтару үшін бізге хабарласыңыз',
  },
  NOT_PAID: { status: 409, ru: 'Сначала примите оплату', kk: 'Алдымен төлемді қабылдаңыз' },
  PRICE_CHANGED: {
    status: 409,
    ru: 'Цены обновились. Проверьте сумму и оформите ещё раз',
    kk: 'Бағалар жаңарды. Соманы тексеріп, қайта рәсімдеңіз',
  },
  RESET_CODE_INVALID: {
    status: 422,
    ru: 'Код неверный или устарел. Запросите новый',
    kk: 'Код қате немесе мерзімі өткен. Жаңасын сұраңыз',
  },
  ACCOUNT_DISABLED: { status: 403, ru: 'Доступ отключён администратором', kk: 'Қолжетімділікті әкімші өшірген' },
  STAFF_SELF: { status: 409, ru: 'Свой аккаунт так изменить нельзя', kk: 'Өз аккаунтыңызды бұлай өзгертуге болмайды' },
  STAFF_ONLY_ADMIN: { status: 422, ru: 'У сотрудника пароль меняет администратор', kk: 'Қызметкердің құпиясөзін әкімші өзгертеді' },
  TELEGRAM_FAILED: { status: 422, ru: 'Telegram не принял ключ. Скопируйте его ещё раз', kk: 'Telegram кілтті қабылдамады. Оны қайта көшіріңіз' },
  VISIT_DATE_INVALID: {
    status: 422,
    ru: 'Выберите дату посещения в пределах 14 дней',
    kk: 'Келу күнін 14 күн ішінен таңдаңыз',
  },
  PAYMENT_NOT_CONFIGURED: {
    status: 503,
    ru: 'Не настроено — заполните ключи в .env',
    kk: 'Бапталмаған — .env файлындағы кілттерді толтырыңыз',
  },
  FILE_TYPE: {
    status: 415,
    ru: 'Подойдёт только фото в формате JPG или PNG',
    kk: 'Тек JPG немесе PNG пішіміндегі фото жарайды',
  },
  FILE_TOO_LARGE: { status: 413, ru: 'Фото больше 8 МБ', kk: 'Фото 8 МБ-тан үлкен' },
  ALREADY_USED: { status: 409, ru: 'Билет уже использован', kk: 'Билет пайдаланылған' },
  WRONG_DATE: { status: 409, ru: 'Билет на другую дату', kk: 'Билет басқа күнге арналған' },
  TICKET_INACTIVE: { status: 409, ru: 'Билет недействителен', kk: 'Билет жарамсыз' },
  DOCUMENT_NOT_CONFIRMED: {
    status: 409,
    ru: 'Сначала подтвердите льготный документ',
    kk: 'Алдымен жеңілдік құжатын растаңыз',
  },
  INTERNAL: { status: 500, ru: 'Ошибка сервера, попробуйте ещё раз', kk: 'Сервер қатесі, қайталап көріңіз' },
} as const;

export type ErrorCode = keyof typeof MESSAGES;

export class ApiError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    readonly details: Record<string, string> = {},
  ) {
    super(code);
    this.status = MESSAGES[code].status;
  }

  toBody(): ApiErrorBody & { error: { details?: Record<string, string> } } {
    const { ru, kk } = MESSAGES[this.code];
    const message: Localized = { ru, kk };
    const hasDetails = Object.keys(this.details).length > 0;
    return { error: { code: this.code, message, ...(hasDetails ? { details: this.details } : {}) } };
  }
}
