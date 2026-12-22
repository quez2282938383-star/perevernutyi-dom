export interface TimerState {
  text: string;
  started: boolean;
  finished: boolean;
}

/** Обратный отсчёт посещения. До погашения показывает полное время. */
export function visitTimer(redeemedAt: string | null, minutes: number, now: number): TimerState {
  const totalSec = minutes * 60;
  const elapsed = redeemedAt === null ? 0 : Math.max(0, Math.floor((now - Date.parse(redeemedAt)) / 1000));
  const left = Math.max(0, totalSec - elapsed);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return { text: `${mm}:${ss}`, started: redeemedAt !== null, finished: redeemedAt !== null && left === 0 };
}
