import { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { Check, Plus, Square, Trash2 } from "lucide-react-native";
import { supabase } from "../lib/supabase";

type Task = {
  id: string;
  title: string;
  done: boolean;
  due_date: string | null;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
};

export default function TasksList({ projectId }: { projectId: string }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("tasks")
      .select("id, title, done, due_date, sort_order, completed_at, created_at")
      .eq("project_id", projectId)
      .order("done", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) {
      console.warn("[TasksList] load failed", error);
    } else {
      setTasks((data as Task[]) ?? []);
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`tasks-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `project_id=eq.${projectId}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, projectId]);

  async function addTask() {
    const title = draft.trim();
    if (!title) return;
    setAdding(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setAdding(false);
      return;
    }
    const maxSort = tasks.reduce((m, t) => Math.max(m, t.sort_order), 0);
    const { error } = await supabase.from("tasks").insert({
      user_id: user.id,
      project_id: projectId,
      title,
      sort_order: maxSort + 1,
    });
    setAdding(false);
    if (error) {
      Alert.alert("Could not add task", error.message);
      return;
    }
    setDraft("");
  }

  async function toggleDone(task: Task) {
    const next = !task.done;
    const { error } = await supabase
      .from("tasks")
      .update({
        done: next,
        completed_at: next ? new Date().toISOString() : null,
      })
      .eq("id", task.id);
    if (error) Alert.alert("Could not update", error.message);
  }

  async function deleteTask(task: Task) {
    const confirmed =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.confirm(`Delete "${task.title}"?`)
        : true;
    if (!confirmed) return;
    const { error } = await supabase.from("tasks").delete().eq("id", task.id);
    if (error) Alert.alert("Could not delete", error.message);
  }

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);

  if (loading) {
    return (
      <View className="py-12 items-center">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  return (
    <View className="px-4 pb-12">
      {/* Add task */}
      <View className="bg-white rounded-2xl px-3 py-2 mb-4 flex-row items-center">
        <View className="w-5 h-5 rounded border border-gray-300 mr-2" />
        <TextInput
          className="flex-1 text-base text-gray-900 py-1"
          placeholder="Add a task and press Enter"
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={addTask}
          returnKeyType="done"
          editable={!adding}
        />
        {draft.trim() && (
          <TouchableOpacity
            onPress={addTask}
            disabled={adding}
            className={`px-3 py-1.5 rounded-lg ${
              adding ? "bg-primary/60" : "bg-primary"
            }`}
          >
            {adding ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Text className="text-sm text-white font-medium">Add</Text>
            )}
          </TouchableOpacity>
        )}
      </View>

      {tasks.length === 0 ? (
        <View className="bg-white rounded-2xl py-8 items-center">
          <Text className="text-sm text-gray-400 text-center">
            No tasks yet.{"\n"}Add anything you need to remember about this
            project.
          </Text>
        </View>
      ) : (
        <>
          {open.length > 0 && (
            <Text className="text-xs uppercase tracking-wider text-gray-400 mb-2 ml-1">
              {open.length} open
            </Text>
          )}
          {open.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              onToggle={() => toggleDone(t)}
              onDelete={() => deleteTask(t)}
            />
          ))}

          {done.length > 0 && (
            <>
              <Text className="text-xs uppercase tracking-wider text-gray-400 mt-4 mb-2 ml-1">
                {done.length} done
              </Text>
              {done.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  onToggle={() => toggleDone(t)}
                  onDelete={() => deleteTask(t)}
                />
              ))}
            </>
          )}
        </>
      )}
    </View>
  );
}

function TaskRow({
  task,
  onToggle,
  onDelete,
}: {
  task: Task;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <View className="bg-white rounded-2xl px-3 py-3 mb-2 flex-row items-center">
      <TouchableOpacity onPress={onToggle} className="mr-3">
        {task.done ? (
          <View className="w-5 h-5 rounded bg-primary items-center justify-center">
            <Check size={14} color="white" />
          </View>
        ) : (
          <Square size={20} color="#D4D4D2" />
        )}
      </TouchableOpacity>
      <Text
        className={`flex-1 text-base ${
          task.done ? "text-gray-400 line-through" : "text-gray-900"
        }`}
      >
        {task.title}
      </Text>
      <TouchableOpacity onPress={onDelete} className="p-1 ml-2">
        <Trash2 size={14} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );
}
