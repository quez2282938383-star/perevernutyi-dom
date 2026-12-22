const mockKv = new Map<string, string>();
const mockServer = new Set<string>();
const mockScheduled: unknown[] = [];
const mockPhone = { granted: true, canAskAgain: true, online: true };

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'p' } } }, executionEnvironment: 'standalone' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: () => undefined,
  setNotificationChannelAsync: async () => null,
  getPermissionsAsync: async () => mockPhone,
  requestPermissionsAsync: async () => mockPhone,
  getExpoPushTokenAsync: async () => ({ data: 'T' }),
  cancelAllScheduledNotificationsAsync: async () => void mockScheduled.splice(0),
  scheduleNotificationAsync: async (n: unknown) => void mockScheduled.push(n),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock('@/lib/reminders', () => ({ planReminders: () => [{ kind: 'tomorrow', at: new Date() }] }));
jest.mock('@/store/auth', () => ({ useAuth: { getState: () => ({ user: { id: 1 }, hasSession: true }) } }));
jest.mock('@/store/tickets', () => ({ useTickets: { getState: () => ({ tickets: [] }) } }));
jest.mock('@/db', () => ({
  kvGet: async (k: string) => mockKv.get(k) ?? null,
  kvSet: async (k: string, v: string | null) => void (v === null ? mockKv.delete(k) : mockKv.set(k, v)),
}));
const mockReach = () => {
  if (!mockPhone.online) throw new Error('NETWORK');
};
jest.mock('@/api', () => ({
  api: {
    addPushToken: async (t: string) => (mockReach(), void mockServer.add(t)),
    removePushToken: async (t: string) => (mockReach(), void mockServer.delete(t)),
  },
}));

import { setupNotifications, switchNotices, useNotices } from '@/lib/notify';

const state = () => ({ on: useNotices.getState().on, server: mockServer.size, reminders: mockScheduled.length });

it('переключатель уведомлений в профиле', async () => {
  await setupNotifications(false);
  expect(state()).toEqual({ on: true, server: 1, reminders: 1 });

  expect(await switchNotices(false)).toBe(true);
  expect(state()).toEqual({ on: false, server: 0, reminders: 0 });
  // Новый заказ не включает то, что человек выключил сам.
  await setupNotifications(true);
  expect(state()).toEqual({ on: false, server: 0, reminders: 0 });

  expect(await switchNotices(true)).toBe(true);
  expect(state()).toEqual({ on: true, server: 1, reminders: 1 });

  await Promise.all([switchNotices(false), switchNotices(true)]);
  expect(state()).toEqual({ on: true, server: 1, reminders: 1 });

  // Выключили без сети: адрес уберётся, когда сервер снова ответит.
  mockPhone.online = false;
  await switchNotices(false);
  expect(state()).toEqual({ on: false, server: 1, reminders: 0 });
  mockPhone.online = true;
  await setupNotifications(false);
  expect(state().server).toBe(0);

  Object.assign(mockPhone, { granted: false, canAskAgain: false });
  expect(await switchNotices(true)).toBe(false);
  expect(state().on).toBe(false);
});
