import { redirect } from "next/navigation";
import { getValidatedServerSession } from "@/lib/server-session";

export default async function Home() {
  const session = await getValidatedServerSession();
  redirect(session?.user ? "/mail" : "/login");
}
