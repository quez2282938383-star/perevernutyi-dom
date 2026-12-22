export type Lang = 'ru' | 'kk';

export interface Localized {
  ru: string;
  kk: string;
}

export const TARIFF_CODES = [
  'HOUSE_ADULT',
  'HOUSE_CHILD',
  'HOUSE_BENEFIT',
  'TUNNEL_STD',
  'TUNNEL_GUEST',
  'HOUSE_QUEST',
  'HOUSE_GROUP',
  'TUNNEL_GROUP',
  'PHOTO_FRAME_10x10',
  'PHOTO_FRAME_10x15',
  'PHOTO_SET_2',
] as const;
export type TariffCode = (typeof TARIFF_CODES)[number];

export const PAYMENT_CODES = ['KASPI_QR', 'HALYK_QR', 'CARD_FORTE'] as const;
export type PaymentCode = (typeof PAYMENT_CODES)[number];

export const DOCUMENT_CODES = ['BIRTHDAY', 'DISABILITY', 'PENSION'] as const;
export type DocumentCode = (typeof DOCUMENT_CODES)[number];

export type AttractionCode = 'HOUSE' | 'TUNNEL';
export type TariffGroup = 'TICKETS' | 'PHOTO';
export type RoleCode = 'visitor' | 'cashier' | 'admin';

/** Сотрудники: сканируют и гасят билеты. */
export const isStaff = (role: RoleCode | undefined): boolean => role === 'cashier' || role === 'admin';

export interface Tariff {
  code: TariffCode;
  group: TariffGroup;
  attraction: AttractionCode | null;
  title: Localized;
  subtitle: Localized | null;
  ticketTitle: Localized;
  price: number;
  priceSuffix: Localized | null;
  minQty: number;
  freeCompanion: boolean;
  requiresDocument: boolean;
  requiresHouse: boolean;
  badge: Localized | null;
  sort: number;
}

export interface Exhibit {
  title: Localized;
  text: Localized;
}

export interface HouseLocation {
  code: string;
  sort: number;
  title: Localized;
  short: Localized;
  desc: Localized;
  imageKey: string;
  exhibits: Exhibit[];
}

export interface FaqItem {
  q: Localized;
  a: Localized;
}

export interface SiteSettings {
  phone: string;
  instagram: string;
  dgisUrl: string;
  hoursWeekdays: string;
  hoursWeekend: string;
  /** Дни, когда музей закрыт: «ГГГГ-ММ-ДД». */
  closedDates: string[];
  /** За сколько минут до закрытия прекращается запись на сегодня. */
  lastEntryMin: number;
  /** Номер WhatsApp в формате E.164. */
  whatsapp: string;
  /** Имя бота без «@» или null, если бот не подключён. */
  telegramBot: string | null;
  legend: Localized;
}

export interface SyncContent {
  tariffs: Tariff[];
  locations: HouseLocation[];
  faq: FaqItem[];
  rules: Localized[];
  settings: SiteSettings;
}

export type SyncResponse =
  | { changed: false; version: string }
  | { changed: true; version: string; content: SyncContent };

export type TicketStatus = 'active' | 'used' | 'expired' | 'cancelled';

export interface TicketItem {
  tariffCode: TariffCode;
  title: Localized;
  qty: number;
  unitPrice: number;
  isCompanion: boolean;
}

export interface TicketDto {
  id: string;
  orderNumber: number;
  code: string;
  qrToken: string;
  status: TicketStatus;
  visitDate: string;
  totalKzt: number;
  paymentTitle: string;
  /** false: деньги возьмут на кассе. */
  paid: boolean;
  redeemedAt: string | null;
  houseMin: number | null;
  tunnelMin: number | null;
  items: TicketItem[];
}

export type LookupResult = 'valid' | 'already_used' | 'not_found' | 'invalid' | 'wrong_date';

export interface AdminTicketItem extends TicketItem {
  attraction: AttractionCode | null;
  durationMin: number | null;
  requiresDocument: boolean;
}

export interface AdminDocument {
  id: number;
  type: DocumentCode;
  title: Localized;
  status: 'attached' | 'confirmed';
}

export interface AdminTicketDto {
  id: string;
  orderNumber: number;
  phoneMasked: string;
  paymentTitle: string;
  paid: boolean;
  totalKzt: number;
  visitDate: string;
  redeemedAt: string | null;
  items: AdminTicketItem[];
  documents: AdminDocument[];
}

export interface LookupResponse {
  result: LookupResult;
  ticket: AdminTicketDto | null;
}

export interface UserDto {
  id: number;
  name: string;
  phone: string;
  role: RoleCode;
  /** Имя файла аватара (`/avatars/<имя>`) или null. */
  avatar: string | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: UserDto;
}

export interface ApiErrorBody {
  error: { code: string; message: Localized };
}
