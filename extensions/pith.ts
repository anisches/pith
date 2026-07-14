/**
 * pith — lean memory that survives Pi context compaction
 *
 * Botany metaphor: pith is the core of a stem after bark is stripped.
 * When Pi compacts, the transcript dies. Pith extracts only what must
 * survive and reloads it after compaction / on session start.
 *
 * Scope: memory across compaction only.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { complete } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { convertToLlm, serializeConversation } from "@earendil-works/pi-coding-agent";

const PITH_DIRNAME = ".pith";
const PITH_FILENAME = "pith.md";

const EXTRACT_SYSTEM = `You extract the PITH of a coding-agent conversation: the lean durable core that must survive when the rest of the transcript is compacted away.

Rules:
- Keep it under ~200 lines.
- Prefer decisions + why, goals, open loops / blockers, key file paths, and next steps.
- Do NOT include full transcripts, tool dumps, casual chat, or anything re-derivable from the repo.
- If previous pith is provided, merge: keep still-true items, drop resolved loops, update next steps.
- Output ONLY structured markdown with these sections (omit empty ones):

## Goals
## Decisions
## Open loops
## Files
## Next`;

function projectRoot(ctx: ExtensionContext): string {
	return ctx.cwd ?? process.cwd();
}

function pithPaths(ctx: ExtensionContext) {
	const root = projectRoot(ctx);
	const dir = path.join(root, PITH_DIRNAME);
	return { root, dir, file: path.join(dir, PITH_FILENAME) };
}

async function readPith(ctx: ExtensionContext): Promise<string | null> {
	try {
		const { file } = pithPaths(ctx);
		const text = await readFile(file, "utf8");
		const trimmed = text.trim();
		return trimmed.length > 0 ? trimmed : null;
	} catch {
		return null;
	}
}

async function writePith(ctx: ExtensionContext, content: string): Promise<string> {
	const { dir, file } = pithPaths(ctx);
	await mkdir(dir, { recursive: true });
	const body = content.trim() + "\n";
	const stamped = `# pith\n\n_Updated: ${new Date().toISOString()}_\n\n${body}`;
	await writeFile(file, stamped, "utf8");
	return file;
}

async function clearPith(ctx: ExtensionContext): Promise<boolean> {
	const existing = await readPith(ctx);
	if (!existing) return false;
	const { file } = pithPaths(ctx);
	await writeFile(file, "", "utf8");
	return true;
}

function branchConversationText(ctx: ExtensionContext): string {
	const branch = ctx.sessionManager.getBranch();
	const messages = [];
	for (const entry of branch) {
		if (entry.type === "message") {
			messages.push(entry.message);
		} else if (entry.type === "compaction") {
			messages.push({
				role: "compactionSummary" as const,
				summary: entry.summary,
				tokensBefore: entry.tokensBefore,
				timestamp: new Date(entry.timestamp).getTime(),
			});
		}
	}
	if (messages.length === 0) return "";
	return serializeConversation(convertToLlm(messages));
}

async function extractPith(ctx: ExtensionContext, conversationText: string, previous: string | null): Promise<string | null> {
	if (!ctx.model) {
		if (ctx.hasUI) ctx.ui.notify("pith: no model selected", "warning");
		return null;
	}
	if (!conversationText.trim()) {
		if (ctx.hasUI) ctx.ui.notify("pith: nothing to extract", "info");
		return null;
	}

	const auth = await ctx.modelRegistry.getApiKeyAndHeaders(ctx.model);
	if (!auth.ok || !auth.apiKey) {
		if (ctx.hasUI) {
			ctx.ui.notify(`pith: auth failed (${auth.ok ? "no api key" : auth.error})`, "warning");
		}
		return null;
	}

	const previousBlock = previous ? `\n\n## Previous pith (merge, do not blindly append)\n\n${previous}\n` : "";

	const response = await complete(
		ctx.model,
		{
			systemPrompt: EXTRACT_SYSTEM,
			messages: [
				{
					role: "user",
					content: [
						{
							type: "text",
							text: `${previousBlock}\n## Conversation\n\n${conversationText}\n\nExtract the pith now.`,
						},
					],
					timestamp: Date.now(),
				},
			],
		},
		{
			apiKey: auth.apiKey,
			headers: auth.headers,
			env: auth.env,
			maxTokens: 2048,
		},
	);

	const summary = response.content
		.filter((c): c is { type: "text"; text: string } => c.type === "text")
		.map((c) => c.text)
		.join("\n")
		.trim();

	return summary.length > 0 ? summary : null;
}

export default function (pi: ExtensionAPI) {
	// Reload pith after a new session starts so the agent has the durable core.
	pi.on("session_start", async (_event, ctx) => {
		const pith = await readPith(ctx);
		if (!pith) return;
		// Soft inject via system prompt append — lean, always-on for this project.
		pi.appendSystemPrompt(
			`\n\n# Project pith (durable memory across compaction)\n\nThe following is the lean core from prior work. Prefer it over re-deriving session history. Keep it updated; do not bloat it.\n\n${pith}\n`,
		);
		if (ctx.hasUI) ctx.ui.notify("pith loaded", "info");
	});

	// Before default compaction: extract lean pith and fold it into the summary.
	pi.on("session_before_compact", async (event, ctx) => {
		const { preparation, signal } = event;
		const { messagesToSummarize, turnPrefixMessages, tokensBefore, firstKeptEntryId, previousSummary } =
			preparation;

		const allMessages = [...messagesToSummarize, ...turnPrefixMessages];
		const conversationText = serializeConversation(convertToLlm(allMessages));
		const previous = await readPith(ctx);

		if (ctx.hasUI) {
			ctx.ui.notify(`pith: extracting lean core (${tokensBefore.toLocaleString()} tokens before)...`, "info");
		}

		try {
			const extracted = await extractPith(ctx, conversationText, previous);
			if (signal.aborted) return;
			if (!extracted) {
				// Fall through to default compaction.
				return;
			}

			const file = await writePith(ctx, extracted);
			if (ctx.hasUI) ctx.ui.notify(`pith saved → ${file}`, "info");

			// Shape the compaction summary around pith so surviving context stays lean + useful.
			const summary = [
				"Conversation compacted. Durable core (pith):",
				"",
				extracted,
				previousSummary ? `\n## Prior compaction note\n${previousSummary}` : "",
			]
				.filter(Boolean)
				.join("\n");

			return {
				compaction: {
					summary,
					firstKeptEntryId,
					tokensBefore,
				},
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (ctx.hasUI) ctx.ui.notify(`pith extract failed: ${message}`, "error");
			// Fall back to default compaction.
			return;
		}
	});

	pi.registerCommand("pith", {
		description: "Show, extract, or clear lean project memory (survives compaction)",
		handler: async (args, ctx) => {
			const cmd = args.trim().split(/\s+/)[0]?.toLowerCase() ?? "";

			if (cmd === "clear") {
				const ok = await clearPith(ctx);
				if (ctx.hasUI) {
					ctx.ui.notify(ok ? "pith cleared" : "no pith to clear", ok ? "info" : "warning");
				}
				return;
			}

			if (cmd === "extract") {
				const conversationText = branchConversationText(ctx);
				const previous = await readPith(ctx);
				const extracted = await extractPith(ctx, conversationText, previous);
				if (!extracted) return;
				const file = await writePith(ctx, extracted);
				if (ctx.hasUI) {
					ctx.ui.notify(`pith extracted → ${file}`, "info");
					// Surface content in a notification-friendly way (short).
					const preview = extracted.length > 400 ? extracted.slice(0, 400) + "…" : extracted;
					ctx.ui.notify(preview, "info");
				}
				return;
			}

			// default: show
			const pith = await readPith(ctx);
			const { file } = pithPaths(ctx);
			if (!pith) {
				if (ctx.hasUI) ctx.ui.notify(`no pith yet (expected at ${file}). Try /pith extract`, "info");
				return;
			}
			if (ctx.hasUI) {
				ctx.ui.notify(`pith @ ${file}\n\n${pith}`, "info");
			}
		},
	});
}
