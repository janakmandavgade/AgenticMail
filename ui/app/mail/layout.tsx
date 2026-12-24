import { redirect } from "next/navigation";

import { MailWorkspace } from "@/components/mail-workspace";
import { getValidatedServerSession } from "@/lib/server-session";

// Shared shell for /mail and /mail/[id]: the chat panel, compose window and agent bridge
// live here so they survive navigation between the list and an email.
export default async function MailLayout({ children }: { children: React.ReactNode }) {
  const session = await getValidatedServerSession();
  if (!session?.user) {
    redirect("/login");
  }

  return <MailWorkspace userEmail={session.user.email ?? ""}>{children}</MailWorkspace>;
}
