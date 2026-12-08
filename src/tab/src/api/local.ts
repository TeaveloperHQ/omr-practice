// 교실 서버(omr-practice.exe) 입장 — 학생은 학번·이름, 교사는 서버 PC 에서만.

export interface LocalInfo {
  local: true;
  /** 다른 기기가 들어올 주소 (QR 에 담긴 것) */
  joinUrl: string;
  /** 서버를 켠 PC 에서 연 화면인지 — 교사 화면은 이때만 */
  onServer: boolean;
  /** 학생이 들어올 주소의 연결 방식 — 유선이면 학생 와이파이와 다른 망일 수 있다 */
  media?: "wireless" | "wired" | "unknown";
  /** 이 PC 의 교내망 주소 후보 */
  candidates?: string[];
}

export type JoinRequest = { role: "student"; studentId: string; name: string } | { role: "teacher"; name: string };

const TOKEN_KEY = "omr-local-token";

export async function probeLocal(): Promise<LocalInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch("/api/local/info", { signal: controller.signal });
    if (!response.ok) return null;
    const info = (await response.json()) as Partial<LocalInfo>;
    return info.local === true ? (info as LocalInfo) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const localToken = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export async function localJoin(request: JoinRequest): Promise<void> {
  const response = await fetch("/api/local/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const body = (await response.json().catch(() => null)) as { token?: string; message?: string } | null;
  if (!response.ok || !body?.token) throw new Error(body?.message ?? `들어오지 못했습니다. (${response.status})`);
  localToken.set(body.token);
}

export async function localLeave(): Promise<void> {
  const token = localToken.get();
  localToken.clear();
  if (token) await fetch("/api/local/leave", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
}
