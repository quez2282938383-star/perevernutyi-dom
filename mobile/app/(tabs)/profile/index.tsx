import { useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ArrowRight, ChevronRight, User } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { displayPhone } from '@shared/format';
import { isStaff, type Lang } from '@shared/types';
import { switchNotices, useNotices } from '@/lib/notify';
import { useAuth } from '@/store/auth';
import { useSettings, type ThemeName } from '@/store/settings';
import { darkTheme, lightTheme, useTheme } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { OutlineButton } from '@/ui/Buttons';
import { Card, LinkRow, PressCard, SectionLabel } from '@/ui/Card';
import { changeSmoothly } from '@/ui/Curtain';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';

function SettingRow({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Card style={styles.setting}>
      <View style={styles.settingText}>
        <Text variant="title" font="medium">
          {title}
        </Text>
        <Text variant="small" color={theme.textSecondary}>
          {text}
        </Text>
      </View>
      {children}
    </Card>
  );
}

export default function ProfileScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const { lang, setLang, theme: themeName, setTheme } = useSettings();
  const [leaving, setLeaving] = useState(false);
  const notices = useNotices((s) => s.on);

  const openHistory = () => (user === null ? router.push('/auth/login') : router.push('/profile/history'));
  const changeNotices = async (on: boolean) => {
    if (await switchNotices(on)) return;
    Alert.alert(t('profile.notices.blocked'), t('profile.notices.blockedText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.notices.settings'), onPress: () => void Linking.openSettings() },
    ]);
  };
  const askLogout = () =>
    Alert.alert(t('profile.logoutAsk'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.logoutYes'),
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          void signOut().finally(() => setLeaving(false));
        },
      },
    ]);

  return (
    <Screen title={t('profile.title')}>
      {user === null ? (
        <PressCard kind="highlight" label={`${t('profile.guest')}. ${t('profile.login')}`} onPress={() => router.push('/auth/login')}>
          <View style={styles.person}>
            <View style={[styles.guestIcon, { backgroundColor: theme.burgundy, borderColor: theme.burgundyBorder }]}>
              <User size={28} color={theme.onBurgundyAccent} strokeWidth={1.75} />
            </View>
            <View style={styles.flex}>
              <Text variant="title">{t('profile.guest')}</Text>
              <Text variant="small" color={theme.textSecondary}>
                {t('profile.guestText')}
              </Text>
            </View>
            <Text variant="desc" font="semibold" color={theme.brassText}>
              {t('profile.login')}
            </Text>
            <ArrowRight size={16} color={theme.brassText} strokeWidth={2.25} style={styles.loginArrow} />
          </View>
        </PressCard>
      ) : (
        <PressCard kind="highlight" label={`${user.name}. ${t('account.title')}`} onPress={() => router.push('/profile/account')}>
          <View style={styles.person}>
            <Avatar avatar={user.avatar} size={72} />
            <View style={styles.flex}>
              <Text variant="title" size={20}>
                {user.name}
              </Text>
              {isStaff(user.role) && (
                <Text variant="small" color={theme.brassText}>
                  {t(`profile.${user.role}`)}
                </Text>
              )}
              <Text variant="desc" color={theme.textSecondary}>
                {displayPhone(user.phone)}
              </Text>
            </View>
            <ChevronRight size={22} color={theme.textSecondary} strokeWidth={2} />
          </View>
        </PressCard>
      )}

      <SectionLabel>{t('profile.tickets')}</SectionLabel>
      <LinkRow title={t('profile.history')} subtitle={t('profile.historyText')} onPress={openHistory} />

      <SectionLabel>{t('profile.about')}</SectionLabel>
      <LinkRow title={t('profile.mission')} onPress={() => router.push('/profile/mission')} />

      <SectionLabel>{t('profile.settings')}</SectionLabel>
      <View style={styles.settings}>
        <SettingRow title={t('profile.language')} text={t('profile.languageText')}>
          <Toggle<Lang>
            value={lang}
            onChange={(next) => changeSmoothly(theme.bg, () => setLang(next))}
            options={[
              { value: 'kk', label: 'ҚАЗ' },
              { value: 'ru', label: 'РУС' },
            ]}
          />
        </SettingRow>
        <SettingRow title={t('profile.theme')} text={t('profile.themeText')}>
          <Toggle<ThemeName>
            value={themeName}
            onChange={(next) => changeSmoothly((next === 'light' ? lightTheme : darkTheme).bg, () => setTheme(next))}
            options={[
              { value: 'dark', label: t('profile.dark') },
              { value: 'light', label: t('profile.light') },
            ]}
          />
        </SettingRow>
        <SettingRow title={t('profile.notices.title')} text={t('profile.notices.text')}>
          <Toggle<'on' | 'off'>
            value={notices ? 'on' : 'off'}
            onChange={(next) => void changeNotices(next === 'on')}
            options={[
              { value: 'on', label: t('profile.notices.on') },
              { value: 'off', label: t('profile.notices.off') },
            ]}
          />
        </SettingRow>
        <LinkRow title={t('profile.report')} subtitle={t('profile.reportText')} onPress={() => router.push('/profile/report')} />
        <Card style={styles.setting}>
          <Text variant="title" font="medium" color={theme.textSecondary} style={styles.flex}>
            {t('profile.version')}
          </Text>
          <Text variant="desc" font="semibold" color={theme.brassText}>
            {Constants.expoConfig?.version ?? '1.0.0'}
          </Text>
        </Card>
        {user !== null && <OutlineButton tone="logout" title={t('profile.logout')} disabled={leaving} onPress={askLogout} style={styles.logout} />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  guestIcon: { width: 64, height: 64, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  loginArrow: { marginLeft: -8 },
  settings: { gap: 12 },
  setting: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  settingText: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 2 },
  logout: { minHeight: 50, borderRadius: 14 },
});
