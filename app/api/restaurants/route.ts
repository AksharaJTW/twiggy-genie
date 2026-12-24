import { searchRestaurants } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  const q = new URL(request.url).searchParams;
  const text = (key: string) => q.get(key) || undefined;
  const num = (key: string) => (q.get(key) ? Number(q.get(key)) || undefined : undefined);
  return searchRestaurants({ user }, {
    query: text("q"), cuisine: text("cuisine"), veg: q.get("veg") === "true", max_price: num("max_price"),
    min_rating: num("min_rating"), max_eta_minutes: num("max_eta"), limit: num("limit"),
  });
});
