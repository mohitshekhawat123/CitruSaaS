import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export const api = axios.create({
  baseURL: API_BASE_URL,
});

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

let redirectingToLogin = false;
function handleUnauthorized() {
  // Session expired/invalid: clear it and send the user to sign in.
  localStorage.removeItem("token");
  localStorage.removeItem("userId");
  localStorage.removeItem("isPremium");
  if (!redirectingToLogin && !window.location.pathname.startsWith("/login")) {
    redirectingToLogin = true;
    window.location.href = "/login";
  }
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Don't bounce on failed login/signup attempts themselves.
    const url: string = error?.config?.url ?? "";
    if (error?.response?.status === 401 && !url.includes("/users/login") && !url.includes("/users/signup")) {
      handleUnauthorized();
    }
    return Promise.reject(error);
  }
);

/**
 * fetch() with the JWT attached. Use for every authenticated API call;
 * a 401 clears the session and redirects to /login.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  for (const [key, value] of Object.entries(authHeaders())) headers.set(key, value);
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) handleUnauthorized();
  return response;
}
