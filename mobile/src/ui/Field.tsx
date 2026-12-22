import type { ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { FONTS, useTheme } from '@/theme';
import { Text } from './Text';

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  mono?: boolean;
  right?: ReactNode;
}

export function Field({ label, hint, error, mono = false, right, multiline, style, ...input }: FieldProps) {
  const theme = useTheme();
  const hasError = error !== undefined && error !== null;
  return (
    <View style={styles.field}>
      <View style={styles.labels}>
        <Text variant="desc" color={theme.textSecondary} style={styles.flex}>
          {label}
        </Text>
        {hint !== undefined && (
          <Text variant="small" color={theme.textMuted}>
            {hint}
          </Text>
        )}
      </View>
      <View
        style={[
          styles.box,
          { backgroundColor: theme.inputBg, borderColor: hasError ? theme.danger : theme.burgundyBorder },
          multiline && styles.boxMultiline,
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={theme.textMuted}
          selectionColor={theme.brass}
          maxFontSizeMultiplier={1.3}
          multiline={multiline}
          {...input}
          style={[
            styles.input,
            { color: theme.text, fontFamily: mono ? FONTS.mono : FONTS.regular },
            multiline && styles.inputMultiline,
            style,
          ]}
        />
        {right}
      </View>
      {hasError && (
        <Text variant="small" color={theme.dark ? theme.danger : theme.burgundy} accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

/** Плашка ошибки на самом экране. */
export function ErrorBanner({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: theme.burgundyCard, borderColor: theme.burgundyBorder }]}
    >
      <Text variant="desc" color={theme.onBurgundy}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginTop: 14 },
  labels: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  flex: { flex: 1 },
  box: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxMultiline: { alignItems: 'flex-start' },
  input: { flex: 1, minWidth: 0, minHeight: 50, fontSize: 16, paddingVertical: 0 },
  inputMultiline: { minHeight: 140, lineHeight: 23, paddingVertical: 14, textAlignVertical: 'top' },
  error: { marginTop: 6 },
  banner: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, marginTop: 14 },
});
