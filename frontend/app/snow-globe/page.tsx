import type { Metadata } from "next";

import { SnowGlobeLottery } from "@/components/snow-globe-lottery";

export const metadata: Metadata = {
  title: "Новогодний снежный шар — семейная лотерея",
  description:
    "Семейная лотерея «Снежный шар»: встряхните шар, получите номер и узнайте свой приз.",
};

export default function SnowGlobePage() {
  return <SnowGlobeLottery />;
}
