import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  Tool,
  UIMessage,
} from "ai";

import { customModelProvider, isToolCallUnsupportedModel } from "lib/ai/models";

import { agentRepository, chatRepository } from "lib/db/repository";
import globalLogger from "logger";
import {
  buildMcpServerCustomizationsSystemPrompt,
  buildUserSystemPrompt,
  buildToolCallUnsupportedModelSystemPrompt,
} from "lib/ai/prompts";
import {
  chatApiSchemaRequestBodySchema,
  ChatMention,
  ChatMetadata,
} from "app-types/chat";

import { errorIf, safe } from "ts-safe";

import {
  excludeToolExecution,
  handleError,
  manualToolExecuteByLastMessage,
  mergeSystemPrompt,
  extractInProgressToolPart,
  filterMcpServerCustomizations,
  loadMcpTools,
  loadWorkFlowTools,
  loadAppDefaultTools,
  convertToSavePart,
} from "./shared.chat";
import {
  rememberAgentAction,
  rememberMcpServerCustomizationsAction,
} from "./actions";
import { getSession } from "auth/server";
import { colorize } from "consola/utils";
import { generateUUID } from "lib/utils";
import { nanoBananaTool, openaiImageTool } from "lib/ai/tools/image";
import { ImageToolName } from "lib/ai/tools";
import { buildCsvIngestionPreviewParts } from "@/lib/ai/ingest/csv-ingest";
import { serverFileStorage } from "lib/file-storage";

const logger = globalLogger.withDefaults({
  message: colorize("blackBright", `Chat API: `),
});

export async function POST(request: Request) {
  try {
    // Parse request + auth in parallel
    const [json, session] = await Promise.all([request.json(), getSession()]);

    if (!session?.user.id) {
      return new Response("Unauthorized", { status: 401 });
    }
    const {
      id,
      message,
      chatModel,
      toolChoice,
      allowedAppDefaultToolkit,
      allowedMcpServers,
      imageTool,
      mentions = [],
      attachments = [],
    } = chatApiSchemaRequestBodySchema.parse(json);

    const model = customModelProvider.getModel(chatModel);

    // Load thread + agent in parallel
    const [thread, agent] = await Promise.all([
      chatRepository.selectThreadDetails(id).then(async (t) => {
        if (!t) {
          logger.info(`create chat thread: ${id}`);
          const newThread = await chatRepository.insertThread({
            id,
            title: "",
            userId: session.user.id,
          });
          return chatRepository.selectThreadDetails(newThread.id);
        }
        return t;
      }),
      rememberAgentAction(
        (
          mentions.find((m) => m.type === "agent") as Extract<
            ChatMention,
            { type: "agent" }
          >
        )?.agentId,
        session.user.id,
      ),
    ]);

    if (!thread || thread.userId !== session.user.id) {
      return new Response("Forbidden", { status: 403 });
    }

    const messages: UIMessage[] = (thread?.messages ?? []).map((m) => {
      return {
        id: m.id,
        role: m.role,
        parts: m.parts,
        metadata: m.metadata,
      };
    });

    if (messages.at(-1)?.id == message.id) {
      messages.pop();
    }

    // CSV ingestion in background — don't block streaming
    const csvPartsPromise = buildCsvIngestionPreviewParts(attachments, (key) =>
      serverFileStorage.download(key),
    );

    if (attachments.length) {
      const firstTextIndex = message.parts.findIndex(
        (part: any) => part?.type === "text",
      );
      const attachmentParts: any[] = [];

      attachments.forEach((attachment) => {
        const exists = message.parts.some(
          (part: any) =>
            part?.type === attachment.type && part?.url === attachment.url,
        );
        if (exists) return;

        if (attachment.type === "file") {
          attachmentParts.push({
            type: "file",
            url: attachment.url,
            mediaType: attachment.mediaType,
            filename: attachment.filename,
          });
        } else if (attachment.type === "source-url") {
          attachmentParts.push({
            type: "source-url",
            url: attachment.url,
            mediaType: attachment.mediaType,
            title: attachment.filename,
          });
        }
      });

      if (attachmentParts.length) {
        if (firstTextIndex >= 0) {
          message.parts = [
            ...message.parts.slice(0, firstTextIndex),
            ...attachmentParts,
            ...message.parts.slice(firstTextIndex),
          ];
        } else {
          message.parts = [...message.parts, ...attachmentParts];
        }
      }
    }

    if (agent?.instructions?.mentions) {
      mentions.push(...agent.instructions.mentions);
    }

    messages.push(message);

    const supportToolCall = !isToolCallUnsupportedModel(model);

    const useImageTool = Boolean(imageTool?.model);

    const isToolCallAllowed =
      supportToolCall &&
      (toolChoice != "none" || mentions.length > 0) &&
      !useImageTool;

    const metadata: ChatMetadata = {
      agentId: agent?.id,
      toolChoice: toolChoice,
      toolCount: 0,
      chatModel: chatModel,
    };

    // Fire-and-forget: save user message in background (non-blocking)
    chatRepository.upsertMessage({
      threadId: thread!.id,
      role: message.role,
      parts: message.parts.map(convertToSavePart),
      id: message.id,
    }).catch(() => {});

    const stream = createUIMessageStream({
      execute: async ({ writer: dataStream }) => {
        (globalThis as any).__workspaceStoragePrefix =
          `${session.user.id}/${id}/`;

        // Load all tools + customizations + CSV in parallel for maximum speed
        const [MCP_TOOLS, WORKFLOW_TOOLS, APP_DEFAULT_TOOLS, mcpServerCustomizations, ingestionPreviewParts] =
          await Promise.all([
            safe()
              .map(errorIf(() => !isToolCallAllowed && "Not allowed"))
              .map(() =>
                loadMcpTools({
                  mentions,
                  allowedMcpServers,
                }),
              )
              .orElse({}),

            safe()
              .map(errorIf(() => !isToolCallAllowed && "Not allowed"))
              .map(() =>
                loadWorkFlowTools({
                  mentions,
                  dataStream,
                }),
              )
              .orElse({}),

            safe()
              .map(errorIf(() => !isToolCallAllowed && "Not allowed"))
              .map(() =>
                loadAppDefaultTools({
                  mentions,
                  allowedAppDefaultToolkit,
                }),
              )
              .orElse({}),

            safe()
              .map(() => {
                if (!isToolCallAllowed) throw new Error("Not allowed");
                return rememberMcpServerCustomizationsAction(session.user.id);
              })
              .orElse({}),

            csvPartsPromise,
          ]);

        // Apply CSV ingestion inline
        if (ingestionPreviewParts.length) {
          const baseParts = [...message.parts];
          let insertionIndex = -1;
          for (let i = baseParts.length - 1; i >= 0; i -= 1) {
            if (baseParts[i]?.type === "text") {
              insertionIndex = i;
              break;
            }
          }
          if (insertionIndex !== -1) {
            baseParts.splice(insertionIndex, 0, ...ingestionPreviewParts);
            message.parts = baseParts;
          } else {
            message.parts = [...baseParts, ...ingestionPreviewParts];
          }
        }

        const inProgressToolParts = extractInProgressToolPart(message);
        if (inProgressToolParts.length) {
          await Promise.all(
            inProgressToolParts.map(async (part) => {
              const output = await manualToolExecuteByLastMessage(
                part,
                { ...MCP_TOOLS, ...WORKFLOW_TOOLS, ...APP_DEFAULT_TOOLS },
                request.signal,
              );
              part.output = output;

              dataStream.write({
                type: "tool-output-available",
                toolCallId: part.toolCallId,
                output,
              });
            }),
          );
        }

        const userPreferences = thread?.userPreferences || undefined;

        const systemPrompt = mergeSystemPrompt(
          buildUserSystemPrompt(session.user, userPreferences, agent),
          buildMcpServerCustomizationsSystemPrompt(
            filterMcpServerCustomizations(MCP_TOOLS, mcpServerCustomizations),
          ),
          !supportToolCall && buildToolCallUnsupportedModelSystemPrompt,
        );

        const IMAGE_TOOL: Record<string, Tool> = useImageTool
          ? {
              [ImageToolName]:
                imageTool?.model === "google"
                  ? nanoBananaTool
                  : openaiImageTool,
            }
          : {};
        const vercelAITooles = safe({
          ...MCP_TOOLS,
          ...WORKFLOW_TOOLS,
        })
          .map((t) => {
            const bindingTools =
              toolChoice === "manual" ||
              (message.metadata as ChatMetadata)?.toolChoice === "manual"
                ? excludeToolExecution(t)
                : t;
            return {
              ...bindingTools,
              ...APP_DEFAULT_TOOLS,
              ...IMAGE_TOOL,
            };
          })
          .unwrap();
        metadata.toolCount = Object.keys(vercelAITooles).length;

        logger.info(`model: ${chatModel?.provider}/${chatModel?.model}`);

        // Use self-managed AbortController — NOT request.signal.
        const result = streamText({
          model,
          system: systemPrompt,
          messages: convertToModelMessages(messages),
          maxRetries: 2,
          tools: vercelAITooles,
          stopWhen: stepCountIs(3),
          toolChoice: "auto",
        });

        result.consumeStream();
        dataStream.merge(
          result.toUIMessageStream({
            messageMetadata: ({ part }) => {
              if (part.type == "finish") {
                metadata.usage = part.totalUsage;
                return metadata;
              }
            },
          }),
        );
      },

      generateId: generateUUID,
      onFinish: async ({ responseMessage }) => {
        // Fire-and-forget: don't block response completion
        Promise.all([
          responseMessage.id == message.id
            ? chatRepository.upsertMessage({
                threadId: thread!.id,
                ...responseMessage,
                parts: responseMessage.parts.map(convertToSavePart),
                metadata,
              })
            : Promise.all([
                chatRepository.upsertMessage({
                  threadId: thread!.id,
                  role: message.role,
                  parts: message.parts.map(convertToSavePart),
                  id: message.id,
                }),
                chatRepository.upsertMessage({
                  threadId: thread!.id,
                  role: responseMessage.role,
                  id: responseMessage.id,
                  parts: responseMessage.parts.map(convertToSavePart),
                  metadata,
                }),
              ]),
          agent
            ? agentRepository.updateAgent(agent.id, session.user.id, {
                updatedAt: new Date(),
              } as any)
            : Promise.resolve(),
        ]).then(() => {
          (globalThis as any).__workspaceStoragePrefix = null;
        }).catch(() => {
          (globalThis as any).__workspaceStoragePrefix = null;
        });
      },
      onError: (error: any) => {
        return handleError(error);
      },
      originalMessages: messages,
    });

    const response = createUIMessageStreamResponse({
      stream,
    });

    return response;
  } catch (error: any) {
    logger.error(error);
    return Response.json({ message: error.message }, { status: 500 });
  }
}
