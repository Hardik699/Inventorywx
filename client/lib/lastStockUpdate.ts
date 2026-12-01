export type LastStockUpdate = { date: string; time: string };

export const lastStockUpdateChangedEvent = "last-stock-update-changed";

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatLastStockUpdate({ date, time }: LastStockUpdate) {
  const [hours, minutes] = time.split(":").map(Number);
  const [, month, day] = date.split("-").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${period} ${day} ${monthNames[month - 1]}`;
}
