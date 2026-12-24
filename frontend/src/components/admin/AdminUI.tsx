/**
 * Shared building blocks for PskAdmin. One look across every admin screen:
 * white cards with thin borders on a light grey page, compact controls, and
 * colour used only for meaning (orange = primary action / selection,
 * green / amber / red / blue = status).
 */
import React, { useEffect } from "react";
import { Search, X, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { adminLanguage, tr } from "../../lib/adminI18n";

export const cx = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

/* ------------------------------------------------------------------ buttons */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dark";
type ButtonSize = "sm" | "md";

const buttonBase =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 disabled:pointer-events-none disabled:opacity-50";
const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-adv-orange text-white shadow-sm hover:bg-orange-600",
  secondary: "border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  danger: "bg-rose-600 text-white shadow-sm hover:bg-rose-700",
  dark: "bg-slate-900 text-white shadow-sm hover:bg-slate-800",
};
const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 px-2.5 text-xs",
  md: "h-9 px-3.5 text-sm",
};

/** Class string for a button-styled element (use on <Link> or <label>). */
export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md") {
  return cx(buttonBase, buttonVariants[variant], buttonSizes[size]);
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
}) {
  return (
    <button type={type} className={cx(buttonClass(variant, size), className)} {...props}>
      {icon}
      {children}
    </button>
  );
}

/** Square icon-only button; `label` is both the accessible name and tooltip. */
export function IconButton({
  label,
  tone = "default",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 disabled:pointer-events-none disabled:opacity-40",
        tone === "danger" ? "hover:bg-rose-50 hover:text-rose-600" : "hover:bg-slate-100 hover:text-slate-900",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ surfaces */

export function Card({
  className,
  children,
  padded = true,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  return (
    <div
      className={cx(
        "rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
        padded && "p-4 sm:p-5",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  icon,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <span className="mt-0.5 text-slate-400">{icon}</span>}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ page header */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ stats */

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const toneIcon: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-600",
  brand: "bg-orange-50 text-orange-600",
  success: "bg-emerald-50 text-emerald-600",
  warning: "bg-amber-50 text-amber-600",
  danger: "bg-rose-50 text-rose-600",
  info: "bg-sky-50 text-sky-600",
};

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "neutral",
  onClick,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: Tone;
  onClick?: () => void;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {icon && (
          <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg [&>svg]:h-4 [&>svg]:w-4", toneIcon[tone])}>
            {icon}
          </span>
        )}
      </div>
      <p className="mt-2 break-words text-lg font-semibold leading-tight tabular-nums tracking-tight text-slate-900 sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-slate-500">{hint}</p>}
    </>
  );
  const shell = "rounded-xl border border-slate-200 bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(shell, "transition-colors hover:border-slate-300 hover:bg-slate-50/60")}>
      {body}
    </button>
  ) : (
    <div className={shell}>{body}</div>
  );
}

export function StatGrid({ children, cols = 4 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div
      className={cx(
        "grid grid-cols-2 gap-3 sm:gap-4",
        cols === 3 && "lg:grid-cols-3",
        cols === 4 && "lg:grid-cols-4",
      )}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ badges */

const badgeTones: Record<Tone | "dark", string> = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-500/15",
  brand: "bg-orange-50 text-orange-700 ring-orange-600/20",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/25",
  danger: "bg-rose-50 text-rose-700 ring-rose-600/20",
  info: "bg-sky-50 text-sky-700 ring-sky-600/20",
  dark: "bg-slate-900 text-white ring-slate-900",
};

export function Badge({
  tone = "neutral",
  dot = false,
  children,
  className,
}: {
  tone?: Tone | "dark";
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        badgeTones[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** Lao labels and tones for every status the admin shows. */
const STATUS: Record<string, { label: string; tone: Tone | "dark" }> = {
  published: { label: "ເຜີຍແຜ່ແລ້ວ", tone: "success" },
  pending_review: { label: "ລໍຖ້າກວດ", tone: "warning" },
  draft: { label: "ຮ່າງ", tone: "neutral" },
  rejected: { label: "ຖືກປະຕິເສດ", tone: "danger" },
  cancelled: { label: "ຍົກເລີກແລ້ວ", tone: "danger" },
  completed: { label: "ສຳເລັດແລ້ວ", tone: "neutral" },
  sold_out: { label: "ຂາຍໝົດ", tone: "info" },
  sales_paused: { label: "ຢຸດຂາຍຊົ່ວຄາວ", tone: "warning" },
  pending: { label: "ລໍຖ້າ", tone: "warning" },
  pending_approval: { label: "ລໍຖ້າອະນຸມັດ", tone: "warning" },
  approved: { label: "ອະນຸມັດແລ້ວ", tone: "success" },
  processing: { label: "ກຳລັງດຳເນີນ", tone: "info" },
  succeeded: { label: "ຄືນເງິນແລ້ວ", tone: "success" },
  failed: { label: "ລົ້ມເຫຼວ", tone: "danger" },
  confirmed: { label: "ຢືນຢັນແລ້ວ", tone: "success" },
  paid: { label: "ຈ່າຍແລ້ວ", tone: "success" },
  active: { label: "ໃຊ້ງານ", tone: "success" },
  suspended: { label: "ຖືກລະງັບ", tone: "danger" },
  user: { label: "ຜູ້ໃຊ້", tone: "neutral" },
  organizer: { label: "ຜູ້ຈັດງານ", tone: "info" },
  admin: { label: "ຜູ້ດູແລລະບົບ", tone: "dark" },
};

/** Role badges are singular in English; the same Lao words are plural menu labels. */
const ROLE_EN: Record<string, string> = { user: "User", organizer: "Organizer", admin: "Administrator" };

function labelFor(status: string, lao: string) {
  return adminLanguage() === "en" && ROLE_EN[status] ? ROLE_EN[status] : tr(lao);
}

export function statusLabel(status: string) {
  return STATUS[status] ? labelFor(status, STATUS[status].label) : status.replaceAll("_", " ");
}

export function StatusBadge({ status, dot = true }: { status: string; dot?: boolean }) {
  const meta = STATUS[status] ?? { label: status.replaceAll("_", " "), tone: "neutral" as const };
  const isRole = status === "user" || status === "organizer" || status === "admin";
  return (
    <Badge tone={meta.tone} dot={dot && !isRole}>
      {STATUS[status] ? labelFor(status, meta.label) : meta.label}
    </Badge>
  );
}

/* ------------------------------------------------------------------ inputs */

export const inputClass =
  "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-500/20 disabled:bg-slate-50 disabled:text-slate-500";

export const textareaClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-500/20";

export const selectClass = cx(inputClass, "pr-8");

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cx("block space-y-1.5", className)}>
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
  label?: string;
}) {
  return (
    <label className={cx("relative block min-w-0", className)}>
      <span className="sr-only">{label ?? placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={cx(inputClass, "pl-9")}
      />
    </label>
  );
}

/** Small pill switch for filters (role, status, period...). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: Array<{ value: T; label: React.ReactNode; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cx("inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-0.5", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors",
              active ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:text-slate-800",
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={cx("rounded px-1 tabular-nums", active ? "bg-slate-100 text-slate-600" : "text-slate-400")}>
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Row of filters / search above a list. */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center", className)}>{children}</div>;
}

/* ------------------------------------------------------------------ tables */

export const table = {
  wrap: "overflow-x-auto",
  table: "w-full text-left text-sm",
  thead: "border-b border-slate-200 bg-slate-50/80",
  th: "whitespace-nowrap px-4 py-2.5 text-xs font-medium text-slate-500",
  tbody: "divide-y divide-slate-100",
  tr: "transition-colors hover:bg-slate-50/70",
  td: "px-4 py-3 align-middle text-slate-700",
};

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initial = (name.trim()[0] || "?").toUpperCase();
  return (
    <span
      aria-hidden
      className={cx(
        "grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600",
        className,
      )}
    >
      {initial}
    </span>
  );
}

/* ------------------------------------------------------------------ feedback */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon && (
        <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-400 [&>svg]:h-5 [&>svg]:w-5">
          {icon}
        </span>
      )}
      <p className="mt-3 text-sm font-medium text-slate-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({
  tone = "error",
  children,
  onDismiss,
}: {
  tone?: "error" | "success" | "warning" | "info";
  children: React.ReactNode;
  onDismiss?: () => void;
}) {
  const styles = {
    error: ["border-rose-200 bg-rose-50 text-rose-800", AlertTriangle],
    success: ["border-emerald-200 bg-emerald-50 text-emerald-800", CheckCircle2],
    warning: ["border-amber-200 bg-amber-50 text-amber-900", AlertTriangle],
    info: ["border-sky-200 bg-sky-50 text-sky-800", Info],
  } as const;
  const [cls, Icon] = styles[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm", cls)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-slate-200/70", className)} />;
}

/* ------------------------------------------------------------------ modal */

export function Modal({
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  size = "md",
  tone = "default",
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "lg";
  tone?: "default" | "danger";
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[400] flex items-end justify-center overflow-y-auto bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "w-full overflow-hidden rounded-t-2xl bg-white shadow-xl sm:my-auto sm:rounded-xl",
          size === "lg" ? "sm:max-w-xl" : "sm:max-w-md",
        )}
      >
        <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          {icon && (
            <span
              className={cx(
                "grid h-9 w-9 shrink-0 place-items-center rounded-lg [&>svg]:h-4 [&>svg]:w-4",
                tone === "danger" ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-600",
              )}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <IconButton label={tr("ປິດ")} onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </header>
        <div className="max-h-[70vh] overflow-y-auto">{children}</div>
        {footer && (
          <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:justify-end">
            {footer}
          </footer>
        )}
      </section>
    </div>
  );
}
