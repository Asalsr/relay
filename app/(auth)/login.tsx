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
import { useTranslation } from "react-i18next";
import { supabase } from "../../lib/supabase";

export default function LoginScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSendLink() {
    if (!email || !email.includes("@")) {
      Alert.alert(t("auth.welcome"), t("auth.invalidEmail"));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.toLowerCase().trim(),
      options: { shouldCreateUser: true },
    });
    setLoading(false);
    if (error) {
      Alert.alert(t("common.error"), error.message);
      return;
    }
    router.push({ pathname: "/(auth)/verify", params: { email } });
  }

  async function handlePasswordLogin() {
    if (!email || !password) {
      Alert.alert("Missing fields", "Enter both email and password.");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password,
    });
    setLoading(false);
    if (error) {
      Alert.alert("Sign-in failed", error.message);
    }
  }

  async function handleQuickDevLogin() {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: "test@test.com",
      password: "test",
    });
    setLoading(false);
    if (error) Alert.alert("Dev login failed", error.message);
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="flex-1 bg-white"
    >
      <View className="flex-1 justify-center px-6">
        <View className="mb-10">
          <Text className="text-3xl font-semibold text-gray-900 mb-2">
            {t("auth.welcome")}
          </Text>
          <Text className="text-base text-gray-500">
            {t("auth.emailPrompt")}
          </Text>
        </View>
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">
            {t("auth.emailLabel")}
          </Text>
          <TextInput
            className="border border-gray-200 rounded-xl px-4 py-3.5 text-base text-gray-900 bg-gray-50"
            placeholder={t("auth.emailPlaceholder")}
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
            {loading ? t("auth.sending") : t("auth.sendCode")}
          </Text>
        </TouchableOpacity>
        <Text className="text-center text-sm text-gray-400 mt-6">
          {t("auth.noPassword")}
        </Text>

        {/* DEV-ONLY: stripped in production by __DEV__ guard. See PRODUCTION-TODO.md. */}
        {__DEV__ && (
          <View className="mt-10 pt-6 border-t border-gray-200">
            <Text className="text-xs uppercase tracking-wider text-gray-400 mb-3">
              Dev sign-in (password)
            </Text>
            <TextInput
              className="border border-gray-200 rounded-xl px-4 py-3 text-base text-gray-900 bg-gray-50 mb-2"
              placeholder="password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              className="rounded-xl py-3 items-center bg-gray-900"
              onPress={handlePasswordLogin}
              disabled={loading}
            >
              <Text className="text-white font-medium text-sm">
                Sign in with password
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              className="mt-3 items-center"
              onPress={handleQuickDevLogin}
              disabled={loading}
            >
              <Text className="text-sm text-gray-500 underline">
                Quick login as test@test.com
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
