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
import { useLocalSearchParams } from "expo-router";
import { supabase } from "../../lib/supabase";

export default function VerifyScreen() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleVerify() {
    if (otp.length !== 6) {
      Alert.alert(
        "Invalid code",
        "Please enter the 6-digit code from your email.",
      );
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type: "email",
    });
    setLoading(false);
    if (error) {
      Alert.alert(
        "Invalid code",
        "The code is wrong or expired. Please try again.",
      );
    }
  }

  async function handleResend() {
    await supabase.auth.signInWithOtp({ email });
    Alert.alert("Sent", "A new code has been sent to your email.");
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="flex-1 bg-white"
    >
      <View className="flex-1 justify-center px-6">
        <View className="mb-10">
          <Text className="text-3xl font-semibold text-gray-900 mb-2">
            Check your email
          </Text>
          <Text className="text-base text-gray-500">
            We sent a 6-digit code to{"\n"}
            <Text className="font-medium text-gray-900">{email}</Text>
          </Text>
        </View>
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-2">
            Verification code
          </Text>
          <TextInput
            className="border border-gray-200 rounded-xl px-4 py-3.5 text-2xl text-center text-gray-900 bg-gray-50 tracking-widest"
            placeholder="000000"
            value={otp}
            onChangeText={(t) => setOtp(t.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
          />
        </View>
        <TouchableOpacity
          className={`rounded-xl py-4 items-center mt-2 ${
            loading ? "bg-primary/60" : "bg-primary"
          }`}
          onPress={handleVerify}
          disabled={loading}
        >
          <Text className="text-white font-semibold text-base">
            {loading ? "Verifying..." : "Verify code"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleResend} className="mt-6 items-center">
          <Text className="text-sm text-primary font-medium">Resend code</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
