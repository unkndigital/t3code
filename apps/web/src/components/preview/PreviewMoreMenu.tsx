import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type {
  DesktopPreviewColorScheme,
  PreviewAutomationPermission,
  PreviewAutomationPermissionMode,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { msg, T, useGT, useMessages, Var, type Msg } from "gt-react";
import { Minus, MoreVertical, Plus as PlusIcon, RotateCcw } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuShortcut,
  MenuRadioGroup,
  MenuRadioItem,
  MenuGroup,
  MenuGroupLabel,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { toastManager } from "~/components/ui/toast";
import { requestConfirmDialog } from "~/confirmDialog";
import { m as resolveMessage } from "~/i18n/messages";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

const COLOR_SCHEME_OPTIONS: ReadonlyArray<{
  value: DesktopPreviewColorScheme;
  label: string | Msg;
}> = [
  { value: "system", label: msg({ context: "color scheme" })`System` },
  { value: "light", label: msg({ context: "color scheme" })`Light` },
  { value: "dark", label: msg({ context: "color scheme" })`Dark` },
];

export interface PreviewMoreMenuActions {
  readonly hardReload: () => void;
  readonly setColorScheme: (colorScheme: DesktopPreviewColorScheme) => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetZoom: () => void;
  readonly clearCookies: () => void;
  readonly clearCache: () => void;
  readonly openDevTools?: () => void;
  readonly toggleNativePictureInPicture?: () => void;
  readonly find?: () => void;
}

interface Props {
  enabled: boolean;
  actions: PreviewMoreMenuActions;
  zoomFactor: number;
  colorScheme: DesktopPreviewColorScheme;
  deviceToolbarVisible: boolean;
  onToggleDeviceToolbar: () => void;
  nativePictureInPicture: boolean;
  profileName: string | undefined;
  findShortcutLabel?: string | null;
  move?: { readonly label: string; readonly onMove: () => void };
  automation?: { readonly threadRef: ScopedThreadRef; readonly tabId: string };
}

const MenuTriggerButton = () => {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <MenuTrigger
          render={
            <Button variant="ghost" size="icon-xs" type="button" aria-label={gt`Preview menu`} />
          }
        />
      }
      label={
        <>
          <T context="more actions menu">More</T>
        </>
      }
    >
      <MoreVertical />
    </SharedTooltipTrigger>
  );
};

export function PreviewMoreMenu({
  enabled,
  actions,
  zoomFactor,
  colorScheme,
  deviceToolbarVisible,
  onToggleDeviceToolbar,
  nativePictureInPicture,
  profileName,
  findShortcutLabel,
  move,
  automation,
}: Props) {
  const gt = useGT();
  const m = useMessages();
  const zoomLabel = `${Math.round(zoomFactor * 100)}%`;
  const disabled = !enabled;
  const automationPermission = useAtomCommand(previewEnvironment.automationPermission);
  const [menuOpen, setMenuOpen] = useState(false);
  const [permission, setPermission] = useState<PreviewAutomationPermission | null>(null);
  const [changingPermission, setChangingPermission] = useState(false);
  const changeMenuOpen = async (open: boolean) => {
    setMenuOpen(open);
    if (!open || !automation) return;
    setPermission(null);
    const { threadRef, tabId } = automation;
    const result = await automationPermission({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, tabId },
    });
    if (result._tag === "Success") setPermission(result.value);
  };

  const changePermission = async (mode: PreviewAutomationPermissionMode) => {
    if (!automation || changingPermission) return;
    setMenuOpen(false);
    setChangingPermission(true);
    const { threadRef, tabId } = automation;
    const target = { threadId: threadRef.threadId, tabId };
    let result = await automationPermission({
      environmentId: threadRef.environmentId,
      input: { ...target, change: { mode } },
    });
    if (result._tag === "Success" && result.value.confirmation !== undefined) {
      const confirmed = await requestConfirmDialog(
        gt`Another agent session owns one or more of these tabs. Give this chat control instead?`,
        { initialFocus: "cancel" },
      );
      if (confirmed) {
        result = await automationPermission({
          environmentId: threadRef.environmentId,
          input: { ...target, change: { mode, confirmation: result.value.confirmation } },
        });
        if (result._tag === "Success" && result.value.confirmation !== undefined) {
          toastManager.add({
            type: "error",
            title: gt`Browser tab permissions changed. Try again.`,
          });
        }
      }
    }
    if (result._tag === "Success") setPermission(result.value);
    else {
      const description = thrownErrorMessage(squashAtomCommandFailure(result), resolveMessage);
      toastManager.add({
        type: "error",
        title: gt`Unable to change browser tab permissions`,
        ...(description === null ? {} : { description }),
      });
    }
    setChangingPermission(false);
  };

  return (
    <Menu open={menuOpen} onOpenChange={(open) => void changeMenuOpen(open)}>
      <MenuTriggerButton />
      <MenuPopup align="end" sideOffset={6}>
        {actions.find ? (
          <MenuItem onClick={actions.find} disabled={disabled}>
            <T>Find on page</T>
            {findShortcutLabel ? <MenuShortcut>{findShortcutLabel}</MenuShortcut> : null}
          </MenuItem>
        ) : null}
        <MenuItem onClick={actions.hardReload} disabled={disabled}>
          <T>Hard reload</T>
        </MenuItem>
        {actions.openDevTools ? (
          <MenuItem onClick={actions.openDevTools} disabled={disabled}>
            <T>Open DevTools</T>
          </MenuItem>
        ) : null}
        {actions.toggleNativePictureInPicture ? (
          <MenuItem onClick={actions.toggleNativePictureInPicture} disabled={disabled}>
            {nativePictureInPicture
              ? gt`Close separate preview window`
              : gt`Open separate preview window`}
          </MenuItem>
        ) : null}
        {move ? <MenuItem onClick={move.onMove}>{move.label}</MenuItem> : null}
        {automation ? (
          <MenuSub>
            <MenuSubTrigger disabled={permission === null || changingPermission}>
              <T>Allow Control</T>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup value={permission?.mode ?? "default"}>
                <MenuRadioItem value="default" onClick={() => void changePermission("default")}>
                  <T>Keep Default Permissions</T>
                </MenuRadioItem>
                <MenuRadioItem
                  value="tab"
                  disabled={!permission?.canGrant}
                  onClick={() => void changePermission("tab")}
                >
                  <T>Allow This Tab</T>
                </MenuRadioItem>
                <MenuRadioItem
                  value="all"
                  disabled={!permission?.canGrant}
                  onClick={() => void changePermission("all")}
                >
                  <T>Allow All Tabs</T>
                </MenuRadioItem>
              </MenuRadioGroup>
              {permission?.canGrant === false ? (
                <MenuGroup>
                  <MenuGroupLabel>
                    <T>Start an agent session to allow control.</T>
                  </MenuGroupLabel>
                </MenuGroup>
              ) : null}
            </MenuSubPopup>
          </MenuSub>
        ) : null}
        <MenuItem onClick={onToggleDeviceToolbar} disabled={disabled}>
          {deviceToolbarVisible ? gt`Hide device toolbar` : gt`Show device toolbar`}
        </MenuItem>
        <MenuSub>
          <MenuSubTrigger disabled={disabled}>
            <T>Appearance</T>
          </MenuSubTrigger>
          <MenuSubPopup>
            <MenuRadioGroup
              value={colorScheme}
              onValueChange={(value) => actions.setColorScheme(value as DesktopPreviewColorScheme)}
            >
              {COLOR_SCHEME_OPTIONS.map((option) => (
                <MenuRadioItem key={option.value} value={option.value}>
                  {m(option.label)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuSubPopup>
        </MenuSub>
        <MenuSeparator />
        <MenuItem
          closeOnClick={false}
          onClick={(event: React.MouseEvent) => event.preventDefault()}
          className="justify-between"
          disabled={disabled}
        >
          <span>
            <T>Zoom</T>
          </span>
          <span className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-xs"
              type="button"
              onClick={actions.zoomOut}
              aria-label={gt`Zoom out`}
              disabled={disabled}
            >
              <Minus />
            </Button>
            <span className="min-w-12 text-center text-xs tabular-nums text-muted-foreground">
              {zoomLabel}
            </span>
            <Button
              variant="outline"
              size="icon-xs"
              type="button"
              onClick={actions.zoomIn}
              aria-label={gt`Zoom in`}
              disabled={disabled}
            >
              <PlusIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              type="button"
              onClick={actions.resetZoom}
              aria-label={gt`Reset zoom`}
              disabled={disabled}
            >
              <RotateCcw />
            </Button>
          </span>
        </MenuItem>
        <MenuSeparator />
        <MenuGroup>
          {profileName ? (
            <MenuGroupLabel className="max-w-64">
              <span className="block truncate">
                <T>
                  Profile: <Var>{profileName}</Var>
                </T>
              </span>
            </MenuGroupLabel>
          ) : null}
          <MenuItem onClick={actions.clearCookies}>
            <T>Clear cookies</T>
          </MenuItem>
          <MenuItem onClick={actions.clearCache}>
            <T>Clear cache</T>
          </MenuItem>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
