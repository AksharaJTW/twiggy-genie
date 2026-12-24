import { convertToModelMessages, createUIMessageStreamResponse, streamText, toUIMessageStream, type UIMessage } from "ai";
import { pickModel, prepareAgent, turnsFrom } from "@/lib/agent";
import { AppError } from "@/lib/errors";
import { handle, requireUser } from "@/lib/http";

export const maxDuration = 60;

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { messages } = (await request.json()) as { messages: UIMessage[] };
  if (!Array.isArray(messages) || !messages.length) throw new AppError("No messages.");
  const recent = messages.slice(-30);

  const model = pickModel();
  const agent = await prepareAgent(user, turnsFrom(recent));
  const result = streamText({ model, ...agent, messages: await convertToModelMessages(recent) });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => {
        console.error(error);
        return "Genie could not reach the language model. Please try again in a minute.";
      },
    }),
  });
});
