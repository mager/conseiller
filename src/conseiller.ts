import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaAdvisorTool20260301,
  BetaContentBlock,
  BetaIterationsUsage,
  BetaMessage,
  BetaMessageParam,
  BetaToolUnion,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { buildSystemPrompt } from "./prompts.js";

export interface ConseillerConfig {
  executor?: string;
  advisor?: string;
  maxTokens?: number;
  maxAdvisorUses?: number;
  cacheAdvisor?: boolean;
  taskFraming?: string;
  apiKey?: string;
}

const DEFAULTS = {
  executor: "claude-sonnet-4-6",
  advisor: "claude-opus-4-7",
  maxTokens: 4096,
  cacheAdvisor: true,
} as const;

export interface RunResult {
  text: string;
  raw: BetaMessage;
  advisorCalls: number;
  cost: CostBreakdown;
}

export interface CostBreakdown {
  executorInputTokens: number;
  executorOutputTokens: number;
  executorCacheReadTokens: number;
  advisorInputTokens: number;
  advisorOutputTokens: number;
  advisorCacheReadTokens: number;
}

export class Conseiller {
  private client: Anthropic;
  private executor: string;
  private advisor: string;
  private maxTokens: number;
  private cacheAdvisor: boolean;
  private maxAdvisorUses?: number;
  private taskFraming?: string;
  private history: BetaMessageParam[] = [];

  constructor(config: ConseillerConfig = {}) {
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.executor = config.executor ?? DEFAULTS.executor;
    this.advisor = config.advisor ?? DEFAULTS.advisor;
    this.maxTokens = config.maxTokens ?? DEFAULTS.maxTokens;
    this.cacheAdvisor = config.cacheAdvisor ?? DEFAULTS.cacheAdvisor;
    this.maxAdvisorUses = config.maxAdvisorUses;
    this.taskFraming = config.taskFraming;
  }

  private buildTools(): BetaToolUnion[] {
    const advisorTool: BetaAdvisorTool20260301 = {
      type: "advisor_20260301",
      name: "advisor",
      model: this.advisor,
    };
    if (this.cacheAdvisor) {
      advisorTool.caching = { type: "ephemeral", ttl: "5m" };
    }
    if (this.maxAdvisorUses != null) {
      advisorTool.max_uses = this.maxAdvisorUses;
    }
    return [advisorTool];
  }

  async send(userMessage: string): Promise<RunResult> {
    this.history.push({ role: "user", content: userMessage });

    const response = await this.client.beta.messages.create({
      model: this.executor,
      max_tokens: this.maxTokens,
      betas: ["advisor-tool-2026-03-01"],
      system: buildSystemPrompt(this.taskFraming),
      tools: this.buildTools(),
      messages: this.history,
    });

    this.history.push({ role: "assistant", content: response.content });

    return {
      text: collectText(response.content),
      raw: response,
      advisorCalls: countAdvisorCalls(response.content),
      cost: summarizeUsage(response.usage.iterations),
    };
  }

  reset(): void {
    this.history = [];
  }
}

function collectText(content: readonly BetaContentBlock[]): string {
  return content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

function countAdvisorCalls(content: readonly BetaContentBlock[]): number {
  return content.filter(
    (b) => b.type === "server_tool_use" && b.name === "advisor",
  ).length;
}

function summarizeUsage(iterations: BetaIterationsUsage | null | undefined): CostBreakdown {
  const out: CostBreakdown = {
    executorInputTokens: 0,
    executorOutputTokens: 0,
    executorCacheReadTokens: 0,
    advisorInputTokens: 0,
    advisorOutputTokens: 0,
    advisorCacheReadTokens: 0,
  };
  if (!iterations) return out;

  for (const it of iterations) {
    const cacheRead = it.cache_read_input_tokens ?? 0;
    if (it.type === "advisor_message") {
      out.advisorInputTokens += it.input_tokens;
      out.advisorOutputTokens += it.output_tokens;
      out.advisorCacheReadTokens += cacheRead;
    } else if (it.type === "message") {
      out.executorInputTokens += it.input_tokens;
      out.executorOutputTokens += it.output_tokens;
      out.executorCacheReadTokens += cacheRead;
    }
  }
  return out;
}
