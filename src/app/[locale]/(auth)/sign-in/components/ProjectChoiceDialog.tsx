"use client";

import { useTranslations } from "next-intl";
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { CircleAlert } from "lucide-react";
import type { ProjectChoice } from "@/src/services/portalAuth";
import FormAlert from "../../_shared/components/FormAlert";
import PasswordField from "../../_shared/components/PasswordField";
import SubmitButton from "../../_shared/components/SubmitButton";
import {
  errorClassName,
  hintClassName,
  inputClassName,
  labelClassName,
} from "../../_shared/components/fieldStyles";
import type { SignInFormState } from "../types";

type ProjectChoiceDialogProps = {
  state: Extract<SignInFormState, { status: "chooseProject" }>;
  formAction: (formData: FormData) => void;
  pending: boolean;
  locale: string;
  returnTo: string | null;
  /** Closing the dialog goes back to the sign-in form. */
  onClose: () => void;
};

function projectLabel(project: ProjectChoice, locale: string) {
  const name =
    locale === "ar"
      ? (project.nameAr ?? project.nameEn)
      : (project.nameEn ?? project.nameAr);
  return name ?? `#${project.id}`;
}

/**
 * Amer CRM's project step: the person works in several projects, so they
 * choose one and confirm their password, and the sign-in is sent again with
 * `projectId`. A modal `<dialog>`, so focus stays in it and Escape closes it.
 */
export default function ProjectChoiceDialog({
  state,
  formAction,
  pending,
  locale,
  returnTo,
  onClose,
}: ProjectChoiceDialogProps) {
  const t = useTranslations("SignIn.projectStep");
  const tAuth = useTranslations("Auth");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  // Kept across attempts: a wrong password shouldn't lose the choice.
  const [chosen, setChosen] = useState(() =>
    state.projects.length === 1 ? String(state.projects[0].id) : "",
  );
  const projectId = state.projects.some((p) => String(p.id) === chosen)
    ? chosen
    : "";
  const { error } = state;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // After a failed attempt, focus the field to fix or the message. A password
  // the backend refused, or that was sent, is cleared, as the sign-in form's.
  useEffect(() => {
    if (error === "project_required") selectRef.current?.focus();
    else if (error === "password_required" || error === "password_too_long")
      passwordRef.current?.focus();
    else if (error) {
      if (passwordRef.current) passwordRef.current.value = "";
      alertRef.current?.focus();
    }
  }, [state, error]);

  // Submitted by hand rather than through `action`: React resets a form after
  // its action, which returns the select to its first enabled option while
  // the choice stays in state.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  function alertMessage() {
    switch (error) {
      case "wrong_password":
        return t("errors.wrong_password");
      case "project_unavailable":
        return t("errors.project_unavailable");
      case "too_many_attempts":
        return state.retryAfterMinutes === null
          ? tAuth("tooManyAttemptsLater")
          : tAuth("tooManyAttempts", { minutes: state.retryAfterMinutes });
      case "unavailable":
        return tAuth("unavailable");
      default:
        return null;
    }
  }
  const message = alertMessage();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="project-step-title"
      aria-describedby="project-step-hint"
      onClose={onClose}
      className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-3xl bg-white p-6 text-at-ink shadow-2xl backdrop:bg-at-navy-900/60 sm:p-8 dark:bg-at-navy-900 dark:text-white"
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <input type="hidden" name="locale" value={locale} />
        {returnTo ? (
          <input type="hidden" name="returnTo" value={returnTo} />
        ) : null}

        <div>
          <h2
            id="project-step-title"
            className="font-display text-xl font-bold text-at-navy-800 dark:text-white"
          >
            {t("title")}
          </h2>
          <p id="project-step-hint" className={hintClassName}>
            {t("hint")}
          </p>
        </div>

        {message ? (
          <FormAlert ref={alertRef} tone="error">
            {message}
          </FormAlert>
        ) : null}

        <div>
          <label htmlFor="project-step-project" className={labelClassName}>
            {t("project")}
          </label>
          <select
            ref={selectRef}
            id="project-step-project"
            name="projectId"
            required
            autoFocus
            value={projectId}
            onChange={(e) => setChosen(e.target.value)}
            aria-invalid={error === "project_required" ? true : undefined}
            aria-describedby={
              error === "project_required"
                ? "project-step-project-error"
                : undefined
            }
            className={`${inputClassName} mt-2`}
          >
            <option value="" disabled>
              {t("projectPlaceholder")}
            </option>
            {state.projects.map((project) => (
              <option key={project.id} value={String(project.id)}>
                {projectLabel(project, locale)}
              </option>
            ))}
          </select>
          {error === "project_required" ? (
            <p id="project-step-project-error" className={errorClassName}>
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{t("errors.project_required")}</span>
            </p>
          ) : null}
        </div>

        <PasswordField
          ref={passwordRef}
          id="project-step-password"
          name="password"
          autoComplete="current-password"
          required
          label={t("confirmPassword")}
          showLabel={tAuth("showPassword")}
          error={
            error === "password_required" || error === "password_too_long"
              ? tAuth(`errors.${error}`)
              : undefined
          }
        />

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="inline-flex h-12 w-full items-center justify-center rounded-full px-6 font-display text-sm font-bold text-at-navy-800 ring-1 ring-at-line ring-inset transition-colors hover:bg-at-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-at-blue-500 dark:text-white/85 dark:ring-white/15 dark:hover:bg-white/10 dark:focus-visible:outline-at-blue-300"
          >
            {t("cancel")}
          </button>
          <SubmitButton
            pending={pending}
            label={t("submit")}
            pendingLabel={t("submitting")}
          />
        </div>
      </form>
    </dialog>
  );
}
