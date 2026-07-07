import { redirect } from "next/navigation";

/**
 * The review moved into the adult Groceries view (slice 14): /grocery hosts
 * the flow's left column. This route survives only so old links keep
 * working — kids land on their plain list the same way.
 */
export default function GroceryReviewRedirect() {
  redirect("/grocery");
}
