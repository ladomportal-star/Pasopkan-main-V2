import { useCallback, useEffect, useState } from "react";
import { Check, Pause, X } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader } from "./admin/AdminUI";
import { api, type AdminSalesPause } from "../lib/api";
import { tr } from "../lib/adminI18n";

/** Admin list of organizers who asked to pause the ticket sales of a live booking event. */
export default function AdminSalesPauses({
  reloadKey,
  onChange,
  onReviewed,
}: {
  /** Loads the list again when it changes. */
  reloadKey?: number;
  onChange?: (count: number) => void;
  /** The event list is out of date now. */
  onReviewed?: () => void;
}) {
  const [requests, setRequests] = useState<AdminSalesPause[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const res = await api.listSalesPauses();
    if (res.ok && res.data) {
      setRequests(res.data.requests);
      onChange?.(res.data.requests.length);
    } else {
      setError(tr("ໂຫຼດຄຳຂໍຢຸດຂາຍປີ້ບໍ່ສຳເລັດ. ກະລຸນາກົດ ໂຫຼດໃໝ່."));
    }
  }, [onChange]);

  useEffect(() => {
    setError(null);
    void load();
  }, [load, reloadKey]);

  const review = async (eventId: string, approve: boolean) => {
    if (busy) return;
    if (!approve && !reason.trim()) return setError(tr("ກະລຸນາໃສ່ເຫດຜົນທີ່ປະຕິເສດ"));
    setBusy(true);
    setError(null);
    const res = await api.reviewSalesPause(eventId, approve ? { approve } : { approve, reason: reason.trim() });
    if (res.ok) {
      setRejecting(null);
      setReason("");
      onReviewed?.();
    } else {
      setError(res.error || tr("ບັນທຶກບໍ່ສຳເລັດ"));
    }
    // Also after an error: the organizer may have withdrawn the request.
    await load();
    setBusy(false);
  };

  if (!requests.length && !error) return null;

  return (
    <Card>
      <CardHeader
        icon={<Pause className="h-4 w-4" />}
        title={tr("ຄຳຂໍຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
        description={tr("ປີ້ຍັງເປີດຂາຍຢູ່ຈົນກວ່າທ່ານອະນຸມັດ. ຜູ້ຈັດງານເປີດຂາຍຄືນໄດ້ເອງ.")}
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
                <p className="break-words text-sm font-bold text-slate-900">{item.eventTitle}</p>
                <p className="text-xs text-slate-500">{item.organizerName}</p>
              </div>
              <Badge tone="warning" dot>{tr("ລໍຖ້າອະນຸມັດ")}</Badge>
            </div>
            <p className="mt-2 break-words text-sm text-slate-900">
              <span className="font-bold">{tr("ເຫດຜົນ")}:</span> {item.reason}
            </p>
            {rejecting === item.eventId ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  aria-label={tr("ເຫດຜົນທີ່ປະຕິເສດ")}
                  placeholder={tr("ເຫດຜົນທີ່ປະຕິເສດ")}
                  className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <Button variant="danger" size="sm" disabled={busy} onClick={() => void review(item.eventId, false)}>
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
                  disabled={busy}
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
