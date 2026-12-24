import React, { useEffect, useId, useState } from "react";
import { Download, Loader2, Save, Trash2, UploadCloud } from "lucide-react";
import LoginSide, { LOGIN_SENTENCE } from "./LoginSide";
import {
  DEFAULT_LOGIN_PICTURE_SETTINGS,
  getLoginPictureSettings,
  saveLoginPictureSettings,
  type LoginPictureSettings,
} from "../lib/siteSettings";

const BEST_SIZE = 1800;
/** Smaller pictures are stretched on a normal computer screen. */
const SMALLEST_SHARP = 1000;

/** Shrinks a chosen picture for the web. Throws when the browser cannot open the file. */
async function preparePicture(file: File) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, BEST_SIZE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  // JPEG has no see-through parts; without this they would turn black.
  context.fillStyle = "#FF6A13";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return {
    imageUrl: canvas.toDataURL("image/jpeg", 0.85),
    small: Math.min(picture.width, picture.height) < SMALLEST_SHARP,
  };
}

/** The real left side of the login page, drawn smaller. Sizes are what common screens leave for it. */
const Preview = ({ label, width, height, lang, picture }: {
  label: string;
  width: number;
  height: number;
  lang: "en" | "lo";
  picture: LoginPictureSettings;
}) => (
  <figure className="[--scale:0.36] xl:[--scale:0.46]">
    <div
      className="overflow-hidden rounded-xl border border-gray-200"
      style={{ width: `calc(${width}px * var(--scale))`, height: `calc(${height}px * var(--scale))` }}
    >
      <div className="grid origin-top-left" style={{ width, height, transform: "scale(var(--scale))" }}>
        <LoginSide lang={lang} picture={picture} className="flex h-full" />
      </div>
    </div>
    <figcaption className="mt-2 text-sm text-slate-600">{label}</figcaption>
  </figure>
);

/** Admin: choose the picture on the left side of the login page. */
export default function LoginPictureEditor({ lang, addActivityLog }: {
  lang: "en" | "lo";
  addActivityLog: (action: string, details: string) => void;
}) {
  const say = (en: string, lo: string) => (lang === "en" ? en : lo);
  const id = useId();
  const [saved, setSaved] = useState<LoginPictureSettings | null>(null);
  const [form, setForm] = useState<LoginPictureSettings>(DEFAULT_LOGIN_PICTURE_SETTINGS);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<"open" | "save" | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);

  const load = async () => {
    setLoadFailed(false);
    try {
      const settings = await getLoginPictureSettings();
      setSaved(settings);
      setForm(settings);
    } catch {
      setLoadFailed(true);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const change = (part: Partial<LoginPictureSettings>) => {
    setForm((current) => ({ ...current, ...part }));
    setNote(null);
  };

  const choose = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // Lets the same file be chosen again.
    if (!file) return;
    setBusy("open");
    try {
      const { imageUrl, small } = await preparePicture(file);
      change({ imageUrl });
      if (small) {
        setNote({
          kind: "warn",
          text: say(
            `This picture is small, so it may look blurry. ${BEST_SIZE} × ${BEST_SIZE} px is best.`,
            `ຮູບນີ້ນ້ອຍ ຈຶ່ງອາດບໍ່ຄົມຊັດ. ຂະໜາດທີ່ດີທີ່ສຸດແມ່ນ ${BEST_SIZE} × ${BEST_SIZE} px.`,
          ),
        });
      }
    } catch {
      setNote({
        kind: "error",
        text: say("This file can't be opened. Choose a JPG or PNG picture.", "ເປີດໄຟລ໌ນີ້ບໍ່ໄດ້. ກະລຸນາເລືອກຮູບ JPG ຫຼື PNG."),
      });
    }
    setBusy(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("save");
    setNote(null);
    try {
      const settings = await saveLoginPictureSettings(form);
      setSaved(settings);
      setForm(settings);
      addActivityLog("Site settings updated", "Updated the login page picture");
      setNote({
        kind: "ok",
        text: say(
          "Saved. All visitors will see it within 10 minutes.",
          "ບັນທຶກແລ້ວ. ຜູ້ເຂົ້າຊົມທຸກຄົນຈະເຫັນພາຍໃນ 10 ນາທີ.",
        ),
      });
    } catch {
      setNote({
        kind: "error",
        text: say("Not saved. Check your internet and try again.", "ບັນທຶກບໍ່ໄດ້. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່."),
      });
    }
    setBusy(null);
  };

  if (!saved) {
    return (
      <div className="grid min-h-60 place-items-center text-sm text-slate-600">
        {loadFailed ? (
          <div className="text-center">
            <p role="alert">{say("The login picture could not be loaded.", "ໂຫຼດຮູບໜ້າເຂົ້າລະບົບບໍ່ໄດ້.")}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 min-h-11 rounded-xl border border-gray-300 px-5 font-bold hover:bg-gray-50"
            >
              {say("Try again", "ລອງໃໝ່")}
            </button>
          </div>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-adv-orange" />
        )}
      </div>
    );
  }

  const changed = JSON.stringify(form) !== JSON.stringify(saved);
  const field =
    "mt-1.5 min-h-11 w-full rounded-xl border border-gray-300 bg-white px-4 text-base text-adv-slate placeholder:text-slate-500 focus:border-adv-orange focus:outline-none";
  const sideButton =
    "inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-bold text-adv-slate hover:bg-gray-50";

  return (
    <form onSubmit={save} className="space-y-8">
      <div className="border-b border-gray-100 pb-4">
        <h3 className="text-lg font-bold text-adv-slate">{say("Login page picture", "ຮູບໜ້າເຂົ້າລະບົບ")}</h3>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          {say(
            "Shown on the left side of the login page on computers. Phones do not show it.",
            "ສະແດງຢູ່ດ້ານຊ້າຍຂອງໜ້າເຂົ້າລະບົບໃນຄອມພິວເຕີ. ໃນໂທລະສັບຈະບໍ່ສະແດງ.",
          )}
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-wrap items-start gap-4">
          <Preview label={say("Computer", "ຄອມພິວເຕີ")} width={720} height={790} lang={lang} picture={form} />
          <Preview label={say("Tablet", "ແທັບເລັດ")} width={590} height={820} lang={lang} picture={form} />
        </div>

        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-adv-orange-deep px-5 text-sm font-bold text-white hover:bg-[#A83800] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-adv-orange-deep">
                {busy === "open" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                {form.imageUrl ? say("Change picture", "ປ່ຽນຮູບ") : say("Upload picture", "ອັບໂຫຼດຮູບ")}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy !== null} onChange={choose} />
              </label>
              {form.imageUrl && (
                <button type="button" disabled={busy !== null} onClick={() => change({ imageUrl: "" })} className={sideButton}>
                  <Trash2 className="h-4 w-4" />
                  {say("Use the orange ticket", "ໃຊ້ປີ້ສີສົ້ມຄືເກົ່າ")}
                </button>
              )}
              <a href="/login-picture-template.png" download className={sideButton}>
                <Download className="h-4 w-4" />
                {say("Template", "ແມ່ແບບ")}
              </a>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {say(
                `Best size: ${BEST_SIZE} × ${BEST_SIZE} px, JPG or PNG. Keep important things in the middle, because the sides can be cut off.`,
                `ຂະໜາດທີ່ດີທີ່ສຸດ: ${BEST_SIZE} × ${BEST_SIZE} px, JPG ຫຼື PNG. ວາງສິ່ງສຳຄັນໄວ້ກາງຮູບ ເພາະດ້ານຂ້າງອາດຖືກຕັດອອກ.`,
              )}
            </p>
          </div>

          {form.imageUrl && (
            <>
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={form.showText}
                  onChange={(event) => change({ showText: event.target.checked })}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-adv-orange-deep"
                />
                <span className="text-sm leading-6">
                  <span className="font-bold text-adv-slate">
                    {say("Show the logo and text on the picture", "ສະແດງໂລໂກ້ ແລະ ຂໍ້ຄວາມເທິງຮູບ")}
                  </span>
                  <span className="block text-slate-600">
                    {say("Turn this off if your picture already has them.", "ປິດໄວ້ ຖ້າໃນຮູບຂອງທ່ານມີແລ້ວ.")}
                  </span>
                </span>
              </label>
              {form.showText && (
                <div className="space-y-4">
                  {(["lo", "en"] as const).map((language) => (
                    <div key={language}>
                      <label htmlFor={`${id}-${language}`} className="text-sm font-bold text-adv-slate">
                        {language === "lo" ? say("Text in Lao", "ຂໍ້ຄວາມພາສາລາວ") : say("Text in English", "ຂໍ້ຄວາມພາສາອັງກິດ")}
                      </label>
                      <input
                        id={`${id}-${language}`}
                        lang={language}
                        maxLength={90}
                        value={form[`text_${language}`]}
                        placeholder={LOGIN_SENTENCE[language]}
                        onChange={(event) => change({ [`text_${language}`]: event.target.value })}
                        className={field}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-4 border-t border-gray-100 pt-6">
        {note && (
          <p
            role={note.kind === "error" ? "alert" : "status"}
            className={`text-sm leading-6 ${{ ok: "text-green-700", warn: "text-amber-800", error: "text-red-700" }[note.kind]}`}
          >
            {note.text}
          </p>
        )}
        <button
          type="submit"
          disabled={!changed || busy !== null}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-adv-orange-deep px-8 text-sm font-bold text-white hover:bg-[#A83800] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {busy === "save" ? say("Saving…", "ກຳລັງບັນທຶກ…") : say("Save", "ບັນທຶກ")}
        </button>
      </div>
    </form>
  );
}
