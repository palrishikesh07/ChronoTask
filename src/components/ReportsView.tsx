import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flame,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import type { DailyReport, PeriodReport } from "../types";
import {
  formatDayHeading,
  formatDurationMinutes,
  formatDurationSeconds,
  formatFullDate,
  formatShortDay,
  shiftDay,
  todayLocalStr,
} from "../utils/format";

interface ReportsViewProps {
  refreshToken: number;
  onNotify: (msg: string) => void;
}

type ReportTab = "daily" | "weekly" | "monthly";

export function ReportsView({ refreshToken, onNotify }: ReportsViewProps) {
  const [tab, setTab] = useState<ReportTab>("daily");
  const [day, setDay] = useState(todayLocalStr());
  const [weekRef, setWeekRef] = useState(todayLocalStr());
  const [monthYear, setMonthYear] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  const [dailyReport, setDailyReport] = useState<DailyReport | null>(null);
  const [weeklyReport, setWeeklyReport] = useState<PeriodReport | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<PeriodReport | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (tab === "daily") {
      api.getDailyReport(day).then(setDailyReport).catch(() => {});
    } else if (tab === "weekly") {
      api.getWeeklyReport(weekRef).then(setWeeklyReport).catch(() => {});
    } else {
      api
        .getMonthlyReport(monthYear.year, monthYear.month)
        .then(setMonthlyReport)
        .catch(() => {});
    }
  }, [tab, day, weekRef, monthYear, refreshToken]);

  const handleNavigate = (delta: number) => {
    if (tab === "daily") {
      setDay((d) => shiftDay(d, delta));
    } else if (tab === "weekly") {
      setWeekRef((d) => shiftDay(d, delta * 7));
    } else {
      setMonthYear(({ year, month }) => {
        const dt = new Date(year, month - 1 + delta, 1);
        return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
      });
    }
  };

  const handleExport = async (format: "csv" | "json") => {
    setExporting(true);
    try {
      let startDay = day;
      let endDay = day;
      let label = `Daily_${day}`;
      if (tab === "weekly" && weeklyReport) {
        startDay = weeklyReport.startDay;
        endDay = weeklyReport.endDay;
        label = `Weekly_${startDay}_to_${endDay}`;
      } else if (tab === "monthly" && monthlyReport) {
        startDay = monthlyReport.startDay;
        endDay = monthlyReport.endDay;
        label = `Monthly_${monthlyReport.label}`;
      }
      const res = await api.exportReport(format, startDay, endDay, label);
      onNotify(`Saved ${res.format.toUpperCase()} report to ${res.filePath}`);
    } catch (err) {
      onNotify(`Export failed: ${String(err)}`);
    } finally {
      setExporting(false);
    }
  };

  const periodLabel = useMemo(() => {
    if (tab === "daily") return `${formatDayHeading(day)} · ${formatFullDate(day)}`;
    if (tab === "weekly") return weeklyReport?.label || "Loading...";
    return monthlyReport?.label || "Loading...";
  }, [tab, day, weeklyReport, monthlyReport]);

  const activeCategories =
    tab === "daily"
      ? dailyReport?.categories || []
      : tab === "weekly"
      ? weeklyReport?.categories || []
      : monthlyReport?.categories || [];

  const pieData = activeCategories
    .filter((c) => c.taskCount > 0)
    .map((c) => ({
      name: c.category,
      value: Math.max(1, Math.round(c.actualSeconds / 60) || c.plannedMinutes),
      color: c.color,
      tasks: c.taskCount,
    }));

  const dailyTaskChartData = (dailyReport?.tasks || []).slice(0, 12).map((t) => ({
    name: t.title.length > 16 ? t.title.slice(0, 15) + "…" : t.title,
    Planned: t.durationMinutes,
    Logged: Number((t.elapsedSeconds / 60).toFixed(1)),
  }));

  const periodChartData = (
    (tab === "weekly" ? weeklyReport?.dailyBreakdown : monthlyReport?.dailyBreakdown) || []
  ).map((d) => ({
    name: tab === "weekly" ? formatShortDay(d.statDay) : d.statDay.slice(-2),
    fullDay: d.statDay,
    Completed: d.completedTasks,
    Pending: Math.max(0, d.totalTasks - d.completedTasks - d.overdueTasks),
    Overdue: d.overdueTasks,
    Minutes: Number((d.actualSeconds / 60).toFixed(1)),
    Planned: d.plannedMinutes,
  }));

  const kpi = useMemo(() => {
    if (tab === "daily" && dailyReport) {
      return {
        completionRate: dailyReport.completionRate,
        onTimeRate: dailyReport.onTimeRate,
        completed: dailyReport.summary.completedTasks,
        total: dailyReport.summary.totalTasks,
        actualSecs: dailyReport.summary.actualSeconds,
        plannedMins: dailyReport.summary.plannedMinutes,
        streak: dailyReport.currentStreak,
        subMetricLabel: "On-Time Rate",
        subMetricValue: `${Math.round(dailyReport.onTimeRate)}%`,
      };
    }
    const rep = tab === "weekly" ? weeklyReport : monthlyReport;
    if (rep) {
      return {
        completionRate: rep.completionRate,
        onTimeRate: rep.onTimeRate,
        completed: rep.completedTasks,
        total: rep.totalTasks,
        actualSecs: rep.actualSeconds,
        plannedMins: rep.plannedMinutes,
        streak: rep.currentStreak,
        subMetricLabel: "Avg Daily Focus",
        subMetricValue: formatDurationMinutes(rep.avgDailyMinutes),
      };
    }
    return null;
  }, [tab, dailyReport, weeklyReport, monthlyReport]);

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">
            Reports &amp; Analytics
          </h2>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Powered by indexed day-wise SQLite rollups for instant insights
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={exporting}
            onClick={() => handleExport("csv")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-stone-500/15 hover:bg-stone-500/25 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            disabled={exporting}
            onClick={() => handleExport("json")}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Period Tabs & Navigator */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="app-elevated inline-flex p-1 rounded-xl gap-1">
          {(["daily", "weekly", "monthly"] as ReportTab[]).map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold capitalize transition cursor-pointer ${
                  active
                    ? "bg-amber-400 text-[#18130c] font-bold shadow-sm"
                    : "hover:bg-stone-500/15"
                }`}
                style={active ? undefined : { color: "var(--text-secondary)" }}
              >
                {t}
              </button>
            );
          })}
        </div>

        <div className="app-elevated flex items-center gap-1 p-1 rounded-xl">
          <button
            onClick={() => handleNavigate(-1)}
            className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-xs font-bold tabular-nums min-w-[175px] text-center">
            {periodLabel}
          </span>
          <button
            onClick={() => handleNavigate(1)}
            className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {kpi && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="app-surface rounded-2xl p-4">
            <p className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              Completion Rate
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-emerald-500 mt-1.5">
              {Math.round(kpi.completionRate)}%
            </p>
          </div>

          <div className="app-surface rounded-2xl p-4">
            <p className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              Tasks Done
            </p>
            <p className="text-2xl font-extrabold tabular-nums mt-1.5">
              {kpi.completed}
              <span className="text-sm font-semibold ml-1" style={{ color: "var(--text-muted)" }}>
                / {kpi.total}
              </span>
            </p>
          </div>

          <div className="app-surface rounded-2xl p-4">
            <p className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <Clock className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              Focus Logged
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-[var(--accent-ink)] mt-1.5">
              {formatDurationSeconds(kpi.actualSecs)}
            </p>
            <p className="text-[10px] mt-0.5 tabular-nums" style={{ color: "var(--text-muted)" }}>
              Planned {formatDurationMinutes(kpi.plannedMins)}
            </p>
          </div>

          <div className="app-surface rounded-2xl p-4">
            <p className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <Award className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              {kpi.subMetricLabel}
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-[var(--accent-ink)] mt-1.5">
              {kpi.subMetricValue}
            </p>
          </div>

          <div className="app-surface rounded-2xl p-4">
            <p className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <Flame className="w-3.5 h-3.5 text-rose-500" />
              Day Streak
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-rose-500 mt-1.5">
              {kpi.streak}{" "}
              <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                days
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 app-surface rounded-2xl p-5">
          <h3 className="text-sm font-bold mb-1">
            {tab === "daily"
              ? "Planned vs Logged Time per Task (min)"
              : tab === "weekly"
              ? "7-Day Task Completion Breakdown"
              : "Monthly Daily Completion Overview"}
          </h3>
          <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
            {tab === "daily"
              ? "Compare target timer duration against actual focused minutes"
              : "Completed, pending, and time-up tasks across each day"}
          </p>

          <div className="h-[270px] w-full">
            {tab === "daily" ? (
              dailyTaskChartData.length === 0 ? (
                <EmptyChart message="No tasks recorded for this day yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyTaskChartData} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="name" tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                    <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: "var(--chart-tooltip-bg)", color: "var(--chart-tooltip-text)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="Planned" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Logged" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={periodChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="name" tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--chart-tooltip-bg)", color: "var(--chart-tooltip-text)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="Completed" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Pending" stackId="a" fill="#a8a29e" />
                  <Bar dataKey="Overdue" stackId="a" fill="#f43f5e" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Category Distribution Donut */}
        <div className="app-surface rounded-2xl p-5 flex flex-col">
          <h3 className="text-sm font-bold mb-1">Category Distribution</h3>
          <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
            Share of focus time across categories
          </p>

          <div className="h-[200px] w-full">
            {pieData.length === 0 ? (
              <EmptyChart message="No category data yet." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: number) => [`${v} min`, "Time"]}
                    contentStyle={{
                      background: "var(--chart-tooltip-bg)", color: "var(--chart-tooltip-text)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="space-y-2 mt-2 overflow-y-auto flex-1">
            {activeCategories.map((c) => (
              <div
                key={c.category}
                className="flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 font-medium truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: c.color }}
                  />
                  {c.category}
                </span>
                <span className="tabular-nums shrink-0" style={{ color: "var(--text-secondary)" }}>
                  {c.completedCount}/{c.taskCount} ·{" "}
                  {formatDurationSeconds(c.actualSeconds)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Focus Time Trend (Weekly & Monthly) */}
      {tab !== "daily" && (
        <div className="app-surface rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold">Focus Time Trend (minutes)</h3>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Daily logged minutes vs planned target
              </p>
            </div>
            {(tab === "weekly" ? weeklyReport : monthlyReport)?.bestDay && (
              <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-500">
                Best Day:{" "}
                {(tab === "weekly" ? weeklyReport : monthlyReport)?.bestDay} (
                {(tab === "weekly" ? weeklyReport : monthlyReport)?.bestDayCompleted}{" "}
                done)
              </span>
            )}
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={periodChartData}>
                <defs>
                  <linearGradient id="focusGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--chart-tooltip-bg)", color: "var(--chart-tooltip-text)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Minutes"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  fill="url(#focusGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="Planned"
                  stroke="#10b981"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Detail Table */}
      <div className="app-surface rounded-2xl overflow-hidden pb-2">
        <div
          className="px-5 py-4 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h3 className="text-sm font-bold">
            {tab === "daily" ? "Tasks for This Day" : "Top Focus Tasks"}
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr
                className="border-b uppercase text-[10px] tracking-wider"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                <th className="py-3 px-5">Task</th>
                <th className="py-3 px-3">Day</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Planned</th>
                <th className="py-3 px-5 text-right">Logged</th>
              </tr>
            </thead>
            <tbody>
              {(tab === "daily"
                ? dailyReport?.tasks || []
                : tab === "weekly"
                ? weeklyReport?.topTasks || []
                : monthlyReport?.topTasks || []
              ).map((t) => (
                <tr
                  key={t.id}
                  className="border-b last:border-b-0 hover:bg-stone-500/5"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <td className="py-3 px-5 font-semibold">{t.title}</td>
                  <td className="py-3 px-3 tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {t.taskDay}
                  </td>
                  <td className="py-3 px-3">{t.category}</td>
                  <td className="py-3 px-3 capitalize">{t.status}</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDurationMinutes(t.durationMinutes)}
                  </td>
                  <td className="py-3 px-5 text-right tabular-nums font-semibold text-emerald-500">
                    {formatDurationSeconds(t.elapsedSeconds)}
                  </td>
                </tr>
              ))}
              {(tab === "daily"
                ? dailyReport?.tasks || []
                : tab === "weekly"
                ? weeklyReport?.topTasks || []
                : monthlyReport?.topTasks || []
              ).length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center"
                    style={{ color: "var(--text-muted)" }}
                  >
                    No tasks found in this reporting period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div
      className="h-full flex items-center justify-center text-xs rounded-xl border border-dashed"
      style={{
        borderColor: "var(--border-strong)",
        color: "var(--text-muted)",
      }}
    >
      {message}
    </div>
  );
}
