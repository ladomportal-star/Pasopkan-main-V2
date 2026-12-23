/** Words on the staff scan page. Staff read them at arm's length, so keep them short. */
export const scannerText = {
  en: {
    openCamera: 'Open Camera',
    openCameraHint: "Then point it at the guest's QR code",
    closeCamera: 'Turn Off Camera',
    pointCamera: 'Point at the QR code',
    checking: 'Checking…',
    cameraError:
      'The camera did not open. Allow the camera in your browser settings and try again, or type the ticket code.',
    lightOn: 'Turn on light',
    lightOff: 'Turn off light',
    noLight: 'This device has no light',
    sound: 'Sound',
    soundHint: 'High = OK, low = stop',
    fastMode: 'Fast mode',
    fastHint: 'No confirm tap',
    typeCode: 'QR code not working? Type the ticket code',
    check: 'Check',
    checkedIn: 'Checked in',
    checkedInToday: 'In today',
    recent: 'Recent guests',
    noCheckins: 'No guests yet. Scan the first ticket.',
    noMatch: 'No guest found',
    search: 'Search name or ticket code',
    showMore: 'Show more',
    answers: 'Answers',
    close: 'Close',
    guest: 'Guest',
    valid: 'Valid ticket',
    validReason: 'Tap Confirm Entry, then let in.',
    confirm: 'Confirm Entry',
    next: 'Scan Next Ticket',
    doNotLetIn: 'Do not let in.',
    wrongDay: 'Wrong day',
    wrongDayReason: 'Do not let in. Only the organizer can change the day.',
    tooEarlyReason: 'Do not let in. Check-in opens on the event day.',
    used: 'Already used',
    usedReason: 'Stop. Check when it was used.',
    unknown: 'Ticket not found',
    otherEvent: 'Other event',
    unpaid: 'Not paid',
    cancelled: 'Cancelled ticket',
    bookedFor: 'Booked for',
    eventDay: 'Event day',
    today: 'Today',
    usedAt: 'Used',
    yes: 'Yes',
    no: 'No',
  },
  lo: {
    openCamera: 'ເປີດກ້ອງ',
    openCameraHint: 'ແລ້ວສ່ອງໃສ່ QR ຂອງລູກຄ້າ',
    closeCamera: 'ປິດກ້ອງ',
    pointCamera: 'ສ່ອງໃສ່ QR ຂອງປີ້',
    checking: 'ກຳລັງກວດ…',
    cameraError:
      'ເປີດກ້ອງບໍ່ໄດ້. ອະນຸຍາດກ້ອງໃນການຕັ້ງຄ່າບຣາວເຊີ ແລ້ວລອງໃໝ່, ຫຼື ພິມລະຫັດປີ້.',
    lightOn: 'ເປີດໄຟ',
    lightOff: 'ປິດໄຟ',
    noLight: 'ອຸປະກອນນີ້ບໍ່ມີໄຟ',
    sound: 'ສຽງ',
    soundHint: 'ສູງ = ໄດ້, ຕ່ຳ = ຢຸດ',
    fastMode: 'ໂໝດໄວ',
    fastHint: 'ບໍ່ຕ້ອງກົດຢືນຢັນ',
    typeCode: 'ສະແກນ QR ບໍ່ໄດ້? ພິມລະຫັດປີ້',
    check: 'ກວດ',
    checkedIn: 'ເຊັກອິນແລ້ວ',
    checkedInToday: 'ເຂົ້າມື້ນີ້',
    recent: 'ລູກຄ້າລ່າສຸດ',
    noCheckins: 'ຍັງບໍ່ມີລູກຄ້າ. ສະແກນປີ້ໃບທຳອິດ.',
    noMatch: 'ບໍ່ພົບລູກຄ້າ',
    search: 'ຄົ້ນຫາຊື່ ຫຼື ລະຫັດປີ້',
    showMore: 'ເບິ່ງເພີ່ມ',
    answers: 'ຄຳຕອບ',
    close: 'ປິດ',
    guest: 'ລູກຄ້າ',
    valid: 'ປີ້ຖືກຕ້ອງ',
    validReason: 'ກົດຢືນຢັນ ແລ້ວໃຫ້ເຂົ້າ.',
    confirm: 'ຢືນຢັນການເຂົ້າ',
    next: 'ສະແກນປີ້ຖັດໄປ',
    doNotLetIn: 'ຫ້າມໃຫ້ເຂົ້າ.',
    wrongDay: 'ຜິດວັນ',
    wrongDayReason: 'ຫ້າມໃຫ້ເຂົ້າ. ມີແຕ່ຜູ້ຈັດງານທີ່ປ່ຽນວັນໄດ້.',
    tooEarlyReason: 'ຫ້າມໃຫ້ເຂົ້າ. ເຊັກອິນໄດ້ໃນວັນງານ.',
    used: 'ປີ້ໃຊ້ແລ້ວ',
    usedReason: 'ຢຸດກ່ອນ. ກວດເບິ່ງເວລາທີ່ໃຊ້.',
    unknown: 'ບໍ່ພົບປີ້ນີ້',
    otherEvent: 'ປີ້ຂອງງານອື່ນ',
    unpaid: 'ຍັງບໍ່ໄດ້ຊຳລະເງິນ',
    cancelled: 'ປີ້ຖືກຍົກເລີກ',
    bookedFor: 'ຈອງໄວ້',
    eventDay: 'ວັນງານ',
    today: 'ມື້ນີ້',
    usedAt: 'ໃຊ້ແລ້ວ',
    yes: 'ແມ່ນ',
    no: 'ບໍ່',
  },
};
export type ScannerText = typeof scannerText.en;

/** An ISO time as "23/12/2026 18:45" in Laos. */
export function laosDateTime(at: string): { day: string; time: string } {
  const lao = new Date(Date.parse(at) + 7 * 3_600_000).toISOString();
  return { day: lao.slice(0, 10), time: lao.slice(11, 16) };
}

export type Answers = Record<string, string | string[]> | null | undefined;
type Question = { id?: string; label?: string; title?: string };

/** The guest's answers with the question's own words, without the empty ones. */
export function answerRows(answers: Answers, questions: Question[] | undefined, t: ScannerText) {
  return Object.entries(answers ?? {})
    .map(([key, value]) => {
      const question = questions?.find((q) => q.id === key || q.label === key || q.title === key);
      const raw: unknown = value;
      return {
        label: question?.label || question?.title || key,
        value: Array.isArray(raw)
          ? raw.join(', ')
          : typeof raw === 'boolean'
            ? raw
              ? t.yes
              : t.no
            : String(raw ?? ''),
      };
    })
    .filter((row) => row.value !== '');
}
