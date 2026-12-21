export const RANDOM_ORDER_ENV = "RANDOM_ORDER";
export const RANDOM_ORDER_VALUE = "1";

/** Случайный порядок включается только значением RANDOM_ORDER=1. */
export function isRandomOrderValue(value: string | null | undefined): boolean {
  return value === RANDOM_ORDER_VALUE;
}

/** Перемешать копию списка алгоритмом Фишера — Йетса, не меняя исходный. */
export function shuffleQuestions<T>(questions: ReadonlyArray<T>): T[] {
  const shuffled = [...questions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

/**
 * Перемешивает задания только для слайд-шоу при включённом RANDOM_ORDER.
 * В обычной сетке и без флага сохраняет исходный порядок API.
 */
export function orderQuestionsForSlideshow<T>(
  questions: ReadonlyArray<T>,
  options: { slideshow: boolean; randomOrder: boolean },
): T[] {
  if (!options.slideshow || !options.randomOrder) {
    return [...questions];
  }
  return shuffleQuestions(questions);
}
