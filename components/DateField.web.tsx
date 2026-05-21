// Web implementation. Renders an HTML <input type="date"> which gives us the
// browser's native calendar picker for free on every desktop + mobile browser.

import React from "react";
import { View } from "react-native";
import { Calendar } from "lucide-react-native";

export type DateFieldProps = {
  value: string; // "YYYY-MM-DD" or ""
  onChange: (next: string) => void;
  placeholder?: string;
  minimumDate?: Date;
};

export default function DateField({
  value,
  onChange,
  placeholder = "Pick a date",
  minimumDate,
}: DateFieldProps) {
  const minIso = minimumDate ? toISODate(minimumDate) : undefined;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "white",
        borderRadius: 12,
        paddingLeft: 16,
        paddingRight: 8,
        borderWidth: 1,
        borderColor: "#f3f4f6",
      }}
    >
      <Calendar size={16} color="#9B9B97" />
      {React.createElement("input", {
        type: "date",
        value: value || "",
        min: minIso,
        onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
          onChange(e.target.value),
        placeholder,
        style: {
          flex: 1,
          marginLeft: 8,
          paddingTop: 12,
          paddingBottom: 12,
          paddingRight: 8,
          fontSize: 16,
          color: value ? "#1A1A1A" : "#9B9B97",
          border: "none",
          outline: "none",
          backgroundColor: "transparent",
          fontFamily: "inherit",
          width: "100%",
          // Force the browser's date-picker popup to render in light mode so
          // the calendar numbers stay readable regardless of the user's OS theme.
          colorScheme: "light",
        },
      })}
    </View>
  );
}

function toISODate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
