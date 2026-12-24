import { redirect } from "next/navigation";

import { ComposeMailForm } from "@/components/compose-mail-form";
import { getValidatedServerSession } from "@/lib/server-session";

export default async function ComposePage() {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    redirect("/login");
  }

  return (
    <main className="min-h-screen bg-zinc-50 p-4 md:p-6">
      <section className="mx-auto w-full max-w-4xl rounded-xl border border-zinc-200 bg-white p-4 shadow-sm md:p-6">
        <h1 className="mb-1 text-xl font-semibold text-zinc-900">Compose Email</h1>
        <p className="mb-5 text-sm text-zinc-600">
          Send a new message from your connected Gmail account.
        </p>
        <ComposeMailForm />
      </section>
    </main>
  );
}
