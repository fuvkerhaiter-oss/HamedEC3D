/** The assistant's own head: a visible plan for bigger jobs, and a small memory for signed-in people. */
import { z } from "zod";
import { forgetMemories, listMemories, MAX_MEMORIES, saveMemory } from "../store";
import { defineTool, ToolProblem } from "../tool";

export const planTool = defineTool({
  name: "plan",
  description: "For a job with three or more steps: show the person your plan as a checklist before you start, and again whenever a step is finished. Not for simple questions.",
  input: z.strictObject({ steps: z.array(z.strictObject({ text: z.string().min(3).max(80), state: z.enum(["todo", "doing", "done", "waiting"]).describe("waiting = needs the person: a button or a photo") })).min(2).max(8) }),
  doing: "Making a plan",
  async run({ steps }, ctx) {
    ctx.show({ kind: "plan", steps });
    return "The person sees this plan as a checklist next to the chat. Don't write the plan or its steps in your answer.";
  },
});

export const rememberTool = defineTool({
  name: "remember",
  description: "Keep one useful fact for this person's next chats, for example their dog's breed and size, a brand they avoid, or how their shop writes. Only what they told you themselves and will need again. Never health of people, addresses, payment details, passwords or anything about someone else.",
  input: z.strictObject({ fact: z.string().trim().min(5).max(200) }),
  doing: "Making a note",
  async run({ fact }, ctx) {
    if (!ctx.user) throw new ToolProblem("They are not signed in, so nothing can be kept after this chat.");
    if (/\d{7,}|password|passcode|@/i.test(fact)) throw new ToolProblem("This isn't something to keep.");
    await saveMemory(ctx.db, ctx.user.id, ctx.audience, fact);
    return `Kept (at most ${MAX_MEMORIES}; the oldest goes first). They can ask to see or delete it.`;
  },
});

export const memoriesTool = defineTool({
  name: "my_memories",
  description: "What you kept about this person from earlier chats, with ids.",
  input: z.strictObject({}),
  doing: "Reading my notes",
  async run(_i, ctx) {
    if (!ctx.user) return { notes: [], why: "Not signed in: nothing is kept." };
    return { notes: await listMemories(ctx.db, ctx.user.id, ctx.audience) };
  },
});

export const forgetTool = defineTool({
  name: "forget",
  description: "Delete notes about this person when they ask, or when a note turned out wrong. Without ids: all of them.",
  input: z.strictObject({ ids: z.array(z.string().regex(/^[0-9a-f-]{36}$/)).max(50).optional() }),
  doing: "Deleting my notes",
  async run({ ids }, ctx) {
    if (!ctx.user) return "Nothing is kept: they are not signed in.";
    return `Deleted: ${await forgetMemories(ctx.db, ctx.user.id, ctx.audience, ids ?? null)}.`;
  },
});

export const MIND_TOOLS = [planTool, rememberTool, memoriesTool, forgetTool];
