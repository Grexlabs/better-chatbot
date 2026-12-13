"use client";
import {
  ShieldAlertIcon,
  Loader,
  RotateCw,
  Settings2,
} from "lucide-react";
import { Button } from "ui/button";
import { Card, CardHeader } from "ui/card";
import { memo, useCallback, useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { safe } from "ts-safe";

import { handleErrorWithToast } from "ui/shared-toast";
import {
  refreshMcpClientAction,
  removeMcpClientAction,
  shareMcpServerAction,
} from "@/app/api/mcp/actions";
import { ShareableActions, type Visibility } from "./shareable-actions";

import type { MCPServerInfo } from "app-types/mcp";

import { appStore } from "@/app/store";
import { isString, cn } from "lib/utils";
import { redriectMcpOauth } from "lib/ai/mcp/oauth-redirect";
import { BasicUser } from "app-types/user";
import { canChangeVisibilityMCP } from "lib/auth/client-permissions";

// Main MCPCard component
export const MCPCard = memo(function MCPCard({
  id,
  config,
  error,
  status,
  name,
  toolInfo,
  visibility,
  enabled,
  userId,
  user,
  userName,
  userAvatar,
}: MCPServerInfo & { user: BasicUser }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [visibilityChangeLoading, setVisibilityChangeLoading] = useState(false);
  const appStoreMutate = appStore((state) => state.mutate);
  const { mutate } = useSWRConfig();
  const isOwner = userId === user?.id;
  const canChangeVisibility = useMemo(
    () => canChangeVisibilityMCP(user?.role),
    [user?.role],
  );

  const isLoading = useMemo(() => {
    return isProcessing || status === "loading";
  }, [isProcessing, status]);

  const needsAuthorization = status === "authorizing";
  const isDisabled = isLoading || needsAuthorization;

  // Check permissions (kept for potential future use)

  const errorMessage = useMemo(() => {
    if (error) {
      return isString(error) ? error : JSON.stringify(error);
    }
    return null;
  }, [error]);

  const pipeProcessing = useCallback(
    async (fn: () => Promise<any>) =>
      safe(() => setIsProcessing(true))
        .ifOk(fn)
        .ifOk(() => mutate("/api/mcp/list"))
        .ifFail(handleErrorWithToast)
        .watch(() => setIsProcessing(false)),
    [],
  );

  const handleRefresh = useCallback(
    () => pipeProcessing(() => refreshMcpClientAction(id)),
    [id],
  );

  const handleDelete = useCallback(async () => {
    await pipeProcessing(() => removeMcpClientAction(id));
  }, [id]);

  const handleAuthorize = useCallback(
    () => pipeProcessing(() => redriectMcpOauth(id)),
    [id],
  );

  const handleVisibilityChange = useCallback(
    async (newVisibility: Visibility) => {
      // Map visibility for MCP (public becomes featured)
      const mcpVisibility = newVisibility === "public" ? "public" : "private";
      safe(() => setVisibilityChangeLoading(true))
        .map(async () => shareMcpServerAction(id, mcpVisibility))
        .ifOk(() => {
          mutate("/api/mcp/list");
        })
        .ifFail((e) => {
          handleErrorWithToast(e);
        })
        .watch(() => setVisibilityChangeLoading(false));
    },
    [id],
  );

  return (
    <Card
      key={`mcp-card-${id}-${status}`}
      className={cn(
        "relative hover:border-foreground/20 transition-colors bg-secondary/40 overflow-hidden",
        isLoading && "animate-pulse",
      )}
      data-testid="mcp-server-card"
      data-featured={visibility === "public"}
    >
      <CardHeader
        key={`header-${status}-${needsAuthorization}`}
        className="flex items-center gap-1 px-3 py-2"
      >
        {isLoading && <Loader className="size-3 z-20 animate-spin mr-0.5" />}

        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <h4 className="font-semibold text-xs sm:text-sm truncate">
            {name}
          </h4>
          {toolInfo.length > 0 && (
            <span className="text-[9px] bg-primary/10 text-primary px-1 py-0.5 rounded-full font-medium shrink-0">
              {toolInfo.length}
            </span>
          )}
          {status === "connected" && (
            <span className="size-1.5 rounded-full bg-green-500 shrink-0" />
          )}
          {status === "authorizing" && (
            <span className="size-1.5 rounded-full bg-yellow-500 animate-pulse shrink-0" />
          )}
          {status === "disconnected" && (
            <span className="size-1.5 rounded-full bg-red-500 shrink-0" />
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {needsAuthorization && (
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              onClick={handleAuthorize}
              disabled={isProcessing}
            >
              <ShieldAlertIcon className="size-3" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            disabled={isDisabled}
            onClick={() =>
              appStoreMutate({
                mcpCustomizationPopup: {
                  id, name, config, status, toolInfo, error,
                  visibility, enabled, userId,
                },
              })
            }
          >
            <Settings2 className="size-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={handleRefresh}
            disabled={isLoading}
          >
            <RotateCw className={cn("size-3", isLoading && "animate-spin")} />
          </Button>
          <ShareableActions
            type="mcp"
            visibility={visibility === "public" ? "public" : "private"}
            isOwner={isOwner}
            canChangeVisibility={canChangeVisibility}
            editHref={isOwner ? `/mcp/modify/${encodeURIComponent(id)}` : undefined}
            onVisibilityChange={canChangeVisibility ? handleVisibilityChange : undefined}
            onDelete={isOwner ? handleDelete : undefined}
            isVisibilityChangeLoading={visibilityChangeLoading}
            isDeleteLoading={isProcessing}
            disabled={isLoading}
            renderActions={() => null}
          />
        </div>
      </CardHeader>

      {errorMessage && (
        <div className="px-3 pb-2">
          <p className="text-[10px] text-destructive truncate">{errorMessage}</p>
        </div>
      )}

      {needsAuthorization && (
        <div className="px-3 pb-2">
          <button
            className="w-full text-left text-[10px] text-yellow-600 dark:text-yellow-400 hover:underline cursor-pointer"
            onClick={handleAuthorize}
          >
            Click to authorize
          </button>
        </div>
      )}
    </Card>
  );
});


