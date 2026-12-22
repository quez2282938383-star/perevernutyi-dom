import * as Haptics from 'expo-haptics';

/** На устройствах без вибромотора вызов отклоняется — это не ошибка. */
const quiet = (job: Promise<void>) => void job.catch(() => undefined);

export const haptic = {
  light: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
