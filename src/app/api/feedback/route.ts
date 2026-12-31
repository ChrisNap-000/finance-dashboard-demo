import { NextResponse } from "next/server";
import { FEEDBACK_REPO, buildIssue, parseFeedback } from "@/lib/feedback";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

// Creates a GitHub issue from the in-app feedback form. The token stays on the
// server, and only the owner can use it, after MFA.
export async function POST(request: Request) {
  const supabase = await getSupabaseServerClient();
  const user = await getVerifiedUser(supabase);
  if (!user) return refuse(401, "Sign in to send feedback.");
  // A missing owner refuses everyone, so a forgotten setting can't open it up.
  if (user.id !== process.env.SUPABASE_USER_ID?.trim()) {
    return refuse(403, "Feedback is not available for this account.");
  }

  const token = process.env.GITHUB_FEEDBACK_TOKEN?.trim();
  if (!token) return refuse(503, "Feedback isn't set up yet: GITHUB_FEEDBACK_TOKEN is missing on the server.");

  const parsed = parseFeedback(await request.json().catch(() => null));
  if ("error" in parsed) return refuse(400, parsed.error);

  try {
    const response = await fetch(`https://api.github.com/repos/${FEEDBACK_REPO}/issues`, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify(buildIssue(parsed.feedback, process.env.VERCEL_GIT_COMMIT_SHA)),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      console.error("Feedback: GitHub returned", response.status);
      // GitHub answers 404 when a token can't see a private repository
      return refuse(
        502,
        [401, 403, 404].includes(response.status)
          ? "GitHub refused the feedback token. It may have expired or be missing Issues access."
          : "GitHub couldn't create the issue. Try again in a minute."
      );
    }

    const issue = await response.json();
    return NextResponse.json({ number: issue.number, url: issue.html_url }, { status: 201 });
  } catch (error) {
    console.error("Feedback: request to GitHub failed:", error instanceof Error ? error.message : error);
    return refuse(502, "Couldn't confirm GitHub got this. Check your issues before sending it again.");
  }
}
