import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TITLE, buildIssue, detectDevice, parseFeedback } from "@/lib/feedback";

const getUser = vi.fn();
const getAuthenticatorAssuranceLevel = vi.fn();
const session = (currentLevel: string) => ({ data: { currentLevel, currentAuthenticationMethods: [] } });
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({ auth: { getUser, mfa: { getAuthenticatorAssuranceLevel } } }),
}));
const { POST } = await import("@/app/api/feedback/route");

const input = {
  type: "bug",
  title: "Chart is blank",
  details: "On my phone",
  page: "/budget",
  screen: "414x896",
  device: "Mobile",
} as const;

describe("parseFeedback", () => {
  it("accepts and trims valid feedback", () => {
    expect(parseFeedback({ ...input, title: "  Chart\n is blank " })).toEqual({ feedback: input });
  });

  it("refuses an unknown type, a blank title or no body", () => {
    expect(parseFeedback({ ...input, type: "spam" })).toHaveProperty("error");
    expect(parseFeedback({ ...input, title: "   " })).toHaveProperty("error");
    expect(parseFeedback(null)).toHaveProperty("error");
  });

  it("limits the title and drops a page, screen or device that isn't the expected shape", () => {
    const result = parseFeedback({ ...input, title: "a".repeat(500), page: "/x?account=1", screen: "`big`", device: "@x" });
    expect(result).toMatchObject({ feedback: { page: "unknown", screen: "unknown", device: "unknown" } });
    expect("feedback" in result && result.feedback.title.length).toBe(MAX_TITLE);
  });
});

describe("detectDevice", () => {
  it("tells phones, tablets and computers apart", () => {
    expect(detectDevice(false, 414, 896)).toBe("Mobile");
    expect(detectDevice(false, 896, 414)).toBe("Mobile");
    expect(detectDevice(false, 820, 1180)).toBe("Tablet");
    expect(detectDevice(true, 1920, 1080)).toBe("Laptop or desktop");
  });
});

describe("buildIssue", () => {
  it("labels the issue and adds where it came from", () => {
    const issue = buildIssue({ ...input, type: "feature" }, "abcdef1234567");
    expect(issue.labels).toEqual(["enhancement"]);
    expect(issue.body).toContain("On my phone");
    expect(issue.body).toContain("`/budget`");
    expect(issue.body).toContain("**Device:** Mobile");
    expect(issue.body).toContain(
      "[`abcdef1`](https://github.com/your-username/your-repo/commit/abcdef1234567)"
    );
  });

  it("says so when there is no deployed version", () => {
    expect(buildIssue(input, undefined).body).toContain("local development");
  });
});

describe("POST /api/feedback", () => {
  const github = vi.fn();
  const post = (body: unknown = input) =>
    POST(new Request("http://localhost/api/feedback", { method: "POST", body: JSON.stringify(body) }));

  beforeEach(() => {
    vi.stubGlobal("fetch", github);
    vi.stubEnv("SUPABASE_USER_ID", "owner");
    vi.stubEnv("GITHUB_FEEDBACK_TOKEN", "test-token");
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({ data: { user: { id: "owner" } } });
    getAuthenticatorAssuranceLevel.mockResolvedValue(session("aal2"));
    github.mockResolvedValue(Response.json({ number: 7, html_url: "https://github.com/x/7" }, { status: 201 }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    github.mockReset();
  });

  it("creates the issue and returns its link", async () => {
    const response = await post();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ number: 7, url: "https://github.com/x/7" });
    const [url, options] = github.mock.calls[0];
    expect(url).toBe("https://api.github.com/repos/your-username/your-repo/issues");
    expect(JSON.parse(options.body)).toMatchObject({ title: "Chart is blank", labels: ["bug"] });
  });

  it("never calls GitHub for a visitor, a password-only session, another user, an unset owner, a missing token or bad input", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null } });
    expect((await post()).status).toBe(401);
    getAuthenticatorAssuranceLevel.mockResolvedValueOnce(session("aal1"));
    expect((await post()).status).toBe(401);
    getUser.mockResolvedValueOnce({ data: { user: { id: "someone-else" } } });
    expect((await post()).status).toBe(403);
    vi.stubEnv("SUPABASE_USER_ID", "");
    expect((await post()).status).toBe(403);
    vi.stubEnv("SUPABASE_USER_ID", "owner");
    vi.stubEnv("GITHUB_FEEDBACK_TOKEN", "");
    expect((await post()).status).toBe(503);
    vi.stubEnv("GITHUB_FEEDBACK_TOKEN", "test-token");
    expect((await post({ ...input, title: "" })).status).toBe(400);
    expect(github).not.toHaveBeenCalled();
  });

  it("explains a refused token and a failed request without leaking the token", async () => {
    github.mockResolvedValueOnce(new Response("", { status: 401 }));
    const refused = await post();
    expect(refused.status).toBe(502);
    expect(await refused.text()).toMatch(/refused the feedback token/);
    github.mockRejectedValueOnce(new Error("timed out"));
    const failed = await post();
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain("test-token");
  });
});
