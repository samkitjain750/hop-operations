const DEFAULT_SESSION_DAYS = 365;

function sessionMaxAgeDays(): number {
  const raw = process.env.SESSION_MAX_AGE_DAYS;
  if (raw == null || raw === "") return DEFAULT_SESSION_DAYS;
  const days = Number(raw);
  return Number.isFinite(days) && days > 0 ? Math.floor(days) : DEFAULT_SESSION_DAYS;
}

/** Cookie max-age and JWT lifetime (days). Default: 365. Set SESSION_MAX_AGE_DAYS in backend/.env */
export function getSessionMaxAgeDays(): number {
  return sessionMaxAgeDays();
}

export function getSessionMaxAgeMs(): number {
  return getSessionMaxAgeDays() * 24 * 60 * 60 * 1000;
}

export function getSessionJwtExpiresIn(): number {
  return getSessionMaxAgeDays() * 24 * 60 * 60;
}
