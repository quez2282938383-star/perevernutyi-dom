import * as SecureStore from 'expo-secure-store';

const ACCESS = 'pd.access';
const REFRESH = 'pd.refresh';

export interface Tokens {
  access: string;
  refresh: string;
}

let current: Tokens | null = null;

export const getTokens = (): Tokens | null => current;

export async function loadTokens(): Promise<Tokens | null> {
  const [access, refresh] = [await SecureStore.getItemAsync(ACCESS), await SecureStore.getItemAsync(REFRESH)];
  current = access !== null && refresh !== null ? { access, refresh } : null;
  return current;
}

export async function saveTokens(tokens: Tokens | null): Promise<void> {
  current = tokens;
  if (tokens === null) {
    await SecureStore.deleteItemAsync(ACCESS);
    await SecureStore.deleteItemAsync(REFRESH);
  } else {
    await SecureStore.setItemAsync(ACCESS, tokens.access);
    await SecureStore.setItemAsync(REFRESH, tokens.refresh);
  }
}
