const API_BASE = import.meta.env.VITE_API_URL ?? "";

export type ApiBody<T = unknown> = {
  success: boolean;
  data?: T;
  message?: string;
};

export function apiUrl(path: string) {
  if (path.startsWith("http")) return path;
  return `${API_BASE}${path}`;
}

const AUTH_PATHS = ["/api/auth/login", "/api/auth/signup", "/api/auth/send-code", "/api/auth/reset-password"];

function shouldRedirectOn401(path: string) {
  if (typeof window === "undefined") return false;
  if (AUTH_PATHS.some((p) => path.startsWith(p))) return false;
  if (window.location.pathname.startsWith("/login") || window.location.pathname.startsWith("/signup")) {
    return false;
  }
  return true;
}

/** Clear stale session and send user to login (expired or missing cookie). */
export function handleUnauthorized(path: string) {
  if (!shouldRedirectOn401(path)) return;
  const from = `${window.location.pathname}${window.location.search}`;
  const params = new URLSearchParams({ reason: "session_expired", from });
  window.location.replace(`/login?${params.toString()}`);
}

export function apiFetch(path: string, init?: RequestInit) {
  return fetch(apiUrl(path), {
    ...init,
    credentials: init?.credentials ?? "include",
  }).then((response) => {
    if (response.status === 401) handleUnauthorized(path);
    return response;
  });
}

/** Parse JSON API responses safely; never throws on empty or HTML bodies. */
export async function parseApiResponse<T = unknown>(response: Response): Promise<ApiBody<T>> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return {
      success: false,
      message:
        response.status === 503
          ? "Service unavailable. Is the API running on port 3023?"
          : `Request failed (${response.status})`,
    };
  }
  try {
    return (await response.json()) as ApiBody<T>;
  } catch {
    return { success: false, message: "Invalid JSON response from server" };
  }
}

export async function apiJson<T = unknown>(path: string, init?: RequestInit) {
  const response = await apiFetch(path, init);
  const body = await parseApiResponse<T>(response);
  return { response, body, ok: response.ok && body.success };
}
