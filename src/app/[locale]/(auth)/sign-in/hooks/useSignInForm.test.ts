import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeSignIn } from "../actions";
import { signIn } from "@/src/services/portalAuth";
import { submitSignIn } from "./useSignInForm";

vi.mock("../actions", () => ({ completeSignIn: vi.fn() }));
vi.mock("@/src/services/portalAuth", () => ({ signIn: vi.fn() }));
vi.mock("@/src/lib/portalApi", () => ({
  getPortalApiUrl: () => "https://api.example.com/portal",
}));

const IDLE = { status: "idle", email: "" } as const;

function form() {
  const data = new FormData();
  data.set("email", "user@example.com");
  data.set("password", "a-password");
  data.set("locale", "en");
  data.set("returnTo", "https://crm.example.com/en");
  return data;
}

describe("submitSignIn", () => {
  beforeEach(() => {
    vi.mocked(signIn).mockResolvedValue({ ok: true, answer: { step: "done" } });
  });

  it("hands the answer, never the password, to the Portal's server", async () => {
    vi.mocked(completeSignIn).mockResolvedValue(IDLE);

    await submitSignIn(IDLE, form());

    expect(completeSignIn).toHaveBeenCalledWith({
      email: "user@example.com",
      answer: { step: "done" },
      returnTo: "https://crm.example.com/en",
      locale: "en",
    });
  });

  it("reports a refused session store as unavailable instead of throwing", async () => {
    // What the browser gets when a proxy answers the action with its own page.
    vi.mocked(completeSignIn).mockRejectedValue(
      new Error("An unexpected response was received from the server."),
    );

    await expect(submitSignIn(IDLE, form())).resolves.toEqual({
      status: "failed",
      email: "user@example.com",
      error: "unavailable",
      retryAfterMinutes: null,
    });
  });

  it("lets the redirect to the next page through", async () => {
    let redirectError: unknown;
    try {
      redirect("https://crm.example.com/en");
    } catch (error) {
      redirectError = error;
    }
    vi.mocked(completeSignIn).mockRejectedValue(redirectError);

    await expect(submitSignIn(IDLE, form())).rejects.toBe(redirectError);
  });
});

describe("submitSignIn's project step", () => {
  const EMAIL = "person@client.example";
  const PROJECTS = [
    { id: 2, nameEn: "Main Project", nameAr: "المشروع الرئيسي" },
    { id: 4, nameEn: "Golf", nameAr: "جولف" },
  ];
  const STEP = {
    status: "chooseProject",
    email: EMAIL,
    projects: PROJECTS,
    error: null,
    retryAfterMinutes: null,
  } as const;

  function choice(fields: Record<string, string>) {
    const data = new FormData();
    data.set("locale", "en");
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  }

  beforeEach(() => {
    vi.mocked(signIn).mockReset();
    vi.mocked(completeSignIn).mockReset();
  });

  it("opens when the backend lists the person's projects", async () => {
    vi.mocked(signIn).mockResolvedValue({
      ok: false,
      reason: "choose_project",
      projects: PROJECTS,
    });

    await expect(submitSignIn(IDLE, form())).resolves.toEqual({
      ...STEP,
      email: "user@example.com",
    });
    expect(completeSignIn).not.toHaveBeenCalled();
  });

  it("signs in again with the chosen project and the confirmed password", async () => {
    vi.mocked(signIn).mockResolvedValue({ ok: true, answer: { step: "done" } });
    vi.mocked(completeSignIn).mockResolvedValue(IDLE);

    await submitSignIn(
      STEP,
      choice({
        projectId: "4",
        password: "secret",
        locale: "ar",
        returnTo: "https://crm.example.com/ar",
      }),
    );

    expect(signIn).toHaveBeenCalledWith(expect.any(String), {
      email: EMAIL,
      password: "secret",
      projectId: 4,
    });
    expect(completeSignIn).toHaveBeenCalledWith({
      email: EMAIL,
      answer: { step: "done" },
      returnTo: "https://crm.example.com/ar",
      locale: "ar",
    });
  });

  it.each([
    ["a project that wasn't offered", { projectId: "9", password: "secret" }, "project_required"],
    ["no project", { projectId: "", password: "secret" }, "project_required"],
    ["no password", { projectId: "2", password: "" }, "password_required"],
  ])("refuses %s without calling the backend", async (_, fields, error) => {
    await expect(submitSignIn(STEP, choice(fields))).resolves.toMatchObject({
      status: "chooseProject",
      error,
    });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("says the password is wrong on 401, keeping the projects", async () => {
    vi.mocked(signIn).mockResolvedValue({ ok: false, reason: "invalid_credentials" });

    await expect(
      submitSignIn(STEP, choice({ projectId: "2", password: "wrong" })),
    ).resolves.toEqual({ ...STEP, error: "wrong_password" });
  });

  it("offers the new list when the backend asks to choose again", async () => {
    const left = [PROJECTS[0]];
    vi.mocked(signIn).mockResolvedValue({
      ok: false,
      reason: "choose_project",
      projects: left,
    });

    await expect(
      submitSignIn(STEP, choice({ projectId: "4", password: "secret" })),
    ).resolves.toEqual({ ...STEP, projects: left, error: "project_unavailable" });
  });

  it("reports throttling in minutes", async () => {
    vi.mocked(signIn).mockResolvedValue({
      ok: false,
      reason: "too_many_attempts",
      retryAfterSeconds: 90,
    });

    await expect(
      submitSignIn(STEP, choice({ projectId: "2", password: "secret" })),
    ).resolves.toEqual({ ...STEP, error: "too_many_attempts", retryAfterMinutes: 2 });
  });
});
