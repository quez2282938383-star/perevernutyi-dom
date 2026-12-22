import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';
import { maskPhone, phoneToE164 } from '@shared/format';
import type { UserDto } from '@shared/types';
import { api } from '@/api';
import { haptic } from '@/lib/haptics';
import { openPrivacy } from '@/lib/links';
import { pickAvatar, type PhotoSource } from '@/lib/photo';
import { useErrorText } from '@/lib/useErrorText';
import { PasswordField, PhoneField } from '@/screens/AuthFields';
import { useAuth } from '@/store/auth';
import { useTheme } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { PrimaryButton } from '@/ui/Buttons';
import { Card, LinkRow } from '@/ui/Card';
import { ErrorBanner, Field } from '@/ui/Field';
import { Press } from '@/ui/Press';
import { goBack, Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

function AvatarEditor({ user }: { user: UserDto }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const setUser = useAuth((s) => s.setUser);

  const change = useMutation({
    mutationFn: async (uri: string | null) => setUser(await (uri === null ? api.removeAvatar() : api.uploadAvatar(uri))),
    onSuccess: haptic.success,
    onError: haptic.error,
  });
  const pick = async (source: PhotoSource) => {
    try {
      const result = await pickAvatar(source);
      if (result.kind === 'ok') change.mutate(result.uri);
      if (result.kind === 'denied') Alert.alert(t('tickets.noCamera'));
    } catch {
      Alert.alert(t('tickets.photoFailed'));
    }
  };
  // На Android в окне помещается не больше трёх кнопок, поэтому «Удалить» стоит отдельно.
  const choose = () =>
    Alert.alert(t('account.photo'), undefined, [
      { text: t('tickets.takePhoto'), onPress: () => void pick('camera') },
      { text: t('tickets.fromGallery'), onPress: () => void pick('gallery') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);

  return (
    <View style={styles.avatar}>
      <Press onPress={choose} disabled={change.isPending} accessibilityRole="button" accessibilityLabel={t('account.photo')}>
        <Avatar avatar={user.avatar} size={112} />
        <View style={[styles.badge, { backgroundColor: theme.brass, borderColor: theme.bg }]}>
          {change.isPending ? <ActivityIndicator size="small" color={theme.onBrass} /> : <Camera size={18} color={theme.onBrass} strokeWidth={2} />}
        </View>
      </Press>
      {user.avatar !== null && (
        <Press onPress={() => change.mutate(null)} disabled={change.isPending} accessibilityRole="button" style={styles.remove}>
          <Text variant="desc" color={theme.textSecondary}>
            {t('account.removePhoto')}
          </Text>
        </Press>
      )}
      {change.isError && <ErrorBanner text={errorText(change.error)} />}
    </View>
  );
}

function AccountForm({ user }: { user: UserDto }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const errorText = useErrorText();
  const setUser = useAuth((s) => s.setUser);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(maskPhone(user.phone));
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const cleanName = name.trim();
  const e164 = phoneToE164(phone);
  const phoneChanged = e164 !== user.phone;
  const errors = {
    name: cleanName.length < 2 || cleanName.length > 40 ? t('auth.errName') : null,
    phone: e164 === null ? t('auth.errPhone') : null,
    password: phoneChanged && password === '' ? t('auth.errPassword') : null,
  };
  const shown = (key: keyof typeof errors) => (submitted ? errors[key] : null);

  const save = useMutation({
    mutationFn: async (data: { name: string; phone: string; password?: string }) => setUser(await api.updateProfile(data)),
    onSuccess: () => {
      haptic.success();
      goBack();
    },
    onError: haptic.error,
  });
  const submit = () => {
    setSubmitted(true);
    if (e164 === null || Object.values(errors).some((e) => e !== null)) return;
    save.mutate({ name: cleanName, phone: e164, ...(phoneChanged ? { password } : {}) });
  };

  return (
    <Card>
      <Text variant="section" color={theme.brassText}>
        {t('auth.data')}
      </Text>
      <Field label={t('auth.name')} value={name} onChangeText={setName} error={shown('name')} maxLength={40} autoComplete="name" textContentType="name" />
      <PhoneField value={phone} onChange={setPhone} error={shown('phone')} />
      {phoneChanged && (
        <Animated.View entering={FadeIn.duration(180)}>
          <PasswordField label={t('auth.password')} value={password} onChange={setPassword} error={shown('password')} />
          <Text variant="small" color={theme.textSecondary} style={styles.hint}>
            {t('account.phoneHint')}
          </Text>
        </Animated.View>
      )}
      {save.isError && <ErrorBanner text={errorText(save.error)} />}
      <PrimaryButton
        title={t('account.save')}
        icon="check"
        onPress={submit}
        loading={save.isPending}
        disabled={cleanName === user.name && !phoneChanged}
        style={styles.save}
      />
    </Card>
  );
}

/** Мой профиль: фото, имя, номер, политика и удаление аккаунта. */
export default function AccountScreen() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  if (user === null) return <Redirect href="/profile" />;
  return (
    <Screen title={t('account.title')}>
      <AvatarEditor user={user} />
      <AccountForm user={user} />
      <View style={styles.links}>
        <LinkRow title={t('account.password')} onPress={() => router.push('/profile/password')} />
        <LinkRow title={t('account.privacy')} role="link" external onPress={() => void openPrivacy()} />
        <LinkRow title={t('account.delete')} onPress={() => router.push('/profile/delete')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', marginTop: 4, marginBottom: 20 },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 38, height: 38, borderRadius: 19, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  remove: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginTop: 6 },
  hint: { marginTop: 8 },
  save: { marginTop: 20 },
  links: { gap: 12, marginTop: 24 },
});
