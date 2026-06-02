import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCircle, Check } from "@phosphor-icons/react";
import { api, fmtDateTime } from "@/lib/api";
import { Loading } from "@/components/Layout";

export default function Notifications() {
  const qc = useQueryClient();
  const { data: notifs = [], isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => (await api.get("/notifications")).data,
  });

  const readMut = useMutation({
    mutationFn: async (id) => (await api.post(`/notifications/${id}/read`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  const readAllMut = useMutation({
    mutationFn: async () => (await api.post("/notifications/read-all")).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });

  if (isLoading) return <Loading />;

  return (
    <div className="p-8 space-y-6 slide-in-up" data-testid="notifications-page">
      <div className="flex items-end justify-between">
        <div>
          <div className="label-meta mb-2">{notifs.filter((n) => !n.read).length} ungelesen · {notifs.length} gesamt</div>
          <h1 className="font-display font-black text-5xl tracking-tighter">Benachrichtigungen.</h1>
        </div>
        <button
          onClick={() => readAllMut.mutate()}
          className="px-5 py-3 border border-neutral-300 text-sm hover:bg-neutral-100 inline-flex items-center gap-2"
          data-testid="notif-read-all"
        >
          <Check size={14} /> Alle als gelesen
        </button>
      </div>

      <div className="bg-white border border-[var(--border)]">
        {notifs.length === 0 ? (
          <div className="p-12 text-center label-meta">Keine Benachrichtigungen.</div>
        ) : (
          notifs.map((n) => (
            <div
              key={n.id}
              className={`px-6 py-4 border-b border-[var(--border)] last:border-b-0 flex items-start gap-4 ${n.read ? "opacity-60" : ""}`}
              data-testid={`notif-${n.id}`}
            >
              <div className={`w-2 h-2 mt-2 ${n.read ? "bg-neutral-300" : "bg-[var(--primary)]"}`} />
              <div className="flex-1">
                <div className="text-sm">{n.message}</div>
                <div className="label-meta mt-1">{fmtDateTime(n.created_at)}</div>
              </div>
              {!n.read && (
                <button
                  onClick={() => readMut.mutate(n.id)}
                  className="text-xs text-neutral-500 hover:text-black inline-flex items-center gap-1"
                  data-testid={`notif-read-${n.id}`}
                >
                  <CheckCircle size={14} /> Gelesen
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
