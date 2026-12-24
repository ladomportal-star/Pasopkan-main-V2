import { useCallback, useEffect, useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader } from "./admin/AdminUI";
import { api, type AdminSlotRequest } from "../lib/api";
import { tr } from "../lib/adminI18n";

/** Admin list of new time slots that organizers asked to add to live booking events. */
export default function AdminSlotRequests({ reloadKey, onChange }: { reloadKey?: number; onChange?: (count: number) => void }) {
  const [requests, setRequests] = useState<AdminSlotRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const res = await api.listSlotRequests();
    if (res.ok && res.data) {
      setRequests(res.data.requests);
      onChange?.(res.data.requests.length);
    }
  }, [onChange]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const review = async (eventId: string, approve: boolean) => {
    if (busy) return;
    if (!approve && !reason.trim()) {
      setError(tr("ກະລຸນາໃສ່ເຫດຜົນທີ່ປະຕິເສດ"));
      return;
    }
    setBusy(eventId);
    setError(null);
    const res = await api.reviewSlotRequest(eventId, approve ? { approve } : { approve, reason: reason.trim() });
    if (res.ok) {
      setRejecting(null);
      setReason("");
      await load();
    } else {
      setError(res.error || tr("ບັນທຶກບໍ່ສຳເລັດ"));
    }
    setBusy(null);
  };

  if (!requests.length) return null;

  return (
    <Card>
      <CardHeader
        icon={<Clock className="h-4 w-4" />}
        title={tr("ຄຳຂໍປ່ຽນຮອບເວລາ")}
        description={tr("ກິດຈະກຳຍັງເປີດຂາຍຢູ່. ການປ່ຽນຮອບເວລາຈະມີຜົນເມື່ອທ່ານອະນຸມັດ.")}
      />
      {error && (
        <div className="mt-3">
          <Alert tone="error" onDismiss={() => setError(null)}>{error}</Alert>
        </div>
      )}
      <div className="mt-3 space-y-3">
        {requests.map((item) => (
          <div key={item.eventId} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{item.eventTitle}</p>
                <p className="text-xs text-slate-500">{item.organizerName}</p>
              </div>
              <Badge tone="warning" dot>{tr("ລໍຖ້າອະນຸມັດ")}</Badge>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {tr("ຮອບປັດຈຸບັນ")}: <span className="font-mono">{item.currentSlots.join(", ") || "-"}</span>
            </p>
            {item.slots.length > 0 && (
              <p className="mt-1 text-xs text-slate-900">
                {tr("ຂໍເພີ່ມ")}:{" "}
                <span className="font-mono font-bold">
                  {item.slots.map((slot) => `${slot.time} (${slot.capacity})`).join(", ")}
                </span>
              </p>
            )}
            {(item.removeSlots?.length ?? 0) > 0 && (
              <p className="mt-1 text-xs text-rose-700">
                {tr("ຂໍລຶບ")}:{" "}
                <span className="font-mono font-bold line-through">{item.removeSlots!.join(", ")}</span>
              </p>
            )}
            {rejecting === item.eventId ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tr("ເຫດຜົນທີ່ປະຕິເສດ")}
                  className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy === item.eventId}
                  onClick={() => void review(item.eventId, false)}
                >
                  {tr("ຢືນຢັນປະຕິເສດ")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>
                  {tr("ຍົກເລີກ")}
                </Button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Check className="h-4 w-4" />}
                  disabled={busy === item.eventId}
                  onClick={() => void review(item.eventId, true)}
                >
                  {tr("ອະນຸມັດ")}
                </Button>
                <Button
                  size="sm"
                  icon={<X className="h-4 w-4" />}
                  onClick={() => {
                    setRejecting(item.eventId);
                    setReason("");
                  }}
                >
                  {tr("ປະຕິເສດ")}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
