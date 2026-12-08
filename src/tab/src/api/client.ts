import type {
  MeResponse,
  MySubmissionsResponse,
  PracticeSetsResponse,
  ReviewRequest,
  SubmissionDetailResponse,
  SubmissionsResponse,
  SubmitRequest,
  SubmitResponse,
} from "@omr-practice/shared";

interface ApiError {
  error: string;
  message: string;
}

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** @param getToken 교실 서버에 들어올 때 받은 토큰 */
export function createApiClient(getToken: () => Promise<string>) {
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const token = await getToken();
    const response = await fetch(`/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as ApiError | null;
      throw new ApiRequestError(response.status, error?.message ?? `요청에 실패했습니다. (${response.status})`);
    }
    return response;
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await send(method, path, body);
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }

  return {
    me: () => request<MeResponse>("GET", "/me"),
    sets: () => request<PracticeSetsResponse>("GET", "/sets"),

    // 본인 것만 (학번은 서버가 토큰에서 뽑는다)
    submit: (body: SubmitRequest) => request<SubmitResponse>("POST", "/my-submissions", body),
    mySubmissions: (setId: string) => request<MySubmissionsResponse>("GET", `/my-submissions/${encodeURIComponent(setId)}`),

    // 교사 전용
    submissions: (setId: string) => request<SubmissionsResponse>("GET", `/submissions?setId=${encodeURIComponent(setId)}`),
    submission: (id: string) => request<SubmissionDetailResponse>("GET", `/submissions/${id}`),
    /** 잉크 그림 → 화면에 겹칠 blob: 주소 (다 쓰면 URL.revokeObjectURL) */
    inkUrl: async (id: string, side: "front" | "back") =>
      URL.createObjectURL(await (await send("GET", `/submissions/${id}/ink/${side}`)).blob()),
    review: (id: string, body: ReviewRequest) => request<void>("PATCH", `/submissions/${id}/review`, body),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
