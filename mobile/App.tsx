import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";

type Row = {
  id: string;
  name?: string;
  title?: string;
  number?: string;
  status?: string;
  clientName?: string;
  billingEmail?: string;
  totalCents?: number;
  currency?: string;
  trackedSec?: number;
};
type Workspace = { id: string; name: string; role: string };
type Form = {
  kind: "client" | "project" | "task" | "time" | "invoice";
  parentId?: string;
  parentName?: string;
  key: string;
};
const API = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const newKey = () =>
  `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export default function App() {
  const [token, setToken] = useState<string | null>(null),
    [role, setRole] = useState("MEMBER");
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [pending, setPending] = useState(""),
    [code, setCode] = useState("");
  const [tab, setTab] = useState("projects"),
    [project, setProject] = useState<Row | null>(null),
    [rows, setRows] = useState<Row[]>([]),
    [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]),
    [workspaceId, setWorkspaceId] = useState("");
  const [form, setForm] = useState<Form | null>(null),
    [title, setTitle] = useState(""),
    [detail, setDetail] = useState(""),
    [currency, setCurrency] = useState("USD"),
    [amount, setAmount] = useState(""),
    [due, setDue] = useState("");
  const requestNumber = useRef(0);
  const canWrite = ["OWNER", "ADMIN", "MEMBER"].includes(role);
  const canInvoice = ["OWNER", "ADMIN", "FINANCE"].includes(role);
  async function request(
    path: string,
    method = "GET",
    body?: unknown,
    key?: string,
    bearer = token,
  ) {
    if (!API || (!__DEV__ && !API.startsWith("https://")))
      throw new Error("Configure an HTTPS API URL");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const r = await fetch(`${API}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = r.status === 204 ? {} : await r.json();
      if (!r.ok)
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : (data.error?.message ?? `Request failed (${r.status})`),
        );
      return data;
    } finally {
      clearTimeout(timeout);
    }
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  async function saveSession(value: string, nextRole: string) {
    await SecureStore.setItemAsync("clientflow-token", value);
    setRole(nextRole);
    setToken(value);
  }
  useEffect(() => {
    void SecureStore.getItemAsync("clientflow-token")
      .then(setToken)
      .catch(() => setError("Could not read secure credentials"));
  }, []);
  async function load(next?: string) {
    if (!token) return;
    const id = ++requestNumber.current;
    const path = project
      ? `/api/v1/projects/${project.id}/tasks`
      : `/api/v1/${tab}?limit=30${next ? `&cursor=${encodeURIComponent(next)}` : ""}`;
    const data = await request(path);
    if (id !== requestNumber.current) return;
    setRows((old) => (next ? [...old, ...data.items] : data.items));
    setCursor(data.nextCursor ?? null);
  }
  useEffect(() => {
    setRows([]);
    setCursor(null);
    setForm(null);
    if (token)
      void run(async () => {
        await load();
      });
    return () => {
      requestNumber.current++;
    };
  }, [token, tab, project?.id]);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void request("/api/mobile/workspaces")
      .then((d) => {
        if (active) {
          setWorkspaces(d.workspaces);
          setWorkspaceId(d.workspaceId);
          setRole(d.role);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  async function login() {
    await run(async () => {
      const d = await request("/api/mobile/login", "POST", {
        email,
        password,
        pending: pending || undefined,
        code: code || undefined,
      });
      if (d.requiresTwoFactor) {
        setPending(d.pending);
        return;
      }
      await saveSession(d.token, d.role);
      setPassword("");
      setCode("");
      setPending("");
    });
  }
  async function logout() {
    await run(async () => {
      try {
        await request("/api/mobile/session", "DELETE");
      } catch {
        Alert.alert(
          "Offline sign out",
          "Local credentials will be removed. The server session expires within seven days.",
        );
      }
      await SecureStore.deleteItemAsync("clientflow-token");
      setToken(null);
      setRows([]);
      setWorkspaces([]);
      setProject(null);
      setForm(null);
    });
  }
  function openForm(kind: Form["kind"], parent?: Row) {
    setForm({
      kind,
      parentId: parent?.id,
      parentName: parent?.name ?? parent?.title,
      key: newKey(),
    });
    setTitle("");
    setDetail("");
    setAmount("");
    setCurrency(parent?.currency ?? "USD");
    setDue(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setError("");
    setNotice("");
  }
  async function submit() {
    if (!form) return;
    await run(async () => {
      if (form.kind === "client")
        await request("/api/v1/clients", "POST", {
          name: title,
          billingEmail: detail,
          currency,
        });
      if (form.kind === "project")
        await request("/api/v1/projects", "POST", {
          clientId: form.parentId,
          name: title,
        });
      if (form.kind === "task")
        await request(`/api/v1/projects/${form.parentId}/tasks`, "POST", {
          title,
        });
      if (form.kind === "time") {
        const minutes = Number(amount);
        if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440)
          throw new Error("Enter 1–1440 minutes");
        await request("/api/v1/time", "POST", {
          taskId: form.parentId,
          startedAt: new Date(Date.now() - minutes * 60000).toISOString(),
          durationSec: Math.round(minutes * 60),
          billable: true,
        });
      }
      if (form.kind === "invoice") {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
          !Number.isFinite(new Date(due).getTime())
        )
          throw new Error("Enter a valid due date as YYYY-MM-DD");
        if (!/^\d+(\.\d{1,2})?$/.test(amount))
          throw new Error("Enter an amount with up to two decimal places");
        await request(
          "/api/v1/invoices",
          "POST",
          {
            clientId: form.parentId,
            dueDate: due,
            items: [
              {
                description: title,
                quantity: 1,
                unitPriceCents: Math.round(Number(amount) * 100),
                taxRateBps: 0,
              },
            ],
          },
          form.key,
        );
      }
      setForm(null);
      await load();
      setNotice(
        form.kind === "time" ? "Time recorded" : `${form.kind} created`,
      );
    });
  }
  const field = (
    label: string,
    value: string,
    setter: (s: string) => void,
    numeric = false,
  ) => (
    <TextInput
      style={s.input}
      accessibilityLabel={label}
      placeholder={label}
      value={value}
      onChangeText={setter}
      keyboardType={numeric ? "decimal-pad" : "default"}
      editable={!busy}
    />
  );
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.title}>ClientFlow</Text>
        {!token ? (
          <View style={s.card}>
            <Text style={s.heading}>Your workspace, on the go</Text>
            <TextInput
              style={s.input}
              accessibilityLabel="Email"
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              editable={!busy}
            />
            <TextInput
              style={s.input}
              accessibilityLabel="Password"
              placeholder="Password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />
            {pending
              ? field("Authenticator or recovery code", code, setCode)
              : null}
            <Button
              title={busy ? "Signing in…" : pending ? "Verify code" : "Sign in"}
              disabled={busy}
              onPress={() => void login()}
            />
          </View>
        ) : (
          <>
            {workspaces.length > 1 ? (
              <View style={s.card}>
                <Text style={s.heading}>Workspace</Text>
                {workspaces.map((w) => (
                  <Button
                    key={w.id}
                    title={`${w.name}${w.id === workspaceId ? " ✓" : ""}`}
                    disabled={busy || w.id === workspaceId}
                    onPress={() =>
                      void run(async () => {
                        const d = await request(
                          "/api/mobile/workspaces",
                          "POST",
                          { workspaceId: w.id },
                        );
                        setProject(null);
                        setTab("projects");
                        setRows([]);
                        await saveSession(d.token, d.role);
                      })
                    }
                  />
                ))}
              </View>
            ) : (
              <Text>{workspaces[0]?.name}</Text>
            )}
            <View style={s.tabs}>
              {["projects", "clients", ...(canInvoice ? ["invoices"] : [])].map(
                (t) => (
                  <Button
                    key={t}
                    title={t}
                    disabled={busy || (tab === t && !project)}
                    onPress={() => {
                      setProject(null);
                      setTab(t);
                    }}
                  />
                ),
              )}
            </View>
            {project ? (
              <>
                <Text style={s.heading}>{project.name} · Tasks</Text>
                <Button
                  title="Back to projects"
                  disabled={busy}
                  onPress={() => setProject(null)}
                />
              </>
            ) : null}
            <Button
              title={busy ? "Loading…" : "Refresh"}
              disabled={busy}
              onPress={() => void run(() => load())}
            />
            {canWrite && !project && tab === "clients" ? (
              <Button
                title="New client"
                disabled={busy}
                onPress={() => openForm("client")}
              />
            ) : null}
            {canWrite && project ? (
              <Button
                title="New task"
                disabled={busy}
                onPress={() => openForm("task", project)}
              />
            ) : null}
            {form ? (
              <View style={s.card}>
                <Text style={s.heading}>
                  New {form.kind}
                  {form.parentName ? ` · ${form.parentName}` : ""}
                </Text>
                {form.kind !== "time"
                  ? field(
                      form.kind === "invoice" ? "Description" : "Name or title",
                      title,
                      setTitle,
                    )
                  : null}
                {form.kind === "client" ? (
                  <>
                    {field("Billing email", detail, setDetail)}
                    {field("Currency (USD, EUR…)", currency, (v) =>
                      setCurrency(v.toUpperCase()),
                    )}
                  </>
                ) : null}
                {form.kind === "time"
                  ? field("Minutes worked, ending now", amount, setAmount, true)
                  : null}
                {form.kind === "invoice" ? (
                  <>
                    {field(
                      `Amount (${currency}, no tax)`,
                      amount,
                      setAmount,
                      true,
                    )}
                    {field("Due date YYYY-MM-DD", due, setDue)}
                    <Text>
                      Creates one invoice line with quantity 1. Add complex
                      pricing in the web app.
                    </Text>
                  </>
                ) : null}
                <Button
                  title={busy ? "Saving…" : "Save"}
                  disabled={busy}
                  onPress={() => void submit()}
                />
                <Button
                  title="Cancel"
                  disabled={busy}
                  onPress={() => setForm(null)}
                />
              </View>
            ) : null}
            {rows.map((row) => (
              <View key={row.id} style={s.card}>
                <Text style={s.heading}>
                  {row.name ?? row.title ?? row.number}
                </Text>
                <Text>{row.clientName ?? row.billingEmail}</Text>
                <Text>{row.status}</Text>
                {row.totalCents !== undefined ? (
                  <Text>
                    {(row.totalCents / 100).toFixed(2)} {row.currency}
                  </Text>
                ) : null}
                {row.trackedSec !== undefined ? (
                  <Text>
                    {(row.trackedSec / 3600).toFixed(2)} hours tracked
                  </Text>
                ) : null}
                {!project && tab === "projects" ? (
                  <Button
                    title="View tasks"
                    disabled={busy}
                    onPress={() => setProject(row)}
                  />
                ) : null}
                {!project && tab === "clients" && canWrite ? (
                  <Button
                    title="New project"
                    disabled={busy}
                    onPress={() => openForm("project", row)}
                  />
                ) : null}
                {!project && tab === "clients" && canInvoice ? (
                  <Button
                    title="Draft invoice"
                    disabled={busy}
                    onPress={() => openForm("invoice", row)}
                  />
                ) : null}
                {project && canWrite ? (
                  <>
                    <View style={s.tabs}>
                      {["TODO", "IN_PROGRESS", "DONE"].map((status) => (
                        <Button
                          key={status}
                          title={status.replace("_", " ")}
                          disabled={busy || row.status === status}
                          onPress={() =>
                            void run(async () => {
                              await request(
                                `/api/v1/tasks/${row.id}`,
                                "PATCH",
                                { status },
                              );
                              await load();
                            })
                          }
                        />
                      ))}
                    </View>
                    <Button
                      title="Log time"
                      disabled={busy}
                      onPress={() => openForm("time", row)}
                    />
                  </>
                ) : null}
              </View>
            ))}
            {!busy && !rows.length ? <Text>No records yet.</Text> : null}
            {cursor ? (
              <Button
                title="Load more"
                disabled={busy}
                onPress={() => void run(() => load(cursor))}
              />
            ) : null}
            <Button
              title="Sign out"
              disabled={busy}
              onPress={() => void logout()}
            />
          </>
        )}
        {notice ? <Text accessibilityRole="alert">{notice}</Text> : null}
        {error ? (
          <Text accessibilityRole="alert" style={s.error}>
            {error}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f1f5f9" },
  content: { padding: 24, gap: 16 },
  title: { fontSize: 30, fontWeight: "700", color: "#4f46e5" },
  heading: { fontSize: 18, fontWeight: "600", marginBottom: 8 },
  card: { backgroundColor: "white", padding: 20, borderRadius: 14, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    padding: 12,
    borderRadius: 8,
  },
  tabs: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  error: { color: "#b91c1c" },
});
