import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { Alert, Button, Field, Modal, inputClass } from "./admin/AdminUI";
import { tr } from "../lib/adminI18n";

/** Admin confirms pausing one event's ticket sales, or opening them again. */
export default function AdminSalesPauseModal({
  event,
  busy,
  onClose,
  onConfirm,
}: {
  event: { title: string; salesPausedAt?: string | null };
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const paused = !!event.salesPausedAt;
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
            onClick={() => onConfirm(reason.trim())}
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
