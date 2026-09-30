import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Dashboard } from "@/components/dashboard";
import { LogOut } from "lucide-react";
import { signOut } from "@/auth";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/login");
  return <><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-end gap-3 px-5 py-3"><div className="text-right text-xs"><p className="font-semibold text-slate-800">{session.user.name}</p><p className="text-slate-500">{session.user.email}</p></div>{session.user.image ? <img src={session.user.image} alt="" className="h-8 w-8 rounded-full" referrerPolicy="no-referrer" /> : <div className="grid h-8 w-8 place-items-center rounded-full bg-teal text-xs font-bold text-white">{session.user.email[0]?.toUpperCase()}</div>}<form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}><button className="icon-button" title="Log out" aria-label="Log out"><LogOut size={17}/></button></form></div></header><Dashboard /></>;
}
