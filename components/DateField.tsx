// Native implementation. On web, Metro picks DateField.web.tsx instead.

import { useState } from "react";
import { TouchableOpacity, Text, View, Platform } from "react-native";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Calendar, X } from "lucide-react-native";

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
  const [open, setOpen] = useState(false);
  const current = value ? new Date(value + "T00:00:00") : new Date();

  function handleChange(_event: DateTimePickerEvent, date?: Date) {
    // On Android the picker closes itself after selection. On iOS it stays
    // open until we dismiss it explicitly, but since we're using `display="default"`
    // we let the user pick once and close.
    if (Platform.OS === "android") setOpen(false);
    if (date) {
      onChange(toISODate(date));
      if (Platform.OS === "ios") setOpen(false);
    }
  }

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        className="bg-white rounded-xl px-4 py-3 border border-gray-100 flex-row items-center justify-between"
      >
        <View className="flex-row items-center flex-1">
          <Calendar size={16} color="#9B9B97" />
          <Text
            className={`ml-2 text-base ${value ? "text-gray-900" : "text-gray-400"}`}
          >
            {value || placeholder}
          </Text>
        </View>
        {value ? (
          <TouchableOpacity onPress={() => onChange("")} className="p-1">
            <X size={14} color="#9B9B97" />
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
      {open && (
        <DateTimePicker
          value={current}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          minimumDate={minimumDate}
          onChange={handleChange}
        />
      )}
    </>
  );
}

function toISODate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
