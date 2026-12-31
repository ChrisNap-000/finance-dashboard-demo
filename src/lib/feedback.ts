/** Private repository that feedback issues are created in */
export const FEEDBACK_REPO = "your-username/your-repo";

export const FEEDBACK_TYPES = [
  { value: "bug", label: "Bug", githubLabel: "bug" },
  { value: "feature", label: "Feature Request", githubLabel: "enhancement" },
  { value: "question", label: "Question", githubLabel: "question" },
] as const;

export type FeedbackType = (typeof FEEDBACK_TYPES)[number]["value"];

export const DEVICES = ["Mobile", "Tablet", "Laptop or desktop"] as const;

export type Device = (typeof DEVICES)[number];

/**
 * Best guess at the kind of device. A mouse or trackpad means a computer, even
 * in a narrow window. Pass the size of the whole screen, not the window, so an
 * open keyboard or a sideways phone doesn't change the answer.
 */
export function detectDevice(finePointer: boolean, screenWidth: number, screenHeight: number): Device {
  if (finePointer) return "Laptop or desktop";
  return Math.min(screenWidth, screenHeight) < 600 ? "Mobile" : "Tablet";
}

export const MAX_TITLE = 120;
export const MAX_DETAILS = 5000;

export interface Feedback {
  type: FeedbackType;
  title: string;
  details: string;
  /** Path only, never the query string */
  page: string;
  /** Size of the browser window, such as 414x896 */
  screen: string;
  device: Device | "unknown";
}

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/** Checks an untrusted request body. Returns the cleaned feedback or what is wrong with it. */
export function parseFeedback(body: unknown): { feedback: Feedback } | { error: string } {
  const input = (body ?? {}) as Record<string, unknown>;
  const type = FEEDBACK_TYPES.find((t) => t.value === input.type)?.value;
  if (!type) return { error: "Choose what kind of feedback this is." };
  const title = text(input.title, MAX_TITLE).replace(/\s+/g, " ");
  if (!title) return { error: "Add a short title." };

  const page = text(input.page, 100);
  const screen = text(input.screen, 20);
  return {
    feedback: {
      type,
      title,
      details: text(input.details, MAX_DETAILS),
      // These go inside code formatting in the issue, so only accept the expected shape
      page: /^\/[\w\-/]*$/.test(page) ? page : "unknown",
      screen: /^\d+x\d+$/.test(screen) ? screen : "unknown",
      device: DEVICES.find((d) => d === input.device) ?? "unknown",
    },
  };
}

/** Explains the version, because a bare commit id says little in an issue. */
function describeVersion(commit: string | undefined) {
  if (!commit) return "local development, not a deployed version";
  const link = `[\`${commit.slice(0, 7)}\`](https://github.com/${FEEDBACK_REPO}/commit/${commit})`;
  return `${link} (the commit the app was running when this was sent; later commits were not included yet)`;
}

/** The request body for GitHub's create issue endpoint. `commit` is the full id of the deployed commit. */
export function buildIssue(feedback: Feedback, commit: string | undefined) {
  return {
    title: feedback.title,
    body: [
      feedback.details || "_No details given._",
      "",
      "---",
      "Sent from the app's feedback form",
      `- **Page:** \`${feedback.page}\``,
      `- **Device:** ${feedback.device}`,
      `- **Window size:** \`${feedback.screen}\` (width x height of the app's window, in pixels)`,
      `- **App version:** ${describeVersion(commit)}`,
    ].join("\n"),
    labels: [FEEDBACK_TYPES.find((t) => t.value === feedback.type)!.githubLabel],
  };
}
