"use client";

import * as React from "react";
import Link from "next/link";
import { Home, ArrowRight, Check } from "lucide-react";
import { homeOSStorageKeyFor, HOMEOS_SYNC_KEY } from "@/lib/homeos/store";
import { loadRemote, saveRemote } from "@/lib/sync";
import type { DailyOSTodayAction, HomeOSData } from "@/lib/homeos/types";
import { MODULE_LABEL } from "@/components/homeos/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function readActions(key: string): DailyOSTodayAction[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const data = JSON.parse(raw) as HomeOSData;
    return Array.isArray(data.todayActions) ? data.todayActions : [];
  } catch {
    return [];
  }
}

/**
 * Shows HomeOS-created actions on the DailyOS Today page. Reads the per-user
 * HomeOS blob directly (local first, then the synced copy) so it works without
 * the HomeOS provider. Renders nothing when there are no HomeOS actions.
 */
export function HomeOSTodayActions({ userId }: { userId: string }) {
  const key = homeOSStorageKeyFor(userId);
  const [actions, setActions] = React.useState<DailyOSTodayAction[] | null>(null);

  React.useEffect(() => {
    let active = true;
    setActions(readActions(key)); // instant paint from this device

    // Then reconcile with the account copy. HomeOSProvider treats the remote as
    // the winner, so mirror it here too — otherwise a toggle below would be
    // built on a stale base and get overwritten the next time HomeOS hydrates.
    (async () => {
      const remote = await loadRemote<HomeOSData>(HOMEOS_SYNC_KEY);
      if (!active || !remote || !Array.isArray(remote.subscriptions)) return;
      try {
        localStorage.setItem(key, JSON.stringify(remote));
      } catch {
        /* ignore quota errors */
      }
      setActions(Array.isArray(remote.todayActions) ? remote.todayActions : []);
    })();

    return () => {
      active = false;
    };
  }, [key]);

  function setStatus(id: string, status: DailyOSTodayAction["status"]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const d = JSON.parse(raw) as HomeOSData;
      d.todayActions = (d.todayActions ?? []).map((a) =>
        a.id === id ? { ...a, status } : a,
      );
      localStorage.setItem(key, JSON.stringify(d));
      setActions(d.todayActions);
      // Push to the account as well. Without this the next HomeOS hydration
      // pulls the older remote blob (remote wins) and silently reverts the tick.
      void saveRemote(HOMEOS_SYNC_KEY, d);
    } catch {
      /* ignore */
    }
  }

  if (!actions || actions.length === 0) return null;

  return (
    <Card className="mb-6 animate-fade-in border-primary/20">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Home className="size-4 text-primary" /> From HomeOS
        </CardTitle>
        <Link
          href="/homeos"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          Open HomeOS <ArrowRight className="size-3.5" />
        </Link>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-2">
        {actions.map((a) => {
          const done = a.status === "Done";
          return (
            <div
              key={a.id}
              className="flex items-center gap-3 rounded-lg border p-3"
            >
              <button
                onClick={() => setStatus(a.id, done ? "Not Started" : "Done")}
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
                  done
                    ? "border-success bg-success text-success-foreground"
                    : "border-input hover:border-primary",
                )}
                aria-label={done ? "Mark not done" : "Mark done"}
              >
                {done && <Check className="size-3.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", done && "line-through opacity-60")}>
                  {a.title}
                </p>
                <p className="text-xs text-muted-foreground">
                  {MODULE_LABEL[a.sourceModule ?? "HomeOS"]}
                  {a.estimatedMinutes ? ` · ~${a.estimatedMinutes} min` : ""}
                </p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
