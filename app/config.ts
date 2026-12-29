// App settings come from environment variables (see .env.example).
// NEXT_PUBLIC_* values are built into the page, so restart `npm run dev` / rebuild after changing them.

const flag = (value: string | undefined, fallback: boolean) =>
  value?.trim() ? ["true", "1", "yes", "on"].includes(value.trim().toLowerCase()) : fallback;

export const APP_CONFIG = {
  // true: Softcoding company celebration; false: the original public quiz
  IS_COMPANY_MODE: flag(process.env.NEXT_PUBLIC_IS_COMPANY_MODE, false),
  COMPANY_NAME: process.env.NEXT_PUBLIC_COMPANY_NAME?.trim() || "Softcoding Solutions",
  COMPANY_SHORT_NAME: process.env.NEXT_PUBLIC_COMPANY_SHORT_NAME?.trim() || "Softcoding",
  // true (default): plain quiz for everyone, no videos, gifts or animations, straight to the result
  STATIC_MODE: flag(process.env.NEXT_PUBLIC_STATIC_MODE, true),
};
