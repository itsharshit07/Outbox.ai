import { currentUser } from "@/lib/current-user";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URLSearchParams({
    client_id: process.env.SLACK_CLIENT_ID ?? "",
    scope: "chat:write",
    redirect_uri: `${process.env.APP_URL}/api/slack/callback`,
    state: Buffer.from(JSON.stringify({ userId: user.id })).toString("base64url"),
  });
  return Response.redirect(`https://slack.com/oauth/v2/authorize?${params}`);
}
