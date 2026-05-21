import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { supabase } from "../../lib/supabase";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSendLink() {
    if (!email || !email.includes("@")) {
      Alert.alert("Invalid email", "Please enter a valid email address.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.toLowerCase().trim(),
      options: { shouldCreateUser: true },
    });
    setLoading(false);
    if (error) {
      Alert.alert("Error", error.message);
      return;
    }
    router.push({ pathname: "/(auth)/verify", params: { email } });
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="flex-1 bg-white"
    >
      <View className="flex-1 justify-center px-6">
        <View className="mb-10">
          <Text className="text-3xl font-semibold text-gray-900 mb-2">
            Welcome to Relay
          </Text>
          <Text className="text-base text-gray-500">
            Enter your email to get started
          </Text>
        </View>
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">
            Email address
          </Text>
          <TextInput
            className="border border-gray-200 rounded-xl px-4 py-3.5 text-base text-gray-900 bg-gray-50"
            placeholder="you@example.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
          />
        </View>
        <TouchableOpacity
          className={`rounded-xl py-4 items-center mt-2 ${
            loading ? "bg-primary/60" : "bg-primary"
          }`}
          onPress={handleSendLink}
          disabled={loading}
        >
          <Text className="text-white font-semibold text-base">
            {loading ? "Sending..." : "Send magic link"}
          </Text>
        </TouchableOpacity>
        <Text className="text-center text-sm text-gray-400 mt-6">
          We will send a sign-in code to your email. No password needed.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}
