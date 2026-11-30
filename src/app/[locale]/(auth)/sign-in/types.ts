import type { ProjectChoice } from "@/src/services/portalAuth";
import type { EmailError } from "../_shared/validation";

export type SignInFieldErrors = {
  email?: EmailError;
  password?: "password_required" | "password_too_long";
};

export type SignInError =
  | "invalid_credentials"
  | "too_many_attempts"
  | "choice_required"
  | "unavailable";

/** Why the project step's second sign-in didn't complete. */
export type ProjectStepError =
  | "project_required"
  | "password_required"
  | "password_too_long"
  /** 401: a wrong password, or the project is no longer the person's. */
  | "wrong_password"
  /** The backend asked to choose again: the project left the list. */
  | "project_unavailable"
  | "too_many_attempts"
  | "unavailable";

/**
 * What the sign-in action returns to the form. The email is sent back so the
 * field keeps it; the password never is.
 */
export type SignInFormState =
  | { status: "idle"; email: string }
  | { status: "invalid"; email: string; fieldErrors: SignInFieldErrors }
  | {
      status: "failed";
      email: string;
      error: SignInError;
      retryAfterMinutes: number | null;
    }
  /**
   * The person works in several projects: they choose one and confirm the
   * password, which is sent again with `projectId` (Amer CRM's flow).
   */
  | {
      status: "chooseProject";
      email: string;
      projects: ProjectChoice[];
      error: ProjectStepError | null;
      retryAfterMinutes: number | null;
    };

/** Messages the sign-in page can show from its `notice` query parameter. */
export type SignInNotice = "signed-out" | "session-ended";
