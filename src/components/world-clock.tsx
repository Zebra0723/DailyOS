"use client";

import * as React from "react";
import { Plus, X, Search, Clock, CalendarClock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { TimePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ymdInTz } from "@/lib/dates-tz";
import { loadRemote, saveRemote, debounce } from "@/lib/sync";

interface Zone {
  city: string;
  zone: string;
}

const keyFor = (userId: string) => `dailyos-worldclock:${userId}`;

const FALLBACK_ZONES = [
  "Europe/London",
  "Europe/Paris",
  "Europe/Geneva",
  "America/New_York",
  "America/Los_Angeles",
  "America/Chicago",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Asia/Dubai",
  "Asia/Hong_Kong",
  "Australia/Sydney",
  "Europe/Moscow",
  "America/Sao_Paulo",
  "Africa/Johannesburg",
];

function cityFromZone(zone: string): string {
  return zone.split("/").pop()!.replace(/_/g, " ");
}

// Common cities whose name doesn't match their IANA zone's last segment, so a
// search for them (e.g. "Mumbai" → Asia/Kolkata) still finds a result.
const CITY_ALIASES: Zone[] = [
  { city: "Mumbai", zone: "Asia/Kolkata" },
  { city: "Delhi", zone: "Asia/Kolkata" },
  { city: "Bangalore", zone: "Asia/Kolkata" },
  { city: "Beijing", zone: "Asia/Shanghai" },
  { city: "Manchester", zone: "Europe/London" },
  { city: "Birmingham", zone: "Europe/London" },
  { city: "Edinburgh", zone: "Europe/London" },
  { city: "Glasgow", zone: "Europe/London" },
  { city: "Washington", zone: "America/New_York" },
  { city: "Boston", zone: "America/New_York" },
  { city: "Miami", zone: "America/New_York" },
  { city: "Atlanta", zone: "America/New_York" },
  { city: "San Francisco", zone: "America/Los_Angeles" },
  { city: "Seattle", zone: "America/Los_Angeles" },
  { city: "Las Vegas", zone: "America/Los_Angeles" },
  { city: "Munich", zone: "Europe/Berlin" },
  { city: "Frankfurt", zone: "Europe/Berlin" },
  { city: "Geneva", zone: "Europe/Zurich" },
  { city: "Milan", zone: "Europe/Rome" },
  { city: "Barcelona", zone: "Europe/Madrid" },
  { city: "Cape Town", zone: "Africa/Johannesburg" },
  { city: "Abu Dhabi", zone: "Asia/Dubai" },
  { city: "Melbourne", zone: "Australia/Melbourne" },
];

function allZones(): Zone[] {
  let zones: string[] = [];
  try {
    const sv = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] })
      .supportedValuesOf;
    zones = sv ? sv("timeZone") : [];
  } catch {
    zones = [];
  }
  if (!zones.length) zones = FALLBACK_ZONES;
  const base = zones.map((z) => ({ zone: z, city: cityFromZone(z) }));
  return [...base, ...CITY_ALIASES];
}

function timeParts(zone: string, now: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)?.value ?? "0", 10);
  const ms = now.getMilliseconds();
  return { h: get("hour") % 24, m: get("minute"), s: get("second") + ms / 1000 };
}

function dateLabel(zone: string, now: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now);
}

export function WorldClock({ userId }: { userId: string }) {
  const key = keyFor(userId);
  const [cities, setCities] = React.useState<Zone[] | null>(null);
  const [query, setQuery] = React.useState("");
  const [, setTick] = React.useState(0);

  const zones = React.useMemo(() => allZones(), []);
  // Debounced backup to the account (survives a move to a native app / new
  // device); best-effort, falls back to local storage.
  const saveDebounced = React.useMemo(
    () => debounce((k: string, v: unknown) => void saveRemote(k, v), 800),
    [],
  );

  // Load saved cities: prefer the account-synced copy, then local, then seed a
  // few classics on first ever visit.
  React.useEffect(() => {
    let active = true;
    (async () => {
      let initial: Zone[] | null = null;
      try {
        const raw = localStorage.getItem(key);
        if (raw) initial = JSON.parse(raw) as Zone[];
      } catch {
        /* ignore */
      }
      const remote = await loadRemote<Zone[]>(key);
      if (!active) return;
      if (Array.isArray(remote)) {
        initial = remote;
        try {
          localStorage.setItem(key, JSON.stringify(remote));
        } catch {
          /* ignore */
        }
      } else if (!initial) {
        initial = ["Europe/London", "America/New_York", "Asia/Tokyo"].map((z) => ({
          zone: z,
          city: cityFromZone(z),
        }));
        try {
          localStorage.setItem(key, JSON.stringify(initial));
        } catch {
          /* ignore */
        }
        void saveRemote(key, initial);
      }
      setCities(initial ?? []);
    })();
    return () => {
      active = false;
    };
  }, [key]);

  // Smooth sweep — requestAnimationFrame for mechanical-movement hands.
  React.useEffect(() => {
    let raf: number;
    const loop = () => {
      setTick((t) => t + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  function persist(next: Zone[]) {
    setCities(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    saveDebounced(key, next);
  }

  const matches = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return zones
      .filter((z) => z.city.toLowerCase().includes(q) || z.zone.toLowerCase().includes(q))
      .slice(0, 6);
  }, [query, zones]);

  function add(z: Zone) {
    const cur = cities ?? [];
    if (!cur.some((c) => c.zone === z.zone)) persist([...cur, z]);
    setQuery("");
  }
  function remove(zone: string) {
    if (!cities) return;
    persist(cities.filter((c) => c.zone !== zone));
  }

  const now = new Date();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="World Clock"
        description="Keeping calls, family and travel straight across time zones is its own little life-admin chore — so DailyOS handles it. Add any city and see its time at a glance (on a watch we made beautiful on purpose)."
      />

      {/* Search */}
      <div className="relative mb-6 max-w-md">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && matches[0] && add(matches[0])}
            placeholder="Add a city — London, Tokyo, New York…"
            className="pl-9"
          />
        </div>
        {matches.length > 0 && (
          <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-2xl glass shadow-elevated animate-scale-in">
            {matches.map((z) => (
              <button
                key={z.zone}
                onClick={() => add(z)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
              >
                <Plus className="size-3.5 text-muted-foreground" />
                <span className="font-medium">{z.city}</span>
                <span className="truncate text-xs text-muted-foreground">{z.zone}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {cities && cities.length > 0 && <MeetingPlanner cities={cities} />}

      {cities === null ? null : cities.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <Clock className="size-6 text-primary" />
            Add a city above to see its time on a luxury analogue watch.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
          {cities.map((c) => {
            const { h, m, s } = timeParts(c.zone, now);
            const dayNum = new Intl.DateTimeFormat("en-GB", {
              timeZone: c.zone,
              day: "numeric",
            }).format(now);
            return (
              <div key={c.zone} className="group relative flex flex-col items-center gap-2">
                <button
                  onClick={() => remove(c.zone)}
                  className="absolute right-1 top-1 z-10 grid size-8 place-items-center rounded-full border bg-background/80 text-muted-foreground transition-opacity hover:text-foreground sm:size-7 sm:border-0 sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Remove ${c.city}`}
                >
                  <X className="size-4 sm:size-3.5" />
                </button>
                <AnalogueWatch h={h} m={m} s={s} city={c.city} dateNum={dayNum} />
                <div className="text-center">
                  <p className="text-base font-semibold">{c.city}</p>
                  <p className="font-mono text-sm text-muted-foreground">
                    {String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:
                    {String(Math.floor(s)).padStart(2, "0")}
                  </p>
                  <p className="text-xs text-muted-foreground/70">
                    {dateLabel(c.zone, now)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Meeting time planner across zones. */
function MeetingPlanner({ cities }: { cities: Zone[] }) {
  const [open, setOpen] = React.useState(false);
  const localTz = React.useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);
  const [time, setTime] = React.useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  });

  // The chosen time today, as an absolute instant in the user's own timezone
  // (the browser parses the naive value in local time).
  const instant = React.useMemo(() => {
    const now = new Date();
    const [h, m] = time.split(":").map(Number);
    const d = new Date(now);
    d.setHours(h || 0, m || 0, 0, 0);
    return d;
  }, [time]);

  const baseDay = ymdInTz(instant, localTz);
  const fmt = (zone: string) =>
    instant.toLocaleTimeString("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
    });
  const dayDelta = (zone: string) => {
    const a = Date.parse(`${ymdInTz(instant, zone)}T00:00:00Z`);
    const b = Date.parse(`${baseDay}T00:00:00Z`);
    const days = Math.round((a - b) / 86_400_000);
    return days === 0 ? "" : days > 0 ? " (+1 day)" : " (−1 day)";
  };

  const rows = [
    { zone: localTz, city: "You", you: true },
    ...cities.filter((c) => c.zone !== localTz).map((c) => ({ ...c, you: false })),
  ];

  return (
    <Card className="mb-6">
      <CardContent className="pt-5">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2 text-left"
        >
          <CalendarClock className="size-4 text-primary" />
          <span className="font-medium">Plan a meeting</span>
          <span className="ml-auto text-sm text-muted-foreground">
            {open ? "Hide" : "Pick a time"}
          </span>
        </button>

        {open && (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Your time</span>
              <TimePicker
                value={time}
                onChange={setTime}
                className="w-32"
              />
              <span className="text-xs text-muted-foreground">today</span>
            </div>
            <ul className="divide-y rounded-xl border">
              {rows.map((r) => (
                <li
                  key={r.zone}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className={r.you ? "font-medium" : ""}>
                    {r.you ? "You" : cityFromZone(r.zone)}
                  </span>
                  <span className="tabular-nums">
                    {fmt(r.zone)}
                    <span className="text-muted-foreground">{dayDelta(r.zone)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AnalogueWatch({
  h,
  m,
  s,
  city,
  dateNum,
}: {
  h: number;
  m: number;
  s: number;
  city: string;
  dateNum: string;
}) {
  const secAngle = s * 6;
  const minAngle = m * 6 + s * 0.1;
  const hourAngle = (h % 12) * 30 + m * 0.5;

  const cx = 100, cy = 100;
  // Rounded cushion-octagon case.
  const w = 76, hh = 78, c = 18;
  const octPts = (sx: number) => {
    const W = w * sx, H = hh * sx, C = c * sx;
    return [
      [cx - (W - C), cy - H],
      [cx + (W - C), cy - H],
      [cx + W, cy - (H - C)],
      [cx + W, cy + (H - C)],
      [cx + (W - C), cy + H],
      [cx - (W - C), cy + H],
      [cx - W, cy + (H - C)],
      [cx - W, cy - (H - C)],
    ]
      .map((p) => p.join(","))
      .join(" ");
  };

  const nums = [12, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]; // 3 omitted for the date
  const markers = Array.from({ length: 12 }, (_, i) => i * 30);
  const grid = Array.from({ length: 9 }, (_, i) => 44 + i * 14);

  return (
    <svg viewBox="0 0 200 200" className="w-full max-w-[320px] drop-shadow-xl">
      <defs>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="hsl(var(--card))" />
          <stop offset="0.5" stopColor="hsl(var(--muted))" />
          <stop offset="1" stopColor="hsl(var(--muted-foreground))" />
        </linearGradient>
        <radialGradient id="dial" cx="0.5" cy="0.42" r="0.8">
          <stop offset="0" stopColor="hsl(var(--grad-to))" />
          <stop offset="0.55" stopColor="hsl(var(--grad-via))" />
          <stop offset="1" stopColor="hsl(var(--grad-from))" />
        </radialGradient>
        <clipPath id="dialClip">
          <circle cx="100" cy="100" r="59" />
        </clipPath>
      </defs>

      {/* Strap lugs (top & bottom) + crown (right) */}
      <rect x="86" y="16" width="28" height="14" rx="4" fill="url(#steel)" />
      <rect x="86" y="170" width="28" height="14" rx="4" fill="url(#steel)" />
      <rect x="176" y="94" width="10" height="12" rx="2" fill="url(#steel)" stroke="hsl(var(--muted-foreground))" strokeWidth="0.5" />

      {/* Case + brushed bezel */}
      <polygon points={octPts(1)} fill="url(#steel)" stroke="hsl(var(--muted-foreground))" strokeWidth="1.5" strokeLinejoin="round" />
      <polygon points={octPts(0.9)} fill="hsl(var(--primary))" stroke="hsl(var(--card))" strokeWidth="0.8" strokeLinejoin="round" />

      {/* Dial */}
      <circle cx="100" cy="100" r="59" fill="url(#dial)" />

      {/* Embossed grid texture */}
      <g clipPath="url(#dialClip)">
        <g stroke="hsl(var(--grad-from))" strokeWidth="1.3" opacity="0.55">
          {grid.map((p) => (
            <line key={`v${p}`} x1={p} y1="40" x2={p} y2="160" />
          ))}
          {grid.map((p) => (
            <line key={`h${p}`} x1="40" y1={p} x2="160" y2={p} />
          ))}
        </g>
        <g stroke="hsl(var(--primary-foreground))" strokeWidth="0.6" opacity="0.4">
          {grid.map((p) => (
            <line key={`vh${p}`} x1={p + 1} y1="40" x2={p + 1} y2="160" />
          ))}
          {grid.map((p) => (
            <line key={`hh${p}`} x1="40" y1={p + 1} x2="160" y2={p + 1} />
          ))}
        </g>
      </g>

      {/* Outer luminous baton markers */}
      {markers.map((a) => (
        <rect
          key={a}
          x="98.8"
          y="44"
          width="2.4"
          height="6"
          rx="1"
          fill="hsl(var(--primary-foreground))"
          transform={`rotate(${a} 100 100)`}
        />
      ))}

      {/* Applied Arabic numerals */}
      {nums.map((n) => {
        const a = (n * 30 * Math.PI) / 180;
        const r = 41;
        return (
          <text
            key={n}
            x={cx + r * Math.sin(a)}
            y={cy - r * Math.cos(a)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="9.5"
            fontWeight="700"
            fontFamily="'Arial Rounded MT Bold', Arial, sans-serif"
            fill="hsl(var(--primary-foreground))"
          >
            {n}
          </text>
        );
      })}

      {/* Date window at 3 o'clock */}
      <rect x="130" y="93" width="15" height="14" rx="1.5" fill="hsl(var(--card))" stroke="hsl(var(--border))" strokeWidth="0.5" />
      <text x="137.5" y="100.5" textAnchor="middle" dominantBaseline="central" fontSize="9" fontWeight="700" fill="hsl(var(--card-foreground))">
        {dateNum}
      </text>

      {/* Brand + city */}
      <text x="100" y="76" textAnchor="middle" fill="hsl(var(--primary-foreground))" fontSize="8" letterSpacing="0.4" fontWeight="700" fontFamily="Georgia, serif">
        DailyOS
      </text>
      <text x="100" y="86" textAnchor="middle" fill="hsl(var(--primary-foreground))" fillOpacity={0.7} fontSize="6" letterSpacing="0.6" fontFamily="Georgia, serif">
        {city}
      </text>

      {/* Hands */}
      <rect x="98.2" y="60" width="3.6" height="44" rx="1.8" fill="hsl(var(--primary-foreground))" stroke="hsl(var(--primary))" strokeWidth="0.4" transform={`rotate(${hourAngle} 100 100)`} />
      <rect x="98.8" y="46" width="2.4" height="58" rx="1.2" fill="hsl(var(--primary-foreground))" stroke="hsl(var(--primary))" strokeWidth="0.4" transform={`rotate(${minAngle} 100 100)`} />
      <line x1="100" y1="114" x2="100" y2="46" stroke="hsl(var(--primary-foreground))" strokeWidth="0.9" transform={`rotate(${secAngle} 100 100)`} />
      <circle cx="100" cy="100" r="3" fill="hsl(var(--primary-foreground))" />
      <circle cx="100" cy="100" r="1.2" fill="hsl(var(--primary))" />
    </svg>
  );
}
