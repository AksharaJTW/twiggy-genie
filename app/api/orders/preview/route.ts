import { previewOrder } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

export const POST = handle(async (request) => previewOrder({ user: await requireUser(request) }));
