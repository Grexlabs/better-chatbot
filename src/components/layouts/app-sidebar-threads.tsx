"use client";

import { SidebarGroupLabel, SidebarMenuSub } from "ui/sidebar";
import Link from "next/link";
import {
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuSkeleton,
  SidebarMenuSubItem,
} from "ui/sidebar";
import { SidebarGroupContent, SidebarMenu, SidebarMenuItem } from "ui/sidebar";
import { SidebarGroup } from "ui/sidebar";
import { ThreadDropdown } from "../thread-dropdown";
import { ChevronDown, ChevronUp, Loader, MoreHorizontal, Trash } from "lucide-react";
import { useMounted } from "@/hooks/use-mounted";
import { appStore } from "@/app/store";
import { Button } from "ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "ui/dialog";
import {
  deleteThreadsAction,
  deleteUnarchivedThreadsAction,
} from "@/app/api/chat/actions";
import { fetcher } from "lib/utils";
import { toast } from "sonner";
import { useShallow } from "zustand/shallow";
import { useRouter } from "next/navigation";
import useSWR, { mutate } from "swr";
import { handleErrorWithToast } from "ui/shared-toast";
import { useMemo, useState, useEffect, useRef } from "react";

import { useTranslations } from "next-intl";
import { TextShimmer } from "ui/text-shimmer";
import { Tooltip, TooltipContent, TooltipTrigger } from "ui/tooltip";
import { deduplicateByKey, groupBy } from "lib/utils";
import { ChatThread } from "app-types/chat";

type ThreadGroup = {
  label: string;
  threads: any[];
};

const MAX_THREADS_COUNT = 40;

export function AppSidebarThreads() {
  const mounted = useMounted();
  const router = useRouter();
  const t = useTranslations("Layout");
  const [storeMutate, currentThreadId, generatingTitleThreadIds] = appStore(
    useShallow((state) => [
      state.mutate,
      state.currentThreadId,
      state.generatingTitleThreadIds,
    ]),
  );
  // State to track if expanded view is active
  const [isExpanded, setIsExpanded] = useState(false);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [confirmDeleteUnarchivedOpen, setConfirmDeleteUnarchivedOpen] =
    useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [isDeletingUnarchived, setIsDeletingUnarchived] = useState(false);
  const [countdownAll, setCountdownAll] = useState(3);
  const [countdownUnarchived, setCountdownUnarchived] = useState(3);
  const countdownAllRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownUnarchivedRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );

  useEffect(() => {
    if (confirmDeleteAllOpen) {
      setCountdownAll(3);
      countdownAllRef.current = setInterval(() => {
        setCountdownAll((prev) => {
          if (prev <= 1) {
            if (countdownAllRef.current) clearInterval(countdownAllRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (countdownAllRef.current) clearInterval(countdownAllRef.current);
      setCountdownAll(3);
    }
    return () => {
      if (countdownAllRef.current) clearInterval(countdownAllRef.current);
    };
  }, [confirmDeleteAllOpen]);

  useEffect(() => {
    if (confirmDeleteUnarchivedOpen) {
      setCountdownUnarchived(3);
      countdownUnarchivedRef.current = setInterval(() => {
        setCountdownUnarchived((prev) => {
          if (prev <= 1) {
            if (countdownUnarchivedRef.current)
              clearInterval(countdownUnarchivedRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (countdownUnarchivedRef.current)
        clearInterval(countdownUnarchivedRef.current);
      setCountdownUnarchived(3);
    }
    return () => {
      if (countdownUnarchivedRef.current)
        clearInterval(countdownUnarchivedRef.current);
    };
  }, [confirmDeleteUnarchivedOpen]);

  const { data: threadList, isLoading } = useSWR("/api/thread", fetcher, {
    onError: handleErrorWithToast,
    fallbackData: [],
    onSuccess: (data) => {
      storeMutate((prev) => {
        const groupById = groupBy(prev.threadList, "id");

        const generatingTitleThreads = prev.generatingTitleThreadIds
          .map((id) => {
            return groupById[id]?.[0];
          })
          .filter(Boolean) as ChatThread[];
        const list = deduplicateByKey(
          generatingTitleThreads.concat(data),
          "id",
        );
        return {
          threadList: list.map((v) => {
            const target = groupById[v.id]?.[0];
            if (!target) return v;
            if (target.title && !v.title)
              return {
                ...v,
                title: target.title,
              };
            return v;
          }),
        };
      });
    },
  });

  // Check if we have 40 or more threads to display "View All" button
  const hasExcessThreads = threadList && threadList.length >= MAX_THREADS_COUNT;

  // Use either limited or full thread list based on expanded state
  const displayThreadList = useMemo(() => {
    if (!threadList) return [];
    return !isExpanded && hasExcessThreads
      ? threadList.slice(0, MAX_THREADS_COUNT)
      : threadList;
  }, [threadList, hasExcessThreads, isExpanded]);

  const threadGroupByDate = useMemo(() => {
    if (!displayThreadList || displayThreadList.length === 0) {
      return [];
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);

    const groups: ThreadGroup[] = [
      { label: t("today"), threads: [] },
      { label: t("yesterday"), threads: [] },
      { label: t("lastWeek"), threads: [] },
      { label: t("older"), threads: [] },
    ];

    displayThreadList.forEach((thread) => {
      const threadDate =
        (thread.lastMessageAt
          ? new Date(thread.lastMessageAt)
          : new Date(thread.createdAt)) || new Date();
      threadDate.setHours(0, 0, 0, 0);

      if (threadDate.getTime() === today.getTime()) {
        groups[0].threads.push(thread);
      } else if (threadDate.getTime() === yesterday.getTime()) {
        groups[1].threads.push(thread);
      } else if (threadDate.getTime() >= lastWeek.getTime()) {
        groups[2].threads.push(thread);
      } else {
        groups[3].threads.push(thread);
      }
    });

    // Filter out empty groups
    return groups.filter((group) => group.threads.length > 0);
  }, [displayThreadList]);

  const handleDeleteAllThreads = async () => {
    setIsDeletingAll(true);
    try {
      await toast.promise(deleteThreadsAction(), {
        loading: t("deletingAllChats"),
        success: () => {
          setConfirmDeleteAllOpen(false);
          mutate("/api/thread");
          router.push("/");
          return t("allChatsDeleted");
        },
        error: t("failedToDeleteAllChats"),
      });
    } finally {
      setIsDeletingAll(false);
    }
  };

  const handleDeleteUnarchivedThreads = async () => {
    setIsDeletingUnarchived(true);
    try {
      await toast.promise(deleteUnarchivedThreadsAction(), {
        loading: t("deletingUnarchivedChats"),
        success: () => {
          setConfirmDeleteUnarchivedOpen(false);
          mutate("/api/thread");
          router.push("/");
          return t("unarchivedChatsDeleted");
        },
        error: t("failedToDeleteUnarchivedChats"),
      });
    } finally {
      setIsDeletingUnarchived(false);
    }
  };

  if (isLoading || threadList?.length === 0)
    return (
      <SidebarGroup>
        <SidebarGroupContent className="group-data-[collapsible=icon]:hidden group/threads">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarGroupLabel className="">
                <h4 className="text-xs text-muted-foreground">
                  {t("recentChats")}
                </h4>
              </SidebarGroupLabel>

              {isLoading ? (
                Array.from({ length: 12 }).map(
                  (_, index) => mounted && <SidebarMenuSkeleton key={index} />,
                )
              ) : (
                <div className="px-2 py-4 text-center">
                  <p className="text-sm text-muted-foreground">
                    {t("noConversationsYet")}
                  </p>
                </div>
              )}
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );

  return (
    <>
      {threadGroupByDate.map((group, index) => {
        const isFirst = index === 0;
        return (
          <SidebarGroup key={group.label}>
            <SidebarGroupContent className="group-data-[collapsible=icon]:hidden group/threads">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarGroupLabel className="">
                    <h4 className="text-xs text-muted-foreground group-hover/threads:text-foreground transition-colors">
                      {group.label}
                    </h4>
                    <div className="flex-1" />
                    {isFirst && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="data-[state=open]:bg-input! opacity-100 md:opacity-0 data-[state=open]:opacity-100! group-hover/threads:opacity-100 transition-opacity"
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start">
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setConfirmDeleteAllOpen(true)}
                          >
                            <Trash />
                            {t("deleteAllChats")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setConfirmDeleteUnarchivedOpen(true)}
                          >
                            <Trash />
                            {t("deleteUnarchivedChats")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </SidebarGroupLabel>

                  {group.threads.map((thread) => (
                    <SidebarMenuSub
                      key={thread.id}
                      className={"group/thread mr-0"}
                    >
                      <SidebarMenuSubItem>
                        <ThreadDropdown
                          side="bottom"
                          align="start"
                          threadId={thread.id}
                          beforeTitle={thread.title}
                        >
                          <div className="flex items-center data-[state=open]:bg-input! group-hover/thread:bg-input! rounded-lg">
                            <Tooltip delayDuration={1000}>
                              <TooltipTrigger asChild>
                                <SidebarMenuButton
                                  asChild
                                  className="group-hover/thread:bg-transparent!"
                                  isActive={currentThreadId === thread.id}
                                >
                                  <Link
                                    href={`/chat/${thread.id}`}
                                    className="flex items-center"
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      const threadItem =
                                        e.currentTarget.closest(
                                          '[class*="group/thread"]',
                                        );
                                      const moreBtn = threadItem?.querySelector(
                                        "button:last-child",
                                      ) as HTMLElement | null;
                                      if (moreBtn) moreBtn.click();
                                    }}
                                    onTouchStart={(e) => {
                                      const timer = setTimeout(() => {
                                        const threadItem =
                                          e.currentTarget.closest(
                                            '[class*="group/thread"]',
                                          );
                                        const moreBtn =
                                          threadItem?.querySelector(
                                            "button:last-child",
                                          ) as HTMLElement | null;
                                        if (moreBtn) moreBtn.click();
                                      }, 500);
                                      const target = e.currentTarget;
                                      const clear = () => {
                                        clearTimeout(timer);
                                        target.removeEventListener(
                                          "touchend",
                                          clear,
                                        );
                                        target.removeEventListener(
                                          "touchmove",
                                          clear,
                                        );
                                      };
                                      target.addEventListener(
                                        "touchend",
                                        clear,
                                        { once: true },
                                      );
                                      target.addEventListener(
                                        "touchmove",
                                        clear,
                                        { once: true },
                                      );
                                    }}
                                  >
                                    {generatingTitleThreadIds.includes(
                                      thread.id,
                                    ) ? (
                                      <TextShimmer className="truncate min-w-0">
                                        {thread.title || "New Chat"}
                                      </TextShimmer>
                                    ) : (
                                      <p className="truncate min-w-0">
                                        {thread.title || "New Chat"}
                                      </p>
                                    )}
                                  </Link>
                                </SidebarMenuButton>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-[200px] p-4 break-all overflow-y-auto max-h-[200px]">
                                {thread.title || "New Chat"}
                              </TooltipContent>
                            </Tooltip>

                            <SidebarMenuAction className="data-[state=open]:bg-input data-[state=open]:opacity-100 opacity-100 md:opacity-0 md:group-hover/thread:opacity-100">
                              <MoreHorizontal />
                            </SidebarMenuAction>
                          </div>
                        </ThreadDropdown>
                      </SidebarMenuSubItem>
                    </SidebarMenuSub>
                  ))}
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        );
      })}

      {hasExcessThreads && (
        <SidebarMenu>
          <SidebarMenuItem>
            {/* TODO: Later implement a dedicated search/all chats page instead of this expand functionality */}
            <div className="w-full flex px-4">
              <Button
                variant="secondary"
                size="sm"
                className="w-full hover:bg-input! justify-start"
                onClick={() => setIsExpanded(!isExpanded)}
              >
                <MoreHorizontal className="mr-2" />
                {isExpanded ? t("showLessChats") : t("showAllChats")}
                {isExpanded ? <ChevronUp /> : <ChevronDown />}
              </Button>
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
      )}

      <Dialog
        open={confirmDeleteAllOpen}
        onOpenChange={setConfirmDeleteAllOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteAllChats")}</DialogTitle>
          </DialogHeader>
          <DialogDescription>{t("confirmDeleteAll")}</DialogDescription>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setConfirmDeleteAllOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={countdownAll > 0 || isDeletingAll}
              onClick={handleDeleteAllThreads}
            >
              {isDeletingAll && <Loader className="size-3.5 mr-2 animate-spin" />}
              {countdownAll > 0
                ? `${t("confirm")} (${countdownAll}s)`
                : t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmDeleteUnarchivedOpen}
        onOpenChange={setConfirmDeleteUnarchivedOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deleteUnarchivedChats")}</DialogTitle>
          </DialogHeader>
          <DialogDescription>{t("confirmDeleteUnarchived")}</DialogDescription>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setConfirmDeleteUnarchivedOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={countdownUnarchived > 0 || isDeletingUnarchived}
              onClick={handleDeleteUnarchivedThreads}
            >
              {isDeletingUnarchived && <Loader className="size-3.5 mr-2 animate-spin" />}
              {countdownUnarchived > 0
                ? `${t("confirm")} (${countdownUnarchived}s)`
                : t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
