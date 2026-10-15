import type { DateFormat, TimeFormat } from "@/lib/time";

// The choices on Admin settings › Time and Language (Jake, 2026-10-15). Picking
// a country lists its time zones and suggests its usual date and time format.
export type Region = { code: string; name: string; dateFormat: DateFormat; timeFormat: TimeFormat; zones: [id: string, label: string][] };

export const REGIONS: Region[] = [
  {
    code: "US",
    name: "United States",
    dateFormat: "mdy",
    timeFormat: "12",
    zones: [
      ["America/New_York", "Eastern"],
      ["America/Chicago", "Central"],
      ["America/Denver", "Mountain"],
      ["America/Phoenix", "Arizona"],
      ["America/Los_Angeles", "Pacific"],
      ["America/Anchorage", "Alaska"],
      ["Pacific/Honolulu", "Hawaii"],
      ["America/Puerto_Rico", "Puerto Rico"],
    ],
  },
  {
    code: "CA",
    name: "Canada",
    dateFormat: "ymd",
    timeFormat: "12",
    zones: [
      ["America/St_Johns", "Newfoundland"],
      ["America/Halifax", "Atlantic"],
      ["America/Toronto", "Eastern"],
      ["America/Winnipeg", "Central"],
      ["America/Regina", "Saskatchewan"],
      ["America/Edmonton", "Mountain"],
      ["America/Vancouver", "Pacific"],
    ],
  },
  {
    code: "MX",
    name: "Mexico",
    dateFormat: "dmy",
    timeFormat: "12",
    zones: [
      ["America/Mexico_City", "Central"],
      ["America/Cancun", "Southeast"],
      ["America/Chihuahua", "Chihuahua"],
      ["America/Mazatlan", "Pacific"],
      ["America/Tijuana", "Northwest"],
    ],
  },
  { code: "GB", name: "United Kingdom", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/London", "UK time"]] },
  { code: "IE", name: "Ireland", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/Dublin", "Irish time"]] },
  {
    code: "AU",
    name: "Australia",
    dateFormat: "dmy",
    timeFormat: "12",
    zones: [
      ["Australia/Sydney", "Sydney, Melbourne, Canberra"],
      ["Australia/Brisbane", "Brisbane"],
      ["Australia/Adelaide", "Adelaide"],
      ["Australia/Darwin", "Darwin"],
      ["Australia/Perth", "Perth"],
      ["Australia/Hobart", "Hobart"],
    ],
  },
  { code: "NZ", name: "New Zealand", dateFormat: "dmy", timeFormat: "12", zones: [["Pacific/Auckland", "New Zealand time"]] },
  { code: "DE", name: "Germany", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/Berlin", "Central European"]] },
  { code: "FR", name: "France", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/Paris", "Central European"]] },
  { code: "ES", name: "Spain", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/Madrid", "Central European"]] },
  { code: "IT", name: "Italy", dateFormat: "dmy", timeFormat: "24", zones: [["Europe/Rome", "Central European"]] },
  { code: "JP", name: "Japan", dateFormat: "ymd", timeFormat: "24", zones: [["Asia/Tokyo", "Japan time"]] },
];

export const DATE_FORMATS: { id: DateFormat; label: string }[] = [
  { id: "mdy", label: "MM/DD/YYYY (10/14/2026, Oct 14)" },
  { id: "dmy", label: "DD/MM/YYYY (14/10/2026, 14 Oct)" },
  { id: "ymd", label: "YYYY-MM-DD (2026-10-14, Oct 14)" },
];

export const TIME_FORMATS: { id: TimeFormat; label: string }[] = [
  { id: "12", label: "12-hour (4:30p)" },
  { id: "24", label: "24-hour (16:30)" },
];

export const regionOf = (code: string) => REGIONS.find((r) => r.code === code);
export const isZone = (code: string, zone: string) => !!regionOf(code)?.zones.some(([id]) => id === zone);
