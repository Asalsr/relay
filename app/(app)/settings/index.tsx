import { View, Text, TouchableOpacity, Alert } from "react-native";
import { supabase } from "../../../lib/supabase";

export default function SettingsScreen() {
  async function handleSignOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert("Error", error.message);
    }
  }

  return (
    <View className="flex-1 bg-surface px-4 pt-6">
      <Text className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
        Account
      </Text>
      <View className="bg-white rounded-2xl overflow-hidden mb-6">
        <TouchableOpacity
          onPress={handleSignOut}
          className="px-4 py-4 flex-row items-center justify-between"
        >
          <Text className="text-base text-red-500 font-medium">Sign out</Text>
        </TouchableOpacity>
      </View>
      <Text className="text-xs text-gray-400 text-center mt-4">
        Profile, language picker, and plan info come in task 4.4.
      </Text>
    </View>
  );
}
