import { redirect } from "next/navigation";

import { DEFAULT_ROUTE } from "@/lib/navigation";

export default function HomePage(): never {
  redirect(DEFAULT_ROUTE);
}
