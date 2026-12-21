import { isRandomOrderValue, RANDOM_ORDER_ENV } from "@/lib/random-order";

/** Серверная переменная фронтенда: RANDOM_ORDER=1 включает случайный порядок. */
export function isRandomOrderEnabled(): boolean {
  return isRandomOrderValue(process.env[RANDOM_ORDER_ENV]);
}
