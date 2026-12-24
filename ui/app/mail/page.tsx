import { redirect } from "next/navigation";

import { MailLayoutShell } from "@/components/mail-layout-shell";
import { getValidatedServerSession } from "@/lib/server-session";

export default async function MailPage() {
  const session = await getValidatedServerSession();

  if (!session?.user) {
    redirect("/login");
  }

  const userName = session.user.name ?? "User";

  return <MailLayoutShell userName={userName} userEmail={session.user.email} />;
}
