-- Dec 7 list (Jake): Accessibility Settings for each employee - Text Size, High Contrast, Dark Mode, Reduced Motion and
-- how ticking timers behave. Saved on the person as JSON text so the choices follow them to every device.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "a11y_prefs" text;
