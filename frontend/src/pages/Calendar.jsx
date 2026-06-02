import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { api, PRIO_LABELS } from "@/lib/api";
import { Loading } from "@/components/Layout";

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

export default function Calendar() {
  const today = new Date();
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks-calendar"],
    queryFn: async () => (await api.get("/tasks")).data,
  });

  const tasksByDay = useMemo(() => {
    const m = {};
    tasks.forEach((t) => {
      if (!t.due_date) return;
      const d = new Date(t.due_date);
      if (d.getFullYear() === view.year && d.getMonth() === view.month) {
        const day = d.getDate();
        if (!m[day]) m[day] = [];
        m[day].push(t);
      }
    });
    return m;
  }, [tasks, view]);

  const firstDay = new Date(view.year, view.month, 1);
  const startWeekday = (firstDay.getDay() + 6) % 7; // Monday=0
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const dayNum = i - startWeekday + 1;
    if (dayNum > 0 && dayNum <= daysInMonth) {
      cells.push({ day: dayNum, in: true });
    } else {
      cells.push({ day: null, in: false });
    }
  }

  const prev = () => {
    const m = view.month - 1;
    setView(m < 0 ? { year: view.year - 1, month: 11 } : { ...view, month: m });
  };
  const next = () => {
    const m = view.month + 1;
    setView(m > 11 ? { year: view.year + 1, month: 0 } : { ...view, month: m });
  };

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="calendar-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">Monatsansicht</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Kalender.</h1>
        </div>
        <div className="flex items-center gap-3 bg-white border border-[var(--border)] p-2">
          <button onClick={prev} className="p-2 hover:bg-neutral-100" data-testid="cal-prev">
            <CaretLeft size={16} />
          </button>
          <div className="font-display font-bold text-lg px-4 min-w-[180px] text-center" data-testid="cal-title">
            {MONTHS[view.month]} {view.year}
          </div>
          <button onClick={next} className="p-2 hover:bg-neutral-100" data-testid="cal-next">
            <CaretRight size={16} />
          </button>
        </div>
      </div>

      <div className="bg-white border border-[var(--border)]">
        <div className="grid grid-cols-7 border-b border-[var(--border)]">
          {WEEKDAYS.map((w) => (
            <div key={w} className="label-meta p-3 border-r border-[var(--border)] last:border-r-0">{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((c, idx) => {
            const isToday =
              c.in &&
              c.day === today.getDate() &&
              view.month === today.getMonth() &&
              view.year === today.getFullYear();
            const tasksForDay = c.day ? tasksByDay[c.day] || [] : [];
            return (
              <div
                key={idx}
                className={`min-h-[120px] border-r border-b border-[var(--border)] last:border-r-0 p-2 ${
                  !c.in ? "bg-neutral-50" : ""
                }`}
                data-testid={c.day ? `cal-day-${c.day}` : undefined}
              >
                {c.day && (
                  <div className={`font-mono-ui text-xs mb-2 ${isToday ? "text-[var(--primary)] font-bold" : "text-neutral-500"}`}>
                    {c.day.toString().padStart(2, "0")}
                  </div>
                )}
                <div className="space-y-1">
                  {tasksForDay.slice(0, 3).map((t) => (
                    <div
                      key={t.id}
                      className={`text-[11px] px-1.5 py-0.5 truncate border-l-2 ${
                        t.priority === "critical" || t.priority === "high"
                          ? "border-[var(--danger)] bg-red-50"
                          : t.status === "done"
                          ? "border-[var(--success)] bg-green-50 line-through text-neutral-400"
                          : "border-[var(--primary)] bg-blue-50"
                      }`}
                      title={t.title}
                    >
                      {t.title}
                    </div>
                  ))}
                  {tasksForDay.length > 3 && (
                    <div className="label-meta">+{tasksForDay.length - 3} mehr</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
