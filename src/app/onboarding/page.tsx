import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdForUser } from "@/lib/supabase/queries";
import { OnboardingForm } from "./onboarding-form";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Already has a household — skip onboarding.
  const household = await getHouseholdForUser(supabase, user.id);
  if (household) {
    redirect("/");
  }

  const { token } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      <h1 className="mb-2 text-3xl font-bold tracking-tight text-foreground">
        Set up your household
      </h1>
      <p className="mb-8 text-sm text-foreground-muted">
        Choremander organizes everything around a household. Start a new one,
        or join your family with an invite.
      </p>
      <OnboardingForm initialToken={token} />
    </main>
  );
}
