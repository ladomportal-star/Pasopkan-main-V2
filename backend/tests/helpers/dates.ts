/** A Vientiane calendar day `n` days from today (YYYY-MM-DD), inside the booking window. */
export const soon = (n: number) =>
  new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
