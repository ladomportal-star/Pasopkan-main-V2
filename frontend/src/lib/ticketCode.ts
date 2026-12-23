/**
 * The ticket ID as guests, staff and organizers all see it: PSK-48291736-1. Some old tickets end in
 * a long random part; it is left out, and the server accepts the short form.
 */
export function shownTicketCode(ticketCode: string): string {
  return ticketCode.replace(/^(PSK-\d{12}-\d+)-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, '$1');
}
