import { createPieChartTool } from "./visualization/create-pie-chart";
import { createBarChartTool } from "./visualization/create-bar-chart";
import { createLineChartTool } from "./visualization/create-line-chart";
import { createTableTool } from "./visualization/create-table";
import { googleSearchTool } from "./web/duckduckgo-search";
import { bingSearchTool } from "./web/bing-search";
import { webScrapTool } from "./web/web-scrap";
import { askUserTool } from "./interaction/ask-user";
import { AppDefaultToolkit, DefaultToolName } from ".";
import { Tool } from "ai";
import { httpFetchTool } from "./http/fetch";
import { jsExecutionTool } from "./code/js-run-tool";
import { pythonExecutionTool } from "./code/python-run-tool";
import { bashTool } from "./code/bash-tool";
import {
  writeFileTool,
  createFolderTool,
  editFileTool,
  readFileTool,
  deleteFileTool,
  renameFileTool,
  copyFileTool,
  projectStructureTool,
  listFilesTool,
  fileSearchTool,
  findUnderFileTool,
  searchInFilesTool,
  downloadUrlTool,
  fileExistsTool,
  getFileSizeTool,
  deleteFolderTool,
  moveFileTool,
} from "./files/file-tools";

export const APP_DEFAULT_TOOL_KIT: Record<
  AppDefaultToolkit,
  Record<string, Tool>
> = {
  [AppDefaultToolkit.Visualization]: {
    [DefaultToolName.CreatePieChart]: createPieChartTool,
    [DefaultToolName.CreateBarChart]: createBarChartTool,
    [DefaultToolName.CreateLineChart]: createLineChartTool,
    [DefaultToolName.CreateTable]: createTableTool,
  },
  [AppDefaultToolkit.WebSearch]: {
    [DefaultToolName.WebSearch]: googleSearchTool,
    [DefaultToolName.BingSearch]: bingSearchTool,
  },
  [AppDefaultToolkit.Http]: {
    [DefaultToolName.Http]: httpFetchTool,
  },
  [AppDefaultToolkit.Code]: {
    [DefaultToolName.JavascriptExecution]: jsExecutionTool,
    [DefaultToolName.PythonExecution]: pythonExecutionTool,
    [DefaultToolName.BashExecution]: bashTool,
  },
  [AppDefaultToolkit.Files]: {
    [DefaultToolName.WriteFile]: writeFileTool,
    [DefaultToolName.CreateFolder]: createFolderTool,
    [DefaultToolName.EditFile]: editFileTool,
    [DefaultToolName.ReadFile]: readFileTool,
    [DefaultToolName.DeleteFile]: deleteFileTool,
    [DefaultToolName.DeleteFolder]: deleteFolderTool,
    [DefaultToolName.RenameFile]: renameFileTool,
    [DefaultToolName.CopyFile]: copyFileTool,
    [DefaultToolName.MoveFile]: moveFileTool,
    [DefaultToolName.ProjectStructure]: projectStructureTool,
    [DefaultToolName.ListFiles]: listFilesTool,
    [DefaultToolName.FileSearch]: fileSearchTool,
    [DefaultToolName.FindUnderFile]: findUnderFileTool,
    [DefaultToolName.SearchInFiles]: searchInFilesTool,
    [DefaultToolName.DownloadUrl]: downloadUrlTool,
    [DefaultToolName.FileExists]: fileExistsTool,
    [DefaultToolName.GetFileSize]: getFileSizeTool,
  },
  [AppDefaultToolkit.WebScrap]: {
    [DefaultToolName.WebScrap]: webScrapTool,
  },
  [AppDefaultToolkit.Interaction]: {
    [DefaultToolName.AskUser]: askUserTool,
  },
};
