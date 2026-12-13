"use client";

import { appStore } from "@/app/store";
import { useShallow } from "zustand/shallow";

export function ChatTopBar() {
  const [model] = appStore(useShallow((state) => [state.chatModel]));

  return (
    <div className="sticky top-0 z-30 w-full">
      {/* Blur gradient overlay */}
      <div className="absolute inset-x-0 top-0 h-12 pointer-events-none bg-background/90 backdrop-blur-md" />
      {/* Vignette edges */}
      <div
        className="absolute inset-x-0 top-0 h-12 pointer-events-none opacity-20"
        style={{
          background:
            "radial-gradient(ellipse at center top, transparent 40%, rgba(0,0,0,0.12) 100%)",
        }}
      />
      {/* Content */}
      <div className="relative flex items-center justify-between px-3 sm:px-4 py-1.5">
        <div className="flex items-center gap-1.5">
          <div className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
          <span className="text-[11px] font-medium text-muted-foreground truncate max-w-[100px] sm:max-w-none">
            {typeof model === "string" ? model : (model as any)?.name || "AI"}
          </span>
        </div>
        <span className="text-[10px] text-muted-foreground/50 hidden sm:inline">
          GrexAi
        </span>
      </div>
    </div>
  );
}
