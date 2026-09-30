import { db } from "@/lib/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return Response.redirect(new URL("/dashboard?slack=error", request.url));
  const { userId } = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string };
  const body = new URLSearchParams({ code, client_id: process.env.SLACK_CLIENT_ID ?? "", client_secret: process.env.SLACK_CLIENT_SECRET ?? "", redirect_uri: `${process.env.APP_URL}/api/slack/callback` });
  const response = await fetch("https://slack.com/api/oauth.v2.access", { method: "POST", body });
  const data = await response.json() as { ok: boolean; access_token?: string; team?: { id: string; name: string } };
  if (!data.ok || !data.access_token || !data.team) return Response.redirect(new URL("/dashboard?slack=error", request.url));
  await db.slackInstallation.upsert({
    where: { userId },
    update: { teamId: data.team.id, teamName: data.team.name, accessToken: data.access_token },
    create: { userId, teamId: data.team.id, teamName: data.team.name, accessToken: data.access_token },
  });
  return Response.redirect(new URL("/dashboard?slack=connected", request.url));
}
