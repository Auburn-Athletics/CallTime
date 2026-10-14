// Postgres error codes, as both the Postgres client and the embedded database
// report them (on the error itself or on its cause, when Drizzle wraps it).

function codeOf(error: unknown): string | undefined {
  for (let e = error, depth = 0; e && typeof e === "object" && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

/** True when a write broke a unique rule, such as a second open clock-in for one person. */
export const isUniqueViolation = (error: unknown) => codeOf(error) === "23505";
