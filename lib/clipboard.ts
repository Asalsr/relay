import { Platform } from "react-native";
import * as Clipboard from "expo-clipboard";

export async function copyToClipboard(value: string): Promise<boolean> {
  if (!value) return false;
  try {
    if (Platform.OS === "web") {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
      return false;
    }
    await Clipboard.setStringAsync(value);
    return true;
  } catch {
    return false;
  }
}
