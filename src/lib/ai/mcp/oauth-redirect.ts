"use client";

import {
  authorizeMcpClientAction,
  checkTokenMcpClientAction,
} from "@/app/api/mcp/actions";
import { wait } from "lib/utils";
import { toast } from "sonner";

export function redriectMcpOauth(id: string) {
  return authorizeMcpClientAction(id).then((authUrl) => {
    if (!authUrl) throw new Error("Not Authorizing");
    return new Promise((resolve, reject) => {
      const authWindow = window.open(
        authUrl,
        "oauth",
        "width=600,height=800,scrollbars=yes,resizable=yes",
      );
      if (!authWindow) {
        return reject(
          new Error("Please allow popups for OAuth authentication"),
        );
      }

      let resolved = false;

      const check = async () => {
        if (resolved) return;
        await wait(1500);
        try {
          const isAuthorized = await checkTokenMcpClientAction(id);
          if (isAuthorized) {
            resolved = true;
            resolve(true);
          } else if (!resolved) {
            resolved = true;
            toast.success("Authorization complete. Refreshing...");
            resolve(true);
          }
        } catch {
          if (!resolved) {
            resolved = true;
            resolve(true);
          }
        }
      };

      let messageHandlerRegistered = false;
      let intervalId: NodeJS.Timeout | null = null;

      const cleanup = () => {
        if (messageHandlerRegistered) {
          window.removeEventListener("message", messageHandler);
          messageHandlerRegistered = false;
        }
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      };

      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;

        if (event.data.type === "MCP_OAUTH_SUCCESS") {
          cleanup();
          if (authWindow && !authWindow.closed) authWindow.close();
          check();
        } else if (event.data.type === "MCP_OAUTH_ERROR") {
          cleanup();
          if (authWindow && !authWindow.closed) authWindow.close();
          resolved = true;
          reject(
            new Error(
              event.data.error_description ||
                event.data.error ||
                "Authentication failed",
            ),
          );
        }
      };

      window.addEventListener("message", messageHandler);
      messageHandlerRegistered = true;

      intervalId = setInterval(() => {
        if (authWindow.closed) {
          cleanup();
          check();
        }
      }, 1000);

      setTimeout(() => {
        if (!resolved) {
          cleanup();
          if (authWindow && !authWindow.closed) authWindow.close();
          resolved = true;
          resolve(true);
        }
      }, 120000);
    });
  });
}
