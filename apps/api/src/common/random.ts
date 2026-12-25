/** Fisher-Yates aralashtirish (Array.sort(() => Math.random() - 0.5) notekis natija beradi). Asl massivni o'zgartirmaydi. */
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
