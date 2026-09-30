import { auth } from "@/auth";
import { db } from "@/lib/db";

export async function currentUser() {
  const session = await auth();
  const sessionUser = session?.user;
  const email = sessionUser?.email;
  if (!email) return null;
  return db.user.upsert({
    where: { email },
    update: { name: sessionUser.name, image: sessionUser.image },
    create: { email, name: sessionUser.name, image: sessionUser.image },
  });
}
