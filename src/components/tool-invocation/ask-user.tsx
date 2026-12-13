"use client";

import { ToolUIPart } from "ai";
import { memo, useCallback, useMemo, useState } from "react";
import { HelpCircleIcon, SendIcon } from "lucide-react";
import { Button } from "ui/button";
import { TextShimmer } from "ui/text-shimmer";

interface AskUserQuestion {
  id: string;
  question: string;
  options?: string[];
  customInput?: boolean;
  required?: boolean;
}

interface AskUserToolInvocationProps {
  part: ToolUIPart;
  onResult?: (result: any) => void;
}

function PureAskUserToolInvocation({
  part,
  onResult,
}: AskUserToolInvocationProps) {
  const input = useMemo(() => {
    return (part.type === "tool-ask_user" ? part.input : null) as {
      questions?: AskUserQuestion[];
    } | null;
  }, [part]);

  const questions = input?.questions || [];
  const isRunning = part.state === "input-available";

  // Track selected options and custom inputs per question
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const handleSelectOption = useCallback(
    (questionId: string, option: string) => {
      setAnswers((prev) => ({ ...prev, [questionId]: option }));
    },
    [],
  );

  const handleCustomInput = useCallback((questionId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }, []);

  const handleSubmit = useCallback(() => {
    if (!onResult) return;

    // Build the answers array
    const resultAnswers = questions.map((q) => ({
      id: q.id,
      question: q.question,
      answer: answers[q.id] || "",
    }));

    onResult({
      type: "ask_user_response",
      answers: resultAnswers,
      summary: resultAnswers
        .map((a) => `${a.question}: ${a.answer}`)
        .join("\n"),
    });
  }, [onResult, questions, answers]);

  const allRequiredAnswered = useMemo(() => {
    return questions.every(
      (q) =>
        !q.required ||
        (q.required && answers[q.id] && answers[q.id].trim() !== ""),
    );
  }, [questions, answers]);

  if (!questions.length) return null;

  return (
    <div className="flex flex-col gap-3 p-4 rounded-xl bg-primary/5 border border-primary/20">
      <div className="flex items-center gap-2 text-sm font-medium text-primary">
        <HelpCircleIcon className="size-4" />
        <span>
          {questions.length === 1
            ? "A question for you"
            : `${questions.length} questions for you`}
        </span>
      </div>

      {questions.map((q, idx) => (
        <div key={q.id} className="flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <span className="text-xs font-bold text-primary mt-0.5">
              Q{idx + 1}.
            </span>
            {isRunning && !answers[q.id] ? (
              <TextShimmer className="text-sm">{q.question}</TextShimmer>
            ) : (
              <p className="text-sm">{q.question}</p>
            )}
            {q.required && <span className="text-xs text-destructive">*</span>}
          </div>

          {/* Options */}
          {q.options && q.options.length > 0 && (
            <div className="flex flex-wrap gap-1.5 ml-5">
              {q.options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => isRunning && handleSelectOption(q.id, opt)}
                  disabled={!isRunning}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all cursor-pointer ${
                    answers[q.id] === opt
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-accent border-border text-foreground"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {/* Custom input */}
          {q.customInput !== false && isRunning && (
            <div className="ml-5">
              <input
                type="text"
                placeholder={
                  q.options?.length
                    ? "Or type your own answer..."
                    : "Type your answer..."
                }
                value={
                  answers[q.id] && !q.options?.includes(answers[q.id])
                    ? answers[q.id]
                    : ""
                }
                onChange={(e) => handleCustomInput(q.id, e.target.value)}
                className="text-sm w-full max-w-md px-3 py-1.5 rounded-lg border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          )}

          {/* Show selected answer */}
          {!isRunning && answers[q.id] && (
            <div className="ml-5">
              <span className="text-xs text-muted-foreground">Answer: </span>
              <span className="text-sm font-medium">{answers[q.id]}</span>
            </div>
          )}
        </div>
      ))}

      {/* Submit button */}
      {isRunning && (
        <Button
          size="sm"
          className="self-start mt-1 gap-1.5"
          onClick={handleSubmit}
          disabled={!allRequiredAnswered}
        >
          <SendIcon className="size-3.5" />
          Submit
        </Button>
      )}
    </div>
  );
}

export const AskUserToolInvocation = memo(PureAskUserToolInvocation);
