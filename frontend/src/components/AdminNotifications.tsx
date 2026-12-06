import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Bell, CalendarDays, Clock, Send, ShieldCheck, Upload, Users, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  IconButton,
  inputClass,
  SearchInput,
  Segmented,
  Skeleton,
  textareaClass,
} from "./admin/AdminUI";
import { api } from "../lib/api";

export type AdminBroadcastItem = {
  id: string;
  title: string;
  message: string;
  category: "new_event" | "urgent";
  audience: "all" | "organizers";
  imageUrl: string | null;
  scheduledAt: string | null;
  recipientCount: number;
  readCount: number;
  createdAt: string;
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.readAsDataURL(file);
  });
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  })
    .format(date)
    .toUpperCase();
}

export default function AdminNotifications({ token }: { token: string | null }) {
  const [broadcasts, setBroadcasts] = useState<AdminBroadcastItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messageText, setMessageText] = useState("");
  const [search, setSearch] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<"new_event" | "urgent">("new_event");
  const [audience, setAudience] = useState<"all" | "organizers">("all");
  const [bodyMessage, setBodyMessage] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const authOptions = useMemo(() => ({ token, throwOnError: true as const }), [token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.get<{ broadcasts: AdminBroadcastItem[] }>(
        "/admin/notifications",
        authOptions,
      );
      setBroadcasts(result.data?.broadcasts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notification history");
    } finally {
      setLoading(false);
    }
  }, [authOptions, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleBroadcasts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return broadcasts;
    return broadcasts.filter((item) =>
      [item.title, item.message, item.category, item.audience]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [broadcasts, search]);

  async function handleFileSelect(file: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("ຮອງຮັບສະເພາະຮູບ PNG, JPEG ຫຼື WebP");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("ຮູບພາບຕ້ອງບໍ່ເກີນ 5 MB");
      return;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      setImageDataUrl(dataUrl);
      setImageName(file.name);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read image");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || !bodyMessage.trim()) {
      setError("ກະລຸນາປ້ອນຫົວຂໍ້ ແລະ ຂໍ້ຄວາມການແຈ້ງເຕືອນ");
      return;
    }
    // datetime-local has no time zone; convert from the admin's local time.
    const scheduledIso = scheduledAt ? new Date(scheduledAt).toISOString() : null;
    if (scheduledIso && new Date(scheduledIso).getTime() < Date.now() - 60_000) {
      setError("ເວລາສົ່ງຕ້ອງເປັນເວລາໃນອະນາຄົດ");
      return;
    }
    setSending(true);
    setError("");
    setMessageText("");
    try {
      const result = await api.post<{ broadcast: AdminBroadcastItem }>(
        "/admin/notifications/broadcast",
        {
          title: title.trim(),
          message: bodyMessage.trim(),
          category,
          audience,
          imageDataUrl,
          scheduledAt: scheduledIso,
        },
        authOptions,
      );
      if (result.data?.broadcast) {
        setBroadcasts((prev) => [result.data!.broadcast, ...prev]);
      } else {
        await load();
      }
      setTitle("");
      setBodyMessage("");
      setImageDataUrl(null);
      setImageName("");
      setScheduledAt("");
      setMessageText("ສົ່ງການແຈ້ງເຕືອນສຳເລັດແລ້ວ");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send notification");
    } finally {
      setSending(false);
    }
  }

  const fmtWhen = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
      {messageText && !error && <Alert tone="success" onDismiss={() => setMessageText("")}>{messageText}</Alert>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card padded={false}>
          <div className="border-b border-slate-100 p-4 sm:p-5">
            <CardHeader title="ສົ່ງການແຈ້ງເຕືອນໃໝ່" description="ສະແດງໃນໜ້າການແຈ້ງເຕືອນ ແລະ ໄອຄອນກະດິ່ງຂອງຜູ້ຮັບ" icon={<Bell className="h-4 w-4" />} />
          </div>
          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4 p-4 sm:p-5">
            <Field label="ຫົວຂໍ້">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="ເຊັ່ນ: ປີ້ງານບຸນທາດຫຼວງເປີດຂາຍແລ້ວ"
                maxLength={200}
                className={inputClass}
              />
            </Field>
            <Field label="ຂໍ້ຄວາມ" hint={`${bodyMessage.length}/2000`}>
              <textarea
                rows={4}
                value={bodyMessage}
                onChange={(event) => setBodyMessage(event.target.value)}
                placeholder="ຂໍ້ຄວາມທີ່ຜູ້ຮັບຈະເຫັນ"
                maxLength={2000}
                className={textareaClass}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-slate-700">ປະເພດ</p>
                <Segmented
                  label="ປະເພດ"
                  value={category}
                  onChange={(value) => setCategory(value as typeof category)}
                  options={[
                    { value: "new_event", label: <><CalendarDays className="h-3.5 w-3.5" /> ກິດຈະກຳໃໝ່</> },
                    { value: "urgent", label: <><AlertCircle className="h-3.5 w-3.5" /> ດ່ວນ</> },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-slate-700">ສົ່ງຫາ</p>
                <Segmented
                  label="ສົ່ງຫາ"
                  value={audience}
                  onChange={(value) => setAudience(value as typeof audience)}
                  options={[
                    { value: "all", label: <><Users className="h-3.5 w-3.5" /> ຜູ້ໃຊ້ທັງໝົດ</> },
                    { value: "organizers", label: <><ShieldCheck className="h-3.5 w-3.5" /> ຜູ້ຈັດງານ</> },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-700">ຮູບ <span className="font-normal text-slate-400">(ບໍ່ບັງຄັບ)</span></p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void handleFileSelect(file);
                }}
              />
              {imageDataUrl ? (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                  <img src={imageDataUrl} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{imageName || "ຮູບທີ່ເລືອກ"}</span>
                  <IconButton
                    label="ລຶບຮູບ"
                    onClick={() => {
                      setImageDataUrl(null);
                      setImageName("");
                    }}
                  >
                    <X className="h-4 w-4" />
                  </IconButton>
                </div>
              ) : (
                <Button onClick={() => fileInputRef.current?.click()} icon={<Upload className="h-4 w-4" />}>
                  ເລືອກຮູບ (JPG, PNG, WebP · ສູງສຸດ 5 MB)
                </Button>
              )}
            </div>

            <Field label="ເວລາສົ່ງ" hint="ປະຫວ່າງໄວ້ເພື່ອສົ່ງທັນທີ. ເວລາຕາມເຄື່ອງຂອງທ່ານ.">
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                className={`${inputClass} sm:w-64`}
              />
            </Field>

            {/* What the recipient will see */}
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3">
              <p className="mb-2 text-xs font-medium text-slate-500">ຕົວຢ່າງ</p>
              <div className="flex gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                    category === "urgent" ? "bg-rose-50 text-rose-600" : "bg-orange-50 text-orange-600"
                  }`}
                >
                  {category === "urgent" ? <AlertCircle className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{title.trim() || "ຫົວຂໍ້ການແຈ້ງເຕືອນ"}</p>
                  <p className="line-clamp-2 text-sm text-slate-500">{bodyMessage.trim() || "ຂໍ້ຄວາມຈະສະແດງຢູ່ບ່ອນນີ້"}</p>
                </div>
                {imageDataUrl && <img src={imageDataUrl} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />}
              </div>
            </div>

            <div className="flex flex-col-reverse items-stretch gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                {audience === "organizers" ? "ສົ່ງຫາຜູ້ຈັດງານທຸກຄົນ" : "ສົ່ງຫາຜູ້ໃຊ້ທຸກຄົນ"}
                {scheduledAt ? ` · ${fmtWhen(new Date(scheduledAt).toISOString())}` : " · ທັນທີ"}
              </p>
              <Button type="submit" variant="primary" disabled={sending || !title.trim() || !bodyMessage.trim()} icon={<Send className="h-4 w-4" />}>
                {sending ? "ກຳລັງສົ່ງ…" : scheduledAt ? "ຕັ້ງເວລາສົ່ງ" : "ສົ່ງດຽວນີ້"}
              </Button>
            </div>
          </form>
        </Card>

        <Card padded={false}>
          <div className="space-y-3 border-b border-slate-100 p-4 sm:p-5">
            <CardHeader title="ປະຫວັດການສົ່ງ" description={`${broadcasts.length} ລາຍການລ່າສຸດ`} />
            <SearchInput value={search} onChange={setSearch} placeholder="ຄົ້ນຫາຫົວຂໍ້ ຫຼື ຂໍ້ຄວາມ" />
          </div>
          {loading && broadcasts.length === 0 ? (
            <div className="space-y-2 p-4">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : visibleBroadcasts.length === 0 ? (
            <EmptyState icon={<Bell />} title={search ? "ບໍ່ພົບລາຍການ" : "ຍັງບໍ່ໄດ້ສົ່ງການແຈ້ງເຕືອນ"} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleBroadcasts.map((item) => {
                const scheduled = !!item.scheduledAt && new Date(item.scheduledAt).getTime() > Date.now();
                const readRate = item.recipientCount ? Math.round((item.readCount / item.recipientCount) * 100) : 0;
                return (
                  <li key={item.id} className="p-4 sm:px-5">
                    <div className="flex items-start gap-3">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-slate-100 text-slate-400">
                          {item.category === "urgent" ? <AlertCircle className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="min-w-0 truncate text-sm font-medium text-slate-900">{item.title}</p>
                          {item.category === "urgent" && <Badge tone="danger">ດ່ວນ</Badge>}
                        </div>
                        {item.message && <p className="mt-0.5 line-clamp-1 text-sm text-slate-500">{item.message}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          {scheduled ? (
                            <Badge tone="warning"><Clock className="h-3 w-3" /> ຕັ້ງເວລາ {fmtWhen(item.scheduledAt!)}</Badge>
                          ) : (
                            <Badge tone="success" dot>ສົ່ງແລ້ວ {shortDate(item.scheduledAt ?? item.createdAt)}</Badge>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            {item.audience === "organizers" ? "ຜູ້ຈັດງານ" : "ທຸກຄົນ"} · {item.recipientCount.toLocaleString()} ຄົນ
                          </span>
                        </div>
                        {!scheduled && item.recipientCount > 0 && (
                          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                              <span className="block h-full rounded-full bg-orange-500" style={{ width: `${readRate}%` }} />
                            </span>
                            <span className="tabular-nums">ອ່ານແລ້ວ {item.readCount.toLocaleString()} ({readRate}%)</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
