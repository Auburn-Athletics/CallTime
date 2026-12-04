/** How many days the activity log keeps entries (Dec 4 2026, Jake: the administrator decides). null keeps everything. */
export const LOG_KEEP_CHOICES = [
  { days: null, label: "Keep everything" },
  { days: 365, label: "1 year" },
  { days: 730, label: "2 years" },
  { days: 1095, label: "3 years" },
  { days: 1825, label: "5 years" },
] as const;
