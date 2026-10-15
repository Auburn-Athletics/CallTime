/** What the delete confirmation says: it can't be undone, and what goes with them. */
export const deleteMessage = (first: string, last: string) =>
  `Delete ${first} ${last}? They come off the Staff lists for good and their upcoming shifts become open spots. Their past shifts, clock-ins and time sheets stay in Reports and Payroll.`;

export function TrashIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.5 5.5h13M8 5.5V4a1 1 0 011-1h2a1 1 0 011 1v1.5M5 5.5l.8 10.6a1.5 1.5 0 001.5 1.4h5.4a1.5 1.5 0 001.5-1.4L15 5.5M8.5 9v5M11.5 9v5" />
    </svg>
  );
}
