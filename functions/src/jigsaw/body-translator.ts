import { AiUsage, JigsawLanguages, PostBodies } from "../models";
import { AiFailed, AiUnavailable, askOpenAi, settingsNow } from "../common/openai-chat";
import { OpenAiSettings } from "../common/openai-settings";

// Translating the body of a post (`post-body.ts` of the model): Markdown, long, with links and images that must lead where they led. `BodyTranslator` is the port, as `Translator` is for the short words of a tile:
// the OpenAI one is the real thing, a fake is what the tests use (no test calls OpenAI). One call makes one language; a long text is made in parts (`PostBodies.chunks`) so no answer takes longer than a
// request may, and **a part whose links or images lead somewhere else than the original's is refused** (`PostBodies.sameTargets`): the words change, where they lead never.

export interface BodyTranslator {
  /**
   * The Markdown in the language `to`, made from the text in the language `from`. Throws `AiUnavailable` when it cannot be asked, `AiFailed` when an answer cannot be used (with what the calls used, which
   * was spent all the same, also when `signal` stopped it after a part was made), and whatever stopped it when `signal` is aborted before that.
   */
  translate(markdown: string, from: string, to: string, signal?: AbortSignal): Promise<{ markdown: string; usage?: AiUsage }>;
}

/** How many calls to OpenAI one instance of the service has going at once, for all the posts and languages together. */
const IN_FLIGHT = 8;
let running = 0;
const waiting: (() => void)[] = [];

/** Runs `job` when fewer than `IN_FLIGHT` calls are going: twelve languages of a long post are not asked at once. */
async function limited<T>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  while (running >= IN_FLIGHT) {
    await new Promise<void>((resume) => waiting.push(resume));
    if (signal?.aborted) {
      waiting.shift()?.(); // the room this one does not use goes to the next
      signal.throwIfAborted(); // a call that is not needed any more is never started
    }
  }
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function prompt(from: string, to: string): string {
  const name = (code: string) => `${JigsawLanguages.nameOf(code)} (${code})`;
  return [
    `You translate a part of a post of an app for jigsaw puzzles from ${name(from)} into ${name(to)}. The text is Markdown.`,
    "Keep the Markdown exactly as it is: headings, lists, bold and italics, quotes, code and the blank lines between paragraphs.",
    "Translate the words, the text of links and the alt text of images. Never change, translate or remove what is in the parentheses of a link or an image, nor a line that is `::picture[…]`: they say where it leads.",
    "Keep numbers, names, prices and web addresses as they are. Keep the friendly tone. Do not add anything and do not leave anything out.",
  ].join(" ");
}

const SCHEMA = {
  type: "object",
  properties: { markdown: { type: "string" } },
  required: ["markdown"],
  additionalProperties: false,
};

/** What the answer says, as the Markdown of the part; an error when there is none or it leads somewhere else than the original. */
export function readBodyTranslation(json: unknown, original: string): { markdown: string } | { error: string } {
  const markdown = (json as { markdown?: unknown })?.markdown;
  if (typeof markdown !== "string" || !markdown.trim()) return { error: "OpenAI gave no text." };
  if (!PostBodies.sameTargets(original, markdown)) return { error: "OpenAI changed where a link or an image leads." };
  return { markdown: markdown.trim() };
}

/** What several calls used together. */
function total(usages: readonly AiUsage[]): AiUsage | undefined {
  if (!usages.length) return undefined;
  const sum = (pick: (u: AiUsage) => number | undefined) => usages.reduce((n, u) => n + (pick(u) ?? 0), 0);
  const reasoning = sum((u) => u.reasoningTokens);
  return {
    provider: usages[0].provider,
    model: usages[0].model,
    inputTokens: sum((u) => u.inputTokens),
    outputTokens: sum((u) => u.outputTokens),
    totalTokens: sum((u) => u.totalTokens),
    ...(reasoning ? { reasoningTokens: reasoning } : {}),
  };
}

/** The translator that asks OpenAI (text only). `fetchFn` is the one thing a test replaces. */
export function openAiBodyTranslator(settings: OpenAiSettings, fetchFn: typeof fetch = fetch): BodyTranslator {
  return {
    async translate(markdown, from, to, signal) {
      const usages: AiUsage[] = [];
      const made = await Promise.allSettled(
        PostBodies.chunks(markdown).map((part) =>
          limited(async () => {
            const messages = [
              { role: "system", content: prompt(from, to) },
              { role: "user", content: JSON.stringify({ markdown: part }) },
            ];
            const { json, usage } = await askOpenAi(settings, { messages, schema: { name: "post_translation", schema: SCHEMA }, task: "translate", signal }, fetchFn);
            if (usage) usages.push(usage);
            const read = readBodyTranslation(json, part);
            if ("error" in read) throw new AiFailed(read.error, usage);
            return read.markdown;
          }, signal),
        ),
      );
      const failed = made.find((m): m is PromiseRejectedResult => m.status === "rejected");
      if (failed) {
        const reason = failed.reason as unknown;
        // the parts that were made were paid for: the failure carries what they used ("not available" stays what it is)
        if (reason instanceof AiFailed || (usages.length && !(reason instanceof AiUnavailable))) throw new AiFailed(reason instanceof Error ? reason.message : String(reason), total(usages));
        throw reason;
      }
      const out = made.map((m) => (m as PromiseFulfilledResult<string>).value).join("\n\n");
      const error = PostBodies.error(out);
      if (error) throw new AiFailed(error, total(usages));
      const usage = total(usages);
      return { markdown: out, ...(usage ? { usage } : {}) };
    },
  };
}

/** The translator that reads its settings when it is asked (so the functions start without them). */
export function configuredBodyTranslator(env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): BodyTranslator {
  return { translate: async (markdown, from, to, signal) => openAiBodyTranslator(settingsNow(env), fetchFn).translate(markdown, from, to, signal) };
}
