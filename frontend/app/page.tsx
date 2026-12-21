import { redirect } from "next/navigation";

import { DEFAULT_ROUTE } from "@/lib/navigation";

// redirect() должен выполняться на каждый запрос, иначе при статической
// генерации ответ 307 остаётся без заголовка Location (и ломает healthcheck).
export const dynamic = "force-dynamic";

export default function HomePage(): never {
  redirect(DEFAULT_ROUTE);
}
