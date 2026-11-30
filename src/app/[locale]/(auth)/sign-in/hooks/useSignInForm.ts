import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import { formLocale, formString } from "@/src/lib/formData";
import { getPortalApiUrl } from "@/src/lib/portalApi";
import { signIn } from "@/src/services/portalAuth";
import { toRetryMinutes } from "../../_shared/validation";
import { completeSignIn } from "../actions";
import { validateSignInFields } from "../schema";
import type { ProjectStepError, SignInFormState } from "../types";

type ProjectStepState = Extract<SignInFormState, { status: "chooseProject" }>;

const initialState: SignInFormState = { status: "idle", email: "" };

/**
 * Signs in with the portal backend from the browser, so the browser receives
 * the backend's session cookie, then has the Portal's server store the answer
 * for the products and open the next page. A person in several projects
 * chooses one first (`submitProjectChoice`).
 */
export async function submitSignIn(
  previous: SignInFormState,
  formData: FormData,
): Promise<SignInFormState> {
  // Only the project step's form sends `projectId`.
  if (formData.has("projectId")) {
    return previous.status === "chooseProject"
      ? submitProjectChoice(previous, formData)
      : { status: "idle", email: previous.email };
  }

  const email = formString(formData, "email").trim();
  const password = formString(formData, "password");
  const fieldErrors = validateSignInFields({ email, password });

  if (fieldErrors.email || fieldErrors.password) {
    return { status: "invalid", email, fieldErrors };
  }

  const baseUrl = getPortalApiUrl();
  const result = baseUrl
    ? await signIn(baseUrl, { email, password })
    : ({ ok: false, reason: "unavailable" } as const);

  if (!result.ok) {
    if (result.reason === "choose_project") {
      return {
        status: "chooseProject",
        email,
        projects: result.projects,
        error: null,
        retryAfterMinutes: null,
      };
    }
    return {
      status: "failed",
      email,
      error: result.reason,
      retryAfterMinutes:
        result.reason === "too_many_attempts"
          ? toRetryMinutes(result.retryAfterSeconds)
          : null,
    };
  }

  try {
    return await completeSignIn({
      email,
      answer: result.answer,
      returnTo: formString(formData, "returnTo") || null,
      locale: formLocale(formData),
    });
  } catch (error) {
    // Opening the next page rejects with Next.js's redirect; let it through.
    unstable_rethrow(error);
    // The Portal's server didn't store the session, e.g. a proxy in front of
    // it refused the request: say so on the form, not on an error page.
    return {
      status: "failed",
      email,
      error: "unavailable",
      retryAfterMinutes: null,
    };
  }
}

/**
 * The project step, as in Amer CRM: the person chooses one of the projects
 * the backend listed and types the password again, and the sign-in is sent
 * again with `projectId`. The email is the first step's; the password is
 * never kept between the steps.
 */
async function submitProjectChoice(
  previous: ProjectStepState,
  formData: FormData,
): Promise<SignInFormState> {
  const step = (
    error: ProjectStepError,
    retryAfterMinutes: number | null = null,
    projects = previous.projects,
  ): ProjectStepState => ({
    status: "chooseProject",
    email: previous.email,
    projects,
    error,
    retryAfterMinutes,
  });

  const projectId = Number(formString(formData, "projectId"));
  if (!previous.projects.some((project) => project.id === projectId)) {
    return step("project_required");
  }

  const password = formString(formData, "password");
  const passwordError = validateSignInFields({
    email: previous.email,
    password,
  }).password;
  if (passwordError) {
    return step(passwordError);
  }

  const baseUrl = getPortalApiUrl();
  const result = baseUrl
    ? await signIn(baseUrl, { email: previous.email, password, projectId })
    : ({ ok: false, reason: "unavailable" } as const);

  if (!result.ok) {
    switch (result.reason) {
      case "invalid_credentials":
        return step("wrong_password");
      case "too_many_attempts":
        return step(
          "too_many_attempts",
          toRetryMinutes(result.retryAfterSeconds),
        );
      case "choose_project":
        return step("project_unavailable", null, result.projects);
      default:
        return step("unavailable");
    }
  }

  try {
    return await completeSignIn({
      email: previous.email,
      answer: result.answer,
      returnTo: formString(formData, "returnTo") || null,
      locale: formLocale(formData),
    });
  } catch (error) {
    unstable_rethrow(error);
    return step("unavailable");
  }
}

/**
 * The sign-in form's state. After a failed attempt, focus moves to the first
 * field to fix, or to the error message, so keyboard and screen reader users
 * land on it.
 */
export function useSignInForm() {
  const [state, formAction, pending] = useActionState(
    submitSignIn,
    initialState,
  );
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "invalid") {
      (state.fieldErrors.email ? emailRef : passwordRef).current?.focus();
    } else if (state.status === "failed") {
      alertRef.current?.focus();
    }
  }, [state]);

  return { state, formAction, pending, emailRef, passwordRef, alertRef };
}
