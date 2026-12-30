interface TimeSelect12hProps {
  value: string; // canonical 24h "HH:MM"
  onChange: (hhmm: string) => void;
  label?: string;
}

const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1); // 1..12
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i); // 0..59

function parse24h(hhmm: string): { hour12: number; minute: number; period: "AM" | "PM" } {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h24 = Number.isNaN(hRaw) ? 0 : Math.max(0, Math.min(23, hRaw));
  const minute = Number.isNaN(mRaw) ? 0 : Math.max(0, Math.min(59, mRaw));
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, period };
}

function to24h(hour12: number, minute: number, period: "AM" | "PM"): string {
  let h24 = hour12 % 12; // 12 -> 0
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function TimeSelect12h({ value, onChange, label }: TimeSelect12hProps) {
  const { hour12, minute, period } = parse24h(value);

  return (
    <div className="flex flex-col gap-1 min-w-0">
      {label && (
        <span
          className="text-[10px] font-bold uppercase tracking-wider"
          style={{ color: "var(--text-muted)" }}
        >
          {label}
        </span>
      )}
      <div className="app-input flex items-center rounded-xl px-2 py-2 gap-0.5 tabular-nums whitespace-nowrap">
        <select
          aria-label={label ? `${label} hour` : "Hour"}
          value={hour12}
          onChange={(e) => onChange(to24h(Number(e.target.value), minute, period))}
          className="bg-transparent outline-none text-xs font-bold cursor-pointer px-1 py-0.5 rounded hover:bg-stone-500/15"
        >
          {HOURS_12.map((h) => (
            <option key={h} value={h}>
              {String(h).padStart(2, "0")}
            </option>
          ))}
        </select>

        <span className="text-xs font-extrabold opacity-50 select-none">:</span>

        <select
          aria-label={label ? `${label} minute` : "Minute"}
          value={minute}
          onChange={(e) => onChange(to24h(hour12, Number(e.target.value), period))}
          className="bg-transparent outline-none text-xs font-bold cursor-pointer px-1 py-0.5 rounded hover:bg-stone-500/15"
        >
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {String(m).padStart(2, "0")}
            </option>
          ))}
        </select>

        <select
          aria-label={label ? `${label} AM/PM` : "AM/PM"}
          value={period}
          onChange={(e) =>
            onChange(to24h(hour12, minute, e.target.value as "AM" | "PM"))
          }
          className="ml-1 bg-amber-500/18 text-[var(--accent-ink)] outline-none text-[11px] font-extrabold cursor-pointer px-1.5 py-0.5 rounded-lg"
        >
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>
    </div>
  );
}
