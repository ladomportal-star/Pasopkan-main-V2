import { formatEventDateDDMMYYYY, todayInLaos } from '../../lib/dateFormat';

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
    soundHint: 'High sound: let in. Low sound: stop.',
    fastMode: 'Fast mode',
    fastHint: 'Valid tickets are checked in at once, with no confirm tap.',
    typeCode: 'Type code',
    typeCodeTitle: 'Type the ticket ID',
    typeCodeHint: 'Type the numbers of the ticket ID, with the last number too. No need for PSK.',
    guestList: 'Guests',
    settings: 'Settings',
    lastGuest: 'Last guest',
    of: 'of',
    places: 'places',
    ticketType: 'Ticket',
    group: 'Group',
    check: 'Check',
    staff: 'Staff',
    language: 'Language',
    checkedIn: 'Checked in',
    checkedInToday: 'In today',
    noCheckins: 'No guests yet. Scan the first ticket.',
    noMatch: 'No guest found',
    search: 'Search name or ticket ID',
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
    ended: 'Event is over',
    endedReason: 'Do not let in. Check-in is closed.',
    lastDay: 'Last day',
    used: 'Already used',
    usedReason: 'Stop. Check when it was used.',
    unknown: 'Ticket not found',
    otherEvent: 'Other event',
    unpaid: 'Not paid',
    cancelled: 'Cancelled ticket',
    refundWaiting: 'Refund requested',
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
    cameraError: 'ເປີດກ້ອງບໍ່ໄດ້. ອະນຸຍາດກ້ອງໃນການຕັ້ງຄ່າບຣາວເຊີ ແລ້ວລອງໃໝ່, ຫຼື ພິມລະຫັດປີ້.',
    lightOn: 'ເປີດໄຟ',
    lightOff: 'ປິດໄຟ',
    noLight: 'ອຸປະກອນນີ້ບໍ່ມີໄຟ',
    sound: 'ສຽງ',
    soundHint: 'ສຽງສູງ: ໃຫ້ເຂົ້າ. ສຽງຕ່ຳ: ຢຸດ.',
    fastMode: 'ໂໝດໄວ',
    fastHint: 'ປີ້ຖືກຕ້ອງຈະເຊັກອິນທັນທີ ໂດຍບໍ່ຕ້ອງກົດຢືນຢັນ.',
    typeCode: 'ພິມລະຫັດ',
    typeCodeTitle: 'ພິມລະຫັດປີ້',
    typeCodeHint: 'ພິມຕົວເລກຂອງລະຫັດປີ້ ລວມທັງເລກສຸດທ້າຍ. ບໍ່ຕ້ອງພິມ PSK.',
    guestList: 'ລູກຄ້າ',
    settings: 'ຕັ້ງຄ່າ',
    lastGuest: 'ລູກຄ້າລ່າສຸດ',
    of: 'ຈາກ',
    places: 'ບ່ອນ',
    ticketType: 'ປີ້',
    group: 'ກຸ່ມ',
    check: 'ກວດ',
    staff: 'ພະນັກງານ',
    language: 'ພາສາ',
    checkedIn: 'ເຊັກອິນແລ້ວ',
    checkedInToday: 'ເຂົ້າມື້ນີ້',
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
    ended: 'ງານຈົບແລ້ວ',
    endedReason: 'ຫ້າມໃຫ້ເຂົ້າ. ປິດເຊັກອິນແລ້ວ.',
    lastDay: 'ວັນສຸດທ້າຍ',
    used: 'ປີ້ໃຊ້ແລ້ວ',
    usedReason: 'ຢຸດກ່ອນ. ກວດເບິ່ງເວລາທີ່ໃຊ້.',
    unknown: 'ບໍ່ພົບປີ້ນີ້',
    otherEvent: 'ປີ້ຂອງງານອື່ນ',
    unpaid: 'ຍັງບໍ່ໄດ້ຊຳລະເງິນ',
    cancelled: 'ປີ້ຖືກຍົກເລີກ',
    refundWaiting: 'ຂໍຄືນເງິນແລ້ວ',
    bookedFor: 'ຈອງໄວ້',
    eventDay: 'ວັນງານ',
    today: 'ມື້ນີ້',
    usedAt: 'ໃຊ້ແລ້ວ',
    yes: 'ແມ່ນ',
    no: 'ບໍ່',
  },
};
export type ScannerText = typeof scannerText.en;

/**
 * The ticket ID is PSK-48291736-1, and its digits alone are enough: 48291736-1. The order number
 * from a message (PSK48291736) works too and means ticket 1. Older orders have 12 digits.
 */
export function typedTicketCode(text: string): string {
  const order = /^(?:PSK[\s-]*)?(\d{8}|\d{12})(?:[\s-]+(\d+))?$/i.exec(text.trim());
  return order ? `PSK-${order[1]}-${order[2] ?? 1}` : text.trim();
}

/** An ISO time as "23/12/2026 18:45" in Laos. */
export function laosDateTime(at: string): { day: string; time: string } {
  const lao = new Date(Date.parse(at) + 7 * 3_600_000).toISOString();
  return { day: lao.slice(0, 10), time: lao.slice(11, 16) };
}

/** The time, with the date when it was not today. */
export function whenOf(at: string): string {
  const { day, time } = laosDateTime(at);
  return day === todayInLaos() ? time : `${formatEventDateDDMMYYYY(day)} ${time}`;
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
