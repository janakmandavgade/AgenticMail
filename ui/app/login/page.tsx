import { redirect } from "next/navigation";

import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { getValidatedServerSession } from "@/lib/server-session";

export default async function LoginPage() {
  const session = await getValidatedServerSession();

  if (session?.user) {
    redirect("/mail");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
      <section className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-zinc-900">Sign in</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Continue with Google to access your mail workspace.
        </p>

        <GoogleSignInButton />
      </section>
    </main>
  );
}
