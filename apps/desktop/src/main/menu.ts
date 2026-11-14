/**
 * The native menu bar. Items send commands to the editor, which owns the
 * shortcuts, so a shortcut works the same from the keyboard and the menu.
 * Accelerators are shown but not registered (`registerAccelerator: false`),
 * except the standard text editing roles (cut, copy, paste, select all),
 * which the editor also receives as DOM clipboard events.
 */
import { app, Menu, shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { IPC, type MenuCommand } from "../shared/api.ts";

const isMac = process.platform === "darwin";

export function buildMenu(window: () => BrowserWindow | undefined) {
  const send = (command: MenuCommand) => window()?.webContents.send(IPC.menuCommand, command);
  const item = (label: string, command: MenuCommand, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    click: () => send(command),
    ...(accelerator ? { accelerator, registerAccelerator: false } : {}),
  });

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    {
      label: "File",
      submenu: [
        item("Home", "home", "CmdOrCtrl+Shift+H"),
        { type: "separator" },
        item("New video", "new-video", "CmdOrCtrl+N"),
        item("New poster", "new-poster", "CmdOrCtrl+Shift+N"),
        item("Open project folder…", "open", "CmdOrCtrl+O"),
        { type: "separator" },
        item("Export…", "export", "CmdOrCtrl+E"),
        { type: "separator" },
        item("Settings", "settings", "CmdOrCtrl+,"),
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        item("Undo", "undo", "CmdOrCtrl+Z"),
        item("Redo", "redo", isMac ? "Cmd+Shift+Z" : "Ctrl+Y"),
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        item("Full screen", "fullscreen", "F11"),
        item("Full screen preview", "preview-fullscreen", "CmdOrCtrl+Shift+F"),
        // No page zoom roles: Ctrl+= and Ctrl+- zoom the timeline, as in CapCut.
        ...(app.isPackaged ? [] : [{ type: "separator" as const }, { role: "toggleDevTools" as const }]),
      ],
    },
    {
      label: "Help",
      submenu: [
        item("Keyboard shortcuts", "shortcuts", "CmdOrCtrl+/"),
        item("Connect Claude and other agents", "connections"),
        { type: "separator" },
        { label: "LayerStage on GitHub", click: () => void shell.openExternal("https://github.com/Ashok-think/Ai-Video-Editing-workspace") },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
