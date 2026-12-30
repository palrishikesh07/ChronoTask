import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Database,
  Download,
  Monitor,
  Palette,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { api } from "../services/api";
import type {
  AppSettings,
  Category,
  DbInfo,
  RingtoneId,
  ThemeMode,
} from "../types";
import { playWebAlarm } from "../utils/audio";
import { formatBytes } from "../utils/format";

interface SettingsViewProps {
  settings: AppSettings;
  categories: Category[];
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onCategoriesChange: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const RINGTONES: { id: RingtoneId; label: string; desc: string }[] = [
  { id: "chime", label: "Soft Chime", desc: "Pleasant ascending arpeggio" },
  { id: "bell", label: "Pulse Bell", desc: "Clear resonant bell pulses" },
  { id: "digital", label: "Digital Watch", desc: "Crisp classic alarm beep" },
  { id: "gong", label: "Warm Gong", desc: "Deep harmonic resonance" },
  { id: "urgent", label: "Urgent Triple", desc: "High-visibility rapid tone" },
];

const SWATCHES = [
  "#f59e0b",
  "#eab308",
  "#f97316",
  "#e11d48",
  "#10b981",
  "#14b8a6",
  "#84cc16",
  "#78716c",
];

export function SettingsView({
  settings,
  categories,
  onSaveSettings,
  onCategoriesChange,
  onNotify,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [dbInfo, setDbInfo] = useState<DbInfo | null>(null);
  const [osPermGranted, setOsPermGranted] = useState<boolean | null>(null);
  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState(SWATCHES[0]);
  const [busy, setBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    api.getDbInfo().then(setDbInfo).catch(() => {});
    api.checkNotificationPermission().then(setOsPermGranted).catch(() => {});
  }, []);

  const patch = async (partial: Partial<AppSettings>) => {
    const next = { ...draft, ...partial };
    setDraft(next);
    await onSaveSettings(next);
  };

  const handlePreviewTone = (tone: RingtoneId) => {
    playWebAlarm(tone, draft.alarmVolume, false);
    api.playTestAlarm(tone, draft.alarmVolume).catch(() => {});
  };

  const handleRequestPermission = async () => {
    const granted = await api.requestNotificationPermission();
    setOsPermGranted(granted);
    onNotify(
      granted
        ? "OS notification permission granted."
        : "OS notifications unavailable or denied — in-app alarm sound will still ring!"
    );
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.createCategory(newCatName.trim(), newCatColor);
      setNewCatName("");
      await onCategoriesChange();
      onNotify("Category added.");
    } catch (err) {
      onNotify(`Could not add category: ${String(err)}`);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    await api.deleteCategory(id);
    await onCategoriesChange();
  };

  const handleOptimize = async () => {
    setBusy(true);
    try {
      await api.optimizeDb();
      const info = await api.getDbInfo();
      setDbInfo(info);
      onNotify("SQLite database optimized & vacuumed.");
    } finally {
      setBusy(false);
    }
  };

  const handleBackup = async () => {
    setBusy(true);
    setBackupStatus(null);
    try {
      const res = await api.exportFullBackup();
      setBackupStatus({ kind: "ok", text: `JSON backup saved to ${res.filePath}` });
      onNotify(`Full JSON backup saved to ${res.filePath}`);
    } catch (err) {
      setBackupStatus({ kind: "err", text: `JSON backup failed: ${String(err)}` });
      onNotify(`Backup failed: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportSqlite = async () => {
    setBusy(true);
    setBackupStatus(null);
    try {
      const res = await api.exportSqliteBackup();
      setBackupStatus({
        kind: "ok",
        text: `SQLite backup exported (${formatBytes(res.bytes)}) to: ${res.filePath}`,
      });
      onNotify(`SQLite backup saved to ${res.filePath}`);
    } catch (err) {
      setBackupStatus({
        kind: "err",
        text: `SQLite export failed: ${String(err)}`,
      });
      onNotify(`Export failed: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleImportSqlite = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setBackupStatus(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buf));
      const res = await api.importSqliteBackup(bytes);
      const info = await api.getDbInfo();
      setDbInfo(info);
      await onCategoriesChange();
      setBackupStatus({
        kind: "ok",
        text: `Restored ${res.tasksCount} task(s) and ${res.todosCount} daily to-do(s) from "${file.name}". Previous DB saved to ${res.safetyBackupPath}.`,
      });
      onNotify(
        `Restored ${res.tasksCount} tasks & ${res.todosCount} to-dos successfully!`
      );
    } catch (err) {
      setBackupStatus({
        kind: "err",
        text: `Import failed: ${String(err)}`,
      });
      onNotify(`Import failed: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-6 pb-12">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight">Settings</h2>
        <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
          Configure independent alarm ringing, timers, theme, and local SQLite storage
        </p>
      </div>

      {/* Alarm & Independent Sound Ringing */}
      <section className="app-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-[var(--accent-ink)] flex items-center justify-center">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                Alarm Sound (Bypasses OS Do Not Disturb)
              </h3>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Dual native + in-app synthesized audio rings even when system
                notifications are turned off
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => api.sendTestAlert("warning_10m")}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
            >
              Test 10m Alert
            </button>
            <button
              onClick={() => api.sendTestAlert("completed")}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 transition cursor-pointer"
            >
              Test Done Alarm
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ToggleRow
            label="Play Alarm Sound Independently"
            desc="Ring directly via audio output even if OS notifications are disabled"
            checked={draft.soundEnabled}
            onChange={(v) => patch({ soundEnabled: v })}
          />
          <ToggleRow
            label="Repeat Completion Alarm"
            desc="Keep ringing until you mark completed, snooze, or silence"
            checked={draft.repeatCompletionAlarm}
            onChange={(v) => patch({ repeatCompletionAlarm: v })}
          />
        </div>

        {/* Volume */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Alarm Volume</span>
            <span className="tabular-nums text-[var(--accent-ink)]">
              {Math.round(draft.alarmVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={draft.alarmVolume}
            onChange={(e) =>
              setDraft((d) => ({ ...d, alarmVolume: Number(e.target.value) }))
            }
            onMouseUp={() => patch({ alarmVolume: draft.alarmVolume })}
            onTouchEnd={() => patch({ alarmVolume: draft.alarmVolume })}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </div>

        {/* Ringtone picker */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {RINGTONES.map((r) => {
            const active = draft.alarmRingtone === r.id;
            return (
              <div
                key={r.id}
                onClick={() => patch({ alarmRingtone: r.id })}
                className={`app-elevated rounded-xl p-3 border transition cursor-pointer flex flex-col justify-between gap-2 ${
                  active
                    ? "border-amber-500 bg-amber-500/12"
                    : "hover:border-stone-500/35"
                }`}
              >
                <div>
                  <p className="text-xs font-bold">{r.label}</p>
                  <p className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {r.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePreviewTone(r.id);
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-bold bg-stone-500/15 hover:bg-amber-500/25 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  Preview
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Notifications & Desktop Behavior */}
      <section className="app-surface rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-[var(--accent-ink)] flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                Notifications &amp; Desktop Behavior
              </h3>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Works seamlessly on Linux, Windows, and macOS
              </p>
            </div>
          </div>

          <button
            onClick={handleRequestPermission}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-500/15 hover:bg-stone-500/25 cursor-pointer"
          >
            <ShieldCheck
              className={`w-4 h-4 ${
                osPermGranted ? "text-emerald-500" : "text-[var(--accent-ink)]"
              }`}
            />
            {osPermGranted === true
              ? "OS Permission Active"
              : "Check / Request OS Permission"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ToggleRow
            label="Send Native OS Notifications"
            desc="In addition to in-app overlay and independent alarm sound"
            checked={draft.systemNotificationsEnabled}
            onChange={(v) => patch({ systemNotificationsEnabled: v })}
          />
          <ToggleRow
            label="Bring Window to Front on Alarm"
            desc="Show & focus app when a task completes so you can mark done"
            checked={draft.bringToFrontOnAlert}
            onChange={(v) => patch({ bringToFrontOnAlert: v })}
          />
          <ToggleRow
            label="Minimize to System Tray on Close"
            desc="Keep running timers and alarms active in the background"
            checked={draft.minimizeToTray}
            onChange={(v) => patch({ minimizeToTray: v })}
          />
          <ToggleRow
            label="Auto-Start Timer on Create"
            desc="Automatically begin countdown when adding a new task"
            checked={draft.autoStartOnCreate}
            onChange={(v) => patch({ autoStartOnCreate: v })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
              Default Warning Before (min)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={draft.warningMinutesDefault}
              onChange={(e) =>
                patch({
                  warningMinutesDefault: Math.max(
                    0,
                    Math.min(120, Number(e.target.value) || 0)
                  ),
                })
              }
              className="app-input w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
              Default Hours
            </label>
            <input
              type="number"
              min={0}
              max={72}
              value={draft.defaultHours}
              onChange={(e) =>
                patch({
                  defaultHours: Math.max(0, Math.min(72, Number(e.target.value) || 0)),
                })
              }
              className="app-input w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
              Default Minutes
            </label>
            <input
              type="number"
              min={0}
              max={59}
              value={draft.defaultMinutes}
              onChange={(e) =>
                patch({
                  defaultMinutes: Math.max(0, Math.min(59, Number(e.target.value) || 0)),
                })
              }
              className="app-input w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Theme & Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="app-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-[var(--accent-ink)] flex items-center justify-center">
              <Monitor className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold">Appearance</h3>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(["dark", "light", "system"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => patch({ theme: mode })}
                className={`py-2.5 rounded-xl text-xs font-bold capitalize border transition cursor-pointer ${
                  draft.theme === mode
                    ? "border-amber-500 bg-amber-500/15 text-[var(--accent-ink)]"
                    : "border-transparent bg-stone-500/12 hover:bg-stone-500/20"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        <section className="app-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center">
              <Palette className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold">Categories</h3>
          </div>

          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <span
                key={cat.id}
                className="app-elevated inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ background: cat.color }}
                />
                {cat.name}
                {!cat.isDefault && (
                  <button
                    onClick={() => handleDeleteCategory(cat.id)}
                    className="text-rose-500 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>

          <form onSubmit={handleAddCategory} className="flex items-center gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category..."
              className="app-input flex-1 px-3 py-2 rounded-xl text-xs"
            />
            <div className="flex items-center gap-1">
              {SWATCHES.slice(0, 5).map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => setNewCatColor(sw)}
                  className={`w-5 h-5 rounded-full cursor-pointer ${
                    newCatColor === sw ? "ring-2 ring-white ring-offset-1 ring-offset-[#1c1915]" : ""
                  }`}
                  style={{ background: sw }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="p-2 rounded-xl btn-brand cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
        </section>
      </div>

      {/* Local SQLite Storage Info */}
      <section className="app-surface rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Local Day-Wise SQLite Storage</h3>
              <p className="text-xs font-mono truncate max-w-md" style={{ color: "var(--text-muted)" }}>
                {dbInfo?.dbPath || "Loading..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".db,.sqlite,.sqlite3"
              className="hidden"
              onChange={handleImportSqlite}
            />
            <button
              disabled={busy}
              onClick={handleExportSqlite}
              className="btn-brand flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export SQL (.db)
            </button>
            <button
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              Import / Restore (.db)
            </button>
            <button
              disabled={busy}
              onClick={handleBackup}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-stone-500/15 hover:bg-stone-500/25 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              disabled={busy}
              onClick={handleOptimize}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-stone-500/15 hover:bg-stone-500/25 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              Optimize DB
            </button>
          </div>
        </div>

        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Tip: Save your exported <strong>.db</strong> file to Google Drive, Gmail, or a USB drive — then click <strong>Import / Restore (.db)</strong> on any other computer to bring all your tasks, daily to-dos, and reports over. A safety backup is automatically saved before every restore.
        </p>

        {backupStatus && (
          <div
            role="status"
            className={`rounded-xl px-4 py-3 text-xs font-semibold border break-all ${
              backupStatus.kind === "ok"
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-500"
                : "bg-rose-500/15 border-rose-500/40 text-rose-500"
            }`}
          >
            {backupStatus.text}
          </div>
        )}

        {dbInfo && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatPill label="Database Size" value={formatBytes(dbInfo.fileSizeBytes)} />
            <StatPill label="Total Tasks" value={String(dbInfo.totalTasks)} />
            <StatPill label="Days Recorded" value={String(dbInfo.totalDays)} />
            <StatPill
              label="Timer Sessions"
              value={String(dbInfo.totalSessions)}
            />
          </div>
        )}
      </section>
    </div>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="app-elevated flex items-center justify-between gap-3 p-3.5 rounded-xl cursor-pointer hover:border-amber-500/45 transition">
      <div className="min-w-0">
        <p className="text-xs font-bold">{label}</p>
        <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
          {desc}
        </p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-amber-500 shrink-0"
      />
    </label>
  );
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="app-elevated rounded-xl p-3">
      <p className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--text-muted)" }}>
        {label}
      </p>
      <p className="text-base font-extrabold tabular-nums mt-1">{value}</p>
    </div>
  );
}
