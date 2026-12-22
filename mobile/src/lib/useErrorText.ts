import { useTranslation } from 'react-i18next';
import { toFailure } from '@/api/client';
import { useLocalized } from '@/i18n';

/** Текст ошибки на текущем языке. */
export function useErrorText(): (error: unknown) => string {
  const { t } = useTranslation();
  const loc = useLocalized();
  return (error) => {
    const failure = toFailure(error);
    if (failure.isNetwork) return t('errors.network');
    if (failure.code === 'UNAUTHORIZED') return t('errors.sessionExpired');
    return failure.localized === null ? t('errors.unknown') : loc(failure.localized);
  };
}
