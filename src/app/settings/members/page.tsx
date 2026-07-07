import { redirect } from "next/navigation";
import { requireAdult } from "@/lib/guards";

/**
 * Member management moved into the shell's Family view (slice 14). This
 * route survives so Settings and old links keep working — adults land on
 * /family; kids are bounced to /settings by the guard, as before.
 */
export default async function MembersRedirect() {
  await requireAdult();
  redirect("/family");
}
