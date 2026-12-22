import { Platform } from 'react-native';
import { create } from 'zustand';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { api } from '@/api';
import { kvGet, kvSet } from '@/db';
import i18n from '@/i18n';
import { planReminders } from '@/lib/reminders';
import { useAuth } from '@/store/auth';
import { useTickets } from '@/store/tickets';

const CHANNEL = 'default';
/** Экраны, которые разрешено открывать из уведомления. */
const PATHS = ['/home', '/qr'] as const;
export type NoticePath = (typeof PATHS)[number];

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

async function allowed(ask: boolean): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: i18n.t('notices.channel'),
      importance: AndroidImportance.HIGH,
      lightColor: '#D98A2B',
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !ask || !current.canAskAgain) return current.granted;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Чей аккаунт уже получает уведомления на этот телефон с момента запуска. */
let registeredFor: number | null = null;

/** Адрес этого телефона для уведомлений с сервера. В Expo Go и без проекта EAS их нет. */
async function registerPush(): Promise<void> {
  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient || typeof projectId !== 'string') throw new Error('Expo projectId');
  const { user, hasSession } = useAuth.getState();
  if (!hasSession || user === null || registeredFor === user.id) return;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api.addPushToken(data);
  await kvSet('push_token', data);
  registeredFor = user.id;
}

/** Положение переключателя в профиле. */
export const useNotices = create<{ on: boolean }>(() => ({ on: false }));

/** Человек сам выключил уведомления в профиле. */
const isOff = async () => (await kvGet('notices_off')) === '1';

let setup: Promise<void> = Promise.resolve();

/**
 * ask: показать системный вопрос. Спрашиваем не при запуске, а когда понятно зачем:
 * после первого заказа и при открытии кассы.
 */
export function setupNotifications(ask: boolean): Promise<void> {
  // По очереди: быстрое «Выкл — Вкл» не должно закончиться выключенным адресом на сервере.
  setup = setup.then(() => applyNotifications(ask));
  return setup;
}

async function applyNotifications(ask: boolean): Promise<void> {
  try {
    if (await isOff()) {
      useNotices.setState({ on: false });
      // Сервер мог быть недоступен в момент выключения.
      await dropPush();
      return;
    }
    const on = await allowed(ask);
    useNotices.setState({ on });
    if (!on) return;
    await scheduleReminders();
    await registerPush();
  } catch {
    // Без уведомлений приложение работает как обычно, а при возврате в него попробует ещё раз.
  }
}

/** Переключатель в профиле. false: уведомления запрещены в настройках телефона. */
export async function switchNotices(on: boolean): Promise<boolean> {
  useNotices.setState({ on });
  await kvSet('notices_off', on ? null : '1');
  if (!on) await scheduleReminders();
  await setupNotifications(on);
  return useNotices.getState().on === on;
}

/** Убирает адрес телефона с сервера. Если сервер не ответил, адрес останется для следующей попытки. */
async function dropPush(): Promise<void> {
  const token = await kvGet('push_token');
  if (token === null) return;
  await api.removePushToken(token);
  await kvSet('push_token', null);
  registeredFor = null;
}

/** После выхода из аккаунта чужие уведомления на этот телефон приходить не должны. */
export async function forgetPush(): Promise<void> {
  registeredFor = null;
  const token = await kvGet('push_token');
  if (token === null) return;
  await kvSet('push_token', null);
  await api.removePushToken(token).catch(() => undefined);
}

let queue: Promise<void> = Promise.resolve();

/** Напоминания ставит сам телефон, поэтому они приходят и без интернета. */
export function scheduleReminders(): Promise<void> {
  queue = queue.then(replaceReminders).catch(() => undefined);
  return queue;
}

async function replaceReminders(): Promise<void> {
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (await isOff()) return;
  for (const { kind, at } of planReminders(useTickets.getState().tickets, Date.now())) {
    await Notifications.scheduleNotificationAsync({
      content: { title: i18n.t(`notices.${kind}.title`), body: i18n.t(`notices.${kind}.body`), data: { path: '/qr' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

/** Экран, который просит открыть нажатое уведомление. id отличает одно нажатие от другого. */
export function useNoticePath(): { id: string; path: NoticePath } | null {
  const response = Notifications.useLastNotificationResponse();
  if (response == null) return null;
  const { identifier, content } = response.notification.request;
  const path = PATHS.find((p) => p === content.data?.path);
  return path === undefined ? null : { id: identifier, path };
}
