/** Display dates as DD/MM/YYYY across the portal. */

function asDate(dateInput: string | Date | null | undefined): Date | null {
  if (!dateInput) return null;
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function formatDate(dateInput: string | Date | null | undefined): string {
  const date = asDate(dateInput);
  if (!date) return "—";
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(dateInput: string | Date | null | undefined): string {
  const date = asDate(dateInput);
  if (!date) return "—";
  const time = date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${formatDate(date)} ${time}`;
}
