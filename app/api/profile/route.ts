import { profileSchema, updateProfile } from "@/lib/auth";
import { handle, requireUser } from "@/lib/http";

export const GET = handle((request) => requireUser(request));

export const PUT = handle(async (request) => {
  const user = await requireUser(request);
  await updateProfile(user.id, profileSchema.parse(await request.json()));
  return requireUser(request);
});
