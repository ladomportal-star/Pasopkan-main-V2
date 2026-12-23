// The alert library (~50 KB gzipped) only loads the first time an alert is shown,
// keeping it out of the bundle every visitor downloads.
const loadSwal = () =>
  Promise.all([import("sweetalert2"), import("sweetalert2/dist/sweetalert2.min.css")]).then(
    ([module]) => module.default,
  );

type AlertLanguage = "en" | "lo";

export function showErrorAlert(
  message: string,
  lang: AlertLanguage,
  title?: string,
): Promise<void> {
  const lao = lang === "lo";
  return loadSwal().then((Swal) => Swal.fire({
    icon: "error",
    title: title ?? (lao ? "ດຳເນີນການບໍ່ສຳເລັດ" : "Something went wrong"),
    text: message,
    confirmButtonText: lao ? "ຕົກລົງ" : "Got it",
    confirmButtonColor: "#f4510b",
    buttonsStyling: true,
    heightAuto: false,
    showClass: { popup: "swal2-show" },
    hideClass: { popup: "swal2-hide" },
    customClass: {
      popup: "pasopkan-alert-popup",
      title: "pasopkan-alert-title",
      htmlContainer: "pasopkan-alert-message",
      confirmButton: "pasopkan-alert-confirm",
    },
  })).then(() => undefined);
}

/** Asks before doing something that cannot be undone. Resolves to true only on "confirm". */
export function showConfirmAlert(options: {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
}): Promise<boolean> {
  return loadSwal()
    .then((Swal) =>
      Swal.fire({
        icon: "warning",
        title: options.title,
        text: options.message,
        showCancelButton: true,
        confirmButtonText: options.confirmText,
        cancelButtonText: options.cancelText,
        confirmButtonColor: "#f4510b",
        reverseButtons: true,
        focusCancel: true,
        heightAuto: false,
        customClass: {
          popup: "pasopkan-alert-popup",
          title: "pasopkan-alert-title",
          htmlContainer: "pasopkan-alert-message",
          confirmButton: "pasopkan-alert-confirm",
        },
      }),
    )
    .then((result) => result.isConfirmed);
}
