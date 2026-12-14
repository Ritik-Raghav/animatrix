const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "4 Dec": the studio's dates are always shown day-first (British English). */
export function formatDay(iso: string): string {
  return DAY.format(new Date(`${iso}T12:00:00Z`));
}
