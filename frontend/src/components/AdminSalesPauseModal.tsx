import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Alert, Button, Field, Modal, inputClass } from "./admin/AdminUI";
import { api, type SalesPause } from "../lib/api";
import { tr } from "../lib/adminI18n";

/** Admin confirms pausing one event's ticket sales, or opening them again. */
export default function AdminSalesPauseModal({
  event,
  onClose,
  onConfirm,
}: {
  event: { id: string; title: string; salesPausedAt?: string | null };
  onClose: () => void;
  /** Resolves to an error message, or null when it worked. */
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<SalesPause["request"]>(null);
  const paused = !!event.salesPausedAt;

  // Why it was paused, or what the organizer is asking for.
  useEffect(() => {
    void api.getSalesPause(event.id).then((res) => {
      if (res.ok) setRequest(res.data?.request ?? null);
    });
  }, [event.id]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    setError(await onConfirm(reason.trim()));
    setBusy(false);
  };
  return (
    <Modal
      title={paused ? tr("ເປີດຂາຍປີ້ຄືນ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
      subtitle={event.title}
      icon={paused ? <Play /> : <Pause />}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{tr("ກັບຄືນ")}</Button>
          <Button
            variant="primary"
            disabled={busy || (!paused && !reason.trim())}
            onClick={() => void confirm()}
            icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          >
            {paused ? tr("ເປີດຂາຍປີ້ຄືນ") : tr("ຢຸດຂາຍປີ້ຊົ່ວຄາວ")}
          </Button>
        </>
      }
    >
      <div className="space-y-4 p-5">
        <Alert tone="warning">
          {paused
            ? tr("ລູກຄ້າຈະຊື້ປີ້ໄດ້ທັນທີ. ຜູ້ຈັດງານຈະໄດ້ຮັບແຈ້ງເຕືອນ.")
            : tr("ຈະບໍ່ມີໃຜຊື້ປີ້ໃໝ່ໄດ້. ປີ້ທີ່ຂາຍແລ້ວຍັງໃຊ້ໄດ້. ມີແຕ່ຜູ້ດູແລລະບົບທີ່ເປີດຂາຍຄືນໄດ້.")}
        </Alert>
        {request && (paused || request.status === "pending") && (
          <p className="break-words text-sm text-slate-700">
            <span className="font-semibold text-slate-900">
              {!paused
                ? tr("ຜູ້ຈັດງານຂໍຢຸດຂາຍ")
                : request.byAdmin
                  ? tr("ຢຸດໂດຍຜູ້ດູແລລະບົບ")
                  : tr("ຢຸດຕາມຄຳຂໍຂອງຜູ້ຈັດງານ")}
              :
            </span>{" "}
            {request.reason}
          </p>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        {!paused && (
          <Field label={tr("ເຫດຜົນ")} hint={tr("ຜູ້ຈັດງານຈະເຫັນເຫດຜົນນີ້.")}>
            <input
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}
