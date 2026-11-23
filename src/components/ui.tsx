import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts } from './design/tokens';

export function Screen({ children }: PropsWithChildren) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Action({ title, onPress, disabled, secondary, destructive }: {
  title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; destructive?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, destructive && styles.destructive, (disabled || pressed) && styles.dim]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

export function Message({ text, error = false }: { text: string | null; error?: boolean }) {
  return text ? <Text accessibilityLiveRegion="polite" style={[styles.message, error && styles.error]}>{text}</Text> : null;
}

export function errorMessage(error: unknown) {
  return error instanceof Error || (typeof error === 'object' && error !== null && 'message' in error)
    ? String(error.message) : 'Something went wrong. Please try again.';
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { flexGrow: 1, padding: 20 },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 16 },
  title: { fontFamily: fonts.serif, fontSize: 30, color: colors.ink },
  subtitle: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 24, color: '#62695f' },
  label: { fontFamily: fonts.semibold, fontSize: 16, color: colors.ink },
  input: { fontFamily: fonts.sans, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', borderRadius: 9, padding: 14, fontSize: 16, color: colors.ink },
  editor: { minHeight: 200, textAlignVertical: 'top' },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 9, padding: 12, backgroundColor: colors.green },
  buttonText: { fontFamily: fonts.medium, fontSize: 15, color: '#fff' },
  secondary: { backgroundColor: colors.soft },
  secondaryText: { color: '#465a39' },
  destructive: { backgroundColor: '#a32d35' },
  dim: { opacity: 0.5 },
  message: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22, color: '#465a39' },
  error: { color: '#9c2730' },
  card: { padding: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 12, gap: 8, backgroundColor: '#fff' },
});
