import { tool as createTool } from "ai";
import { JSONSchema7 } from "json-schema";
import { jsonSchemaToZod } from "lib/json-schema-to-zod";

const askUserSchema: JSONSchema7 = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      description: "List of questions to ask the user",
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "Unique identifier for this question",
          },
          question: {
            type: "string",
            description: "The question text",
          },
          options: {
            type: "array",
            items: { type: "string" },
            description: "Suggested answer options for the user to choose from",
          },
          customInput: {
            type: "boolean",
            description:
              "If true, user can type a custom answer. If false, user must pick from options only.",
            default: true,
          },
          required: {
            type: "boolean",
            description: "Whether the user must answer this question",
            default: true,
          },
        },
        required: ["id", "question"],
      },
    },
  },
  required: ["questions"],
};

export const askUserTool = createTool({
  description:
    "Ask the user one or more questions to get their input, preferences, or clarification. Each question can have suggested options and optionally allow custom text input. Use this when you need the user to make choices, provide details, or confirm something before continuing.",
  inputSchema: jsonSchemaToZod(askUserSchema),
  execute: async ({ questions }) => {
    return {
      type: "ask_user",
      questions,
      message: `I need your input on ${questions.length} question${questions.length > 1 ? "s" : ""} to continue.`,
    };
  },
});
