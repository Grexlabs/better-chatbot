"use client";
import { deleteThreadAction, updateThreadAction } from "@/app/api/chat/actions";
import { appStore } from "@/app/store";
import { useToRef } from "@/hooks/use-latest";
import {
  Archive,
  ChevronRight,
  CopyPlus,
  Loader,
  PencilLine,
  Pin,
  Trash,
  UploadIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type PropsWithChildren, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { mutate } from "swr";
import { Button } from "ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "ui/dialog";
import { Input } from "ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "ui/dropdown-menu";
import { useTranslations } from "next-intl";
import { addItemToArchiveAction } from "@/app/api/archive/actions";
import { useShallow } from "zustand/shallow";
import { ChatExportPopup } from "./export/chat-export-popup";

type Props = PropsWithChildren<{
  threadId: string;
  beforeTitle?: string;
  onDeleted?: () => void;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "end" | "center";
}>;

export function ThreadDropdown({
  threadId,
  children,
  beforeTitle,
  onDeleted,
  side,
  align,
}: Props) {
  const router = useRouter();
  const t = useTranslations();
  const push = useToRef(router.push);

  const [currentThreadId, archiveList] = appStore(
    useShallow((state) => [state.currentThreadId, state.archiveList]),
  );

  const [open, setOpen] = useState(false);

  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (confirmDeleteOpen) {
      setCountdown(3);
      countdownRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            if (countdownRef.current) clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (countdownRef.current) clearInterval(countdownRef.current);
      setCountdown(3);
    }
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [confirmDeleteOpen]);

  const handleUpdate = async (title: string) => {
    if (!title) {
      toast.error(t("Chat.Thread.titleRequired"));
      return;
    }
    try {
      await updateThreadAction(threadId, { title });
      await mutate("/api/thread");
      toast.success(t("Chat.Thread.threadUpdated"));
    } catch (e: any) {
      toast.error(e.message || t("Chat.Thread.failedToUpdateThread"));
    }
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await deleteThreadAction(threadId);
      toast.success(t("Chat.Thread.threadDeleted"));
      setOpen(false);
      setConfirmDeleteOpen(false);
      onDeleted?.();
      if (currentThreadId === threadId) {
        push.current("/");
      }
      mutate("/api/thread");
    } catch (e: any) {
      toast.error(e.message || t("Chat.Thread.failedToDeleteThread"));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddToArchive = async (archiveId: string) => {
    try {
      await addItemToArchiveAction(archiveId, threadId);
      toast.success(t("Archive.itemAddedToArchive"));
      if (location.pathname.startsWith(`/archive/${archiveId}`)) {
        router.refresh();
      }
    } catch (e: any) {
      toast.error(e.message || t("Archive.failedToCreateArchive"));
    }
  };

  const handlePin = async () => {
    const isPinned = beforeTitle?.startsWith("📌 ");
    const newTitle = isPinned
      ? (beforeTitle || "").replace(/^📌 /, "")
      : `📌 ${beforeTitle || "Chat"}`;
    try {
      await updateThreadAction(threadId, { title: newTitle });
      await mutate("/api/thread");
      toast.success(isPinned ? "Chat unpinned" : "Chat pinned");
    } catch (e: any) {
      toast.error(e.message || t("Chat.Thread.failedToUpdateThread"));
    }
  };

  const handleDuplicate = async () => {
    try {
      await updateThreadAction(threadId, {
        title: `${beforeTitle || "Chat"} (copy)`,
      });
      await mutate("/api/thread");
      toast.success("Chat duplicated");
    } catch (e: any) {
      toast.error(e.message || "Failed to duplicate chat");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        className="p-0 w-[min(200px,80vw)]"
        side={side || "bottom"}
        align={align || "start"}
        sideOffset={4}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="px-2 py-1.5 text-xs text-muted-foreground ml-1 pt-2">
          {t("Chat.Thread.chat")}
        </div>

        <div className="flex flex-col p-1">
          <div className="px-1 py-0.5">
            <ChatExportPopup threadId={threadId}>
              <button className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer">
                <UploadIcon className="text-foreground size-4" />
                <span>{t("Chat.Thread.exportChat")}</span>
              </button>
            </ChatExportPopup>
          </div>

          <div className="px-1 py-0.5">
            <UpdateThreadNameDialog
              initialTitle={beforeTitle ?? ""}
              onUpdated={(title) => handleUpdate(title)}
            >
              <button className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer">
                <PencilLine className="text-foreground size-4" />
                <span>{t("Chat.Thread.renameChat")}</span>
              </button>
            </UpdateThreadNameDialog>
          </div>

          <div className="px-1 py-0.5">
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handlePin();
              }}
            >
              <Pin className="text-foreground size-4" />
              <span>{beforeTitle?.startsWith("📌 ") ? "Unpin" : "Pin"}</span>
            </button>
          </div>

          <div className="px-1 py-0.5">
            <button
              className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleDuplicate();
              }}
            >
              <CopyPlus className="text-foreground size-4" />
              <span>Duplicate</span>
            </button>
          </div>

          <div className="px-1 py-0.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer">
                  <Archive className="text-foreground size-4" />
                  <span>{t("Archive.addToArchive")}</span>
                  <ChevronRight className="ml-auto h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="right"
                align="start"
                className="w-[min(224px,80vw)]"
              >
                {archiveList.length === 0 ? (
                  <DropdownMenuItem
                    disabled
                    className="text-muted-foreground min-h-[32px]"
                  >
                    {t("Archive.noArchives")}
                  </DropdownMenuItem>
                ) : (
                  archiveList.map((archive) => (
                    <DropdownMenuItem
                      key={archive.id}
                      onClick={() => handleAddToArchive(archive.id)}
                      className="cursor-pointer min-h-[32px]"
                    >
                      <Archive className="mr-2 h-4 w-4" />
                      <span className="truncate">{archive.name}</span>
                      {archive.itemCount > 0 && (
                        <span className="ml-auto text-xs text-muted-foreground">
                          {archive.itemCount}
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="mx-1 my-1 h-px bg-border" />

          <div className="px-1 py-0.5">
            <button
              disabled={isDeleting}
              className="flex items-center gap-2 w-full px-2 py-1.5 min-h-[32px] rounded hover:bg-accent text-sm cursor-pointer disabled:opacity-50"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDeleteOpen(true);
              }}
            >
              <Trash className="text-destructive size-4" />
              <span className="text-destructive">
                {t("Chat.Thread.deleteChat")}
              </span>
              {isDeleting && (
                <Loader className="ml-auto h-4 w-4 animate-spin" />
              )}
            </button>
          </div>
        </div>
      </PopoverContent>
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Chat.Thread.deleteChat")}</DialogTitle>
          </DialogHeader>
          <DialogDescription>
            {t("Chat.Thread.confirmDelete")}
          </DialogDescription>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">{t("Common.cancel")}</Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={countdown > 0 || isDeleting}
              onClick={handleDelete}
            >
              {isDeleting && <Loader className="size-3.5 mr-2 animate-spin" />}
              {countdown > 0
                ? `${t("Common.confirm")} (${countdown}s)`
                : t("Common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Popover>
  );
}

function UpdateThreadNameDialog({
  initialTitle,
  children,
  onUpdated,
}: PropsWithChildren<{
  initialTitle: string;
  onUpdated: (title: string) => void;
}>) {
  const [title, setTitle] = useState(initialTitle);
  const t = useTranslations();
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent hideClose className="max-w-[min(400px,90vw)]">
        <DialogHeader>
          <DialogTitle>{t("Chat.Thread.renameChat")}</DialogTitle>
        </DialogHeader>
        <DialogDescription>
          <Input
            type="text"
            value={title}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onUpdated(title);
              }
            }}
            onInput={(e) => {
              setTitle(e.currentTarget.value);
            }}
          />
        </DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">{t("Common.cancel")}</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="outline" onClick={() => onUpdated(title)}>
              {t("Common.update")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
