import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { maskPhone } from '@shared/format';
import { useTheme } from '@/theme';
import { Field } from '@/ui/Field';
import { Text } from '@/ui/Text';

interface InputProps {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}

export function PhoneField({ value, onChange, error }: InputProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Field
      label={t('auth.phone')}
      value={value}
      onChangeText={(raw) => onChange(maskPhone(raw))}
      error={error}
      mono
      keyboardType="phone-pad"
      autoComplete="tel"
      textContentType="telephoneNumber"
      right={
        <Text variant="small" font="semibold" color={theme.brassText}>
          KZ
        </Text>
      }
    />
  );
}

export function PasswordField({ label, hint, fresh = false, value, onChange, error }: InputProps & { label: string; hint?: string; fresh?: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(true);
  const action = t(hidden ? 'auth.show' : 'auth.hide');
  return (
    <Field
      label={label}
      {...(hint === undefined ? {} : { hint })}
      value={value}
      onChangeText={onChange}
      error={error}
      secureTextEntry={hidden}
      autoCapitalize="none"
      autoCorrect={false}
      maxLength={72}
      autoComplete={fresh ? 'new-password' : 'current-password'}
      textContentType={fresh ? 'newPassword' : 'password'}
      right={
        <Pressable onPress={() => setHidden(!hidden)} hitSlop={14} accessibilityRole="button" accessibilityLabel={action} style={styles.toggle}>
          <Text variant="desc" color={theme.textSecondary}>
            {action}
          </Text>
        </Pressable>
      }
    />
  );
}

const styles = StyleSheet.create({ toggle: { minHeight: 44, justifyContent: 'center' } });
