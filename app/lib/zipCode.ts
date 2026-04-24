import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@seniorprotect:zipCode';

export async function getZipCode(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}

export async function setZipCode(zip: string): Promise<void> {
  await AsyncStorage.setItem(KEY, zip);
}

export async function clearZipCode(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
