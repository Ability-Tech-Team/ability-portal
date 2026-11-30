import { z } from "zod";

/**
 * The portal backend's sign-in and sign-out, called from the browser so that
 * the browser itself receives (and later drops) the backend's HttpOnly
 * `access_token` cookie, which Ability CRM's and Community Admin's APIs accept.
 * The password goes only to the backend, never to the Portal's server. The
 * exception is `next dev`, where `baseUrl` is the local dev server's proxy
 * (src/lib/devApiProxy.ts).
 *
 * `baseUrl` includes the backend's `/portal` prefix (`.../portal/auth/login`).
 * Statuses follow the backend's OpenAPI description (`/docs-json`). Anything
 * else, including a network error, a browser CORS block, or the 404 the
 * backend answers when it can't reach the client's backend, is "unavailable".
 *
 * A person who works in several projects of their organization gets
 * `step: "chooseProject"` with the projects, and no cookie. They choose one
 * and sign in again with `projectId` (the same flow as Amer CRM's sign-in).
 */

const REQUEST_TIMEOUT_MS = 10_000;

/** A project the person can sign in to, from the `chooseProject` answer. */
export type ProjectChoice = { id: number; nameEn: string | null; nameAr: string | null };

const projectName = z.string().trim().max(200).nullish().transform((name) => name || null);

const projectChoiceSchema = z.object({
  step: z.literal("chooseProject"),
  projects: z
    .array(
      z.object({
        id: z.number().int().positive(),
        nameEn: projectName,
        nameAr: projectName,
      }),
    )
    .min(1)
    .max(200),
});

export type PortalSignInResult =
  /** The answer is checked again on the Portal's server before it is stored. */
  | { ok: true; answer: unknown }
  /** Sign in again with one of these projects' `id` as `projectId`. */
  | { ok: false; reason: "choose_project"; projects: ProjectChoice[] }
  | {
      ok: false;
      /**
       * `choice_required`: the backend asks for another choice, such as
       * between organizations (`clientCode`, not offered yet).
       */
      reason: "invalid_credentials" | "choice_required" | "unavailable";
    }
  | { ok: false; reason: "too_many_attempts"; retryAfterSeconds: number | null };

const UNAVAILABLE = { ok: false, reason: "unavailable" } as const;

export async function signIn(
  baseUrl: string,
  credentials: { email: string; password: string; projectId?: number },
): Promise<PortalSignInResult> {
  const { email, password, projectId } = credentials;
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        email,
        password,
        ...(projectId !== undefined ? { projectId } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return UNAVAILABLE;
  }

  switch (response.status) {
    case 200:
      break;
    // 422 is the backend's field validation, which the form mirrors.
    case 401:
    case 422:
      return { ok: false, reason: "invalid_credentials" };
    case 429:
      return {
        ok: false,
        reason: "too_many_attempts",
        retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
      };
    default:
      return UNAVAILABLE;
  }

  const body: unknown = await response.json().catch(() => null);
  const step =
    typeof body === "object" && body !== null && "step" in body
      ? body.step
      : undefined;

  if (step === "done") {
    return { ok: true, answer: body };
  }

  const projectChoice = projectChoiceSchema.safeParse(body);
  if (projectChoice.success) {
    return {
      ok: false,
      reason: "choose_project",
      projects: projectChoice.data.projects,
    };
  }

  return typeof step === "string"
    ? { ok: false, reason: "choice_required" }
    : UNAVAILABLE;
}

/**
 * Asks the backend to clear its `access_token` cookie. Best effort: false
 * when it couldn't be reached.
 */
export async function signOut(baseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** `Retry-After` as seconds: a number of seconds or an HTTP date. */
function parseRetryAfter(value: string | null): number | null {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  const date = Date.parse(trimmed);
  return Number.isNaN(date)
    ? null
    : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}
