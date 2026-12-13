"use client";

import { memo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { PreBlock } from "./pre-block";
import { isJson, toAny } from "lib/utils";
import JsonView from "ui/json-view";
import { LinkIcon, FolderIcon } from "lucide-react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "ui/table";
import { ImageLightbox } from "./image-lightbox";
import { workspacePublicUrl } from "lib/workspace-public-url";

const components: Partial<Components> = {
  table: ({ node, children, ...props }) => {
    return (
      <div className="my-4">
        <Table {...props}>{children}</Table>
      </div>
    );
  },
  thead: ({ node, children, ...props }) => {
    return <TableHeader {...props}>{children}</TableHeader>;
  },
  tbody: ({ node, children, ...props }) => {
    return <TableBody {...props}>{children}</TableBody>;
  },
  tr: ({ node, children, ...props }) => {
    return <TableRow {...props}>{children}</TableRow>;
  },
  th: ({ node, children, ...props }) => {
    return <TableHead {...props}>{children}</TableHead>;
  },
  td: ({ node, children, ...props }) => {
    return <TableCell {...props}>{children}</TableCell>;
  },
  code: ({ children }) => {
    return (
      <code className="text-sm rounded-md bg-accent text-primary py-1 px-2 mx-0.5">
        {children}
      </code>
    );
  },
  blockquote: ({ children }) => {
    return (
      <div className="px-4">
        <blockquote className="relative bg-accent/30 p-6 rounded-2xl my-6 overflow-hidden border">
          {children}
        </blockquote>
      </div>
    );
  },
  p: ({ children }) => {
    return <p className="text-[13px] leading-5 my-3 break-words">{children}</p>;
  },
  pre: ({ children }) => {
    return (
      <div className="px-4 py-2">
        <PreBlock>{children}</PreBlock>
      </div>
    );
  },
  ol: ({ node, children, ...props }) => {
    return (
      <ol className="px-8 list-decimal list-outside" {...props}>
        {children}
      </ol>
    );
  },
  li: ({ node, children, ...props }) => {
    return (
      <li className="py-2 break-words" {...props}>
        {children}
      </li>
    );
  },
  ul: ({ node, children, ...props }) => {
    return (
      <ul className="px-8 list-outside list-disc" {...props}>
        {children}
      </ul>
    );
  },
  strong: ({ node, children, ...props }) => {
    return (
      <span className="font-semibold" {...props}>
        {children}
      </span>
    );
  },
  a: ({ node, children, ...props }) => {
    const href = props.href || "";
    // wp:// = open in workspace sidebar panel
    const isWorkspacePanelLink = href.startsWith("wp://");
    const panelFilePath = isWorkspacePanelLink
      ? href.replace("wp://", "")
      : null;

    if (isWorkspacePanelLink && panelFilePath) {
      return (
        <button
          className="text-primary hover:underline flex gap-1.5 items-center cursor-pointer bg-transparent border-none p-0 font-inherit"
          onClick={() => {
            // Dispatch event to open workspace sidebar with this file
            window.dispatchEvent(
              new CustomEvent("wp-open", {
                detail: { path: panelFilePath },
              }),
            );
          }}
        >
          <FolderIcon className="size-3.5" />
          {children}
        </button>
      );
    }

    // Legacy ws:// links - open in new tab
    const isWorkspaceLink = href.startsWith("ws://");
    const filePath = isWorkspaceLink ? href.replace("ws://", "") : null;

    if (isWorkspaceLink && filePath) {
      return (
        <button
          className="text-primary hover:underline flex gap-1.5 items-center cursor-pointer bg-transparent border-none p-0 font-inherit"
          onClick={() => {
            const url = workspacePublicUrl(filePath);
            const ext = filePath.split(".").pop()?.toLowerCase();
            if (["html", "htm"].includes(ext || "")) {
              window.open(url, "_blank");
            } else if (
              ["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext || "")
            ) {
              window.open(url, "_blank");
            } else {
              const a = document.createElement("a");
              a.href = url;
              a.download = filePath.split("/").pop() || "file";
              a.click();
            }
          }}
        >
          <FolderIcon className="size-3.5" />
          {children}
        </button>
      );
    }

    return (
      <a
        className="text-primary hover:underline flex gap-1.5 items-center"
        target="_blank"
        rel="noreferrer"
        {...toAny(props)}
      >
        <LinkIcon className="size-3.5" />
        {children}
      </a>
    );
  },
  h1: ({ node, children, ...props }) => {
    return (
      <h1 className="text-3xl font-semibold mt-6 mb-2" {...props}>
        {children}
      </h1>
    );
  },
  h2: ({ node, children, ...props }) => {
    return (
      <h2 className="text-2xl font-semibold mt-6 mb-2" {...props}>
        {children}
      </h2>
    );
  },
  h3: ({ node, children, ...props }) => {
    return (
      <h3 className="text-xl font-semibold mt-6 mb-2" {...props}>
        {children}
      </h3>
    );
  },
  h4: ({ node, children, ...props }) => {
    return (
      <h4 className="text-lg font-semibold mt-6 mb-2" {...props}>
        {children}
      </h4>
    );
  },
  h5: ({ node, children, ...props }) => {
    return (
      <h5 className="text-base font-semibold mt-6 mb-2" {...props}>
        {children}
      </h5>
    );
  },
  h6: ({ node, children, ...props }) => {
    return (
      <h6 className="text-sm font-semibold mt-6 mb-2" {...props}>
        {children}
      </h6>
    );
  },
  img: ({ node, children, ...props }) => {
    const { src, alt, ...rest } = props;
    const [lightbox, setLightbox] = useState(false);
    const imgSrc = typeof src === "string" ? src : undefined;

    return imgSrc ? (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="mx-auto rounded-lg max-w-[160px] max-h-[120px] object-contain cursor-pointer hover:opacity-80 transition-opacity"
          src={imgSrc}
          alt={alt}
          onClick={() => setLightbox(true)}
          {...rest}
        />
        {lightbox && (
          <ImageLightbox
            src={imgSrc}
            alt={typeof alt === "string" ? alt : ""}
            onClose={() => setLightbox(false)}
          />
        )}
      </>
    ) : null;
  },
};

const NonMemoizedMarkdown = ({ children }: { children: string }) => {
  return (
    <article className="w-full h-full relative">
      {isJson(children) ? (
        <JsonView data={children} />
      ) : (
        <ReactMarkdown
          components={components}
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[rehypeKatex]}
        >
          {children}
        </ReactMarkdown>
      )}
    </article>
  );
};

export const Markdown = memo(
  NonMemoizedMarkdown,
  (prevProps, nextProps) => prevProps.children === nextProps.children,
);
