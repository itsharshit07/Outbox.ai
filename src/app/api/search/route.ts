import { currentUser } from "@/lib/current-user";
import { db } from "@/lib/db";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q) return Response.json({ deliveries: [] });
  const deliveries = await db.emailDelivery.findMany({
    where: { campaign: { ownerId: user.id }, OR: [{ recipient: { contains: q, mode: "insensitive" } }, { subject: { contains: q, mode: "insensitive" } }] },
    take: 50,
    orderBy: { createdAt: "desc" },
  });
  return Response.json({ deliveries });
}
