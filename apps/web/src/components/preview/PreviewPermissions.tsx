import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type {
  PreviewAutomationPermissionInput,
  PreviewAutomationPolicy,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ShieldCheck, X } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { toastManager } from "~/components/ui/toast";
import { requestConfirmDialog } from "~/confirmDialog";
import { m } from "~/i18n/messages";
import { useRightPanelStore } from "~/rightPanelStore";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

type Target = { readonly threadRef: ScopedThreadRef; readonly tabId: string };
type Change = NonNullable<PreviewAutomationPermissionInput["change"]>;

export function usePreviewPermissionChange(target?: Target) {
  const gt = useGT();
  const command = useAtomCommand(previewEnvironment.automationPermission);
  const [busy, setBusy] = useState(false);

  const changePermission = async (change: Change) => {
    if (!target || busy) return;
    setBusy(true);
    const { threadRef, tabId } = target;
    const submit = (value: Change) =>
      command({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, tabId, change: value },
      });
    try {
      let result = await submit(change);
      if (result._tag === "Success" && result.value.confirmation) {
        const confirmed = await requestConfirmDialog(
          gt`Another agent session owns one or more of these tabs. Give this chat control instead?`,
          { initialFocus: "cancel" },
        );
        if (!confirmed) return;
        result = await submit({ ...change, confirmation: result.value.confirmation });
      }
      if (result._tag !== "Success") {
        const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
        toastManager.add({
          type: "error",
          title: gt`Unable to change browser tab permissions`,
          ...(description === null ? {} : { description }),
        });
      } else if (result.value.stale || result.value.confirmation) {
        toastManager.add({ type: "error", title: gt`Browser tab permissions changed. Try again.` });
      }
    } finally {
      setBusy(false);
    }
  };
  return { busy, changePermission };
}

export function PreviewPermissionIndicator({
  threadRef,
  policy,
  activeTabId,
}: {
  threadRef: ScopedThreadRef;
  policy: PreviewAutomationPolicy;
  activeTabId: string | null;
}) {
  const gt = useGT();
  const requested =
    policy.mode === "ask"
      ? Object.keys(policy.decisions).find((id) => policy.decisions[id]?.requestId)
      : undefined;
  const tabId = policy.mode === "tab" ? policy.tabId : (requested ?? activeTabId);
  const label = requested
    ? gt`Review tab request`
    : policy.mode === "all"
      ? gt`Allow All Tabs`
      : policy.mode === "tab"
        ? gt`One tab allowed`
        : gt`Ask Every Time`;
  return (
    <div className="min-w-0 max-w-1/2" aria-live="polite">
      <Button
        className="max-w-full"
        size="xs-pill"
        variant={requested ? "default" : "outline"}
        title={gt`Browser control: ${{ label }}`}
        onClick={() => useRightPanelStore.getState().openBrowser(threadRef, tabId)}
      >
        <ShieldCheck />
        <span className="truncate">{label}</span>
      </Button>
    </div>
  );
}

export function PreviewPermissionNotice({
  threadRef,
  tabId,
  policy,
}: Target & {
  policy: PreviewAutomationPolicy;
}) {
  const gt = useGT();
  const [dismissed, setDismissed] = useState(false);
  const { busy, changePermission } = usePreviewPermissionChange({ threadRef, tabId });
  const decision = policy.mode === "ask" ? policy.decisions[tabId] : undefined;
  const requestId = decision?.requestId;
  const choose = (value: Change["decision"]) =>
    void changePermission({
      mode: "ask",
      ...(value ? { decision: value } : {}),
      ...(requestId ? { requestId } : {}),
    });

  if (policy.mode === "tab" || (policy.mode === "all" && dismissed)) return null;
  return (
    <div
      className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2 text-xs"
      aria-live="polite"
    >
      <ShieldCheck className="size-4 shrink-0 text-muted-foreground" />
      {policy.mode === "all" ? (
        <>
          <span className="min-w-0 flex-1">
            <T>
              Allow All Tabs is on. Current and future agents in this chat can control this tab.
            </T>
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Dismiss reminder`}
            onClick={() => setDismissed(true)}
          >
            <X />
          </Button>
        </>
      ) : requestId ? (
        <>
          <span className="min-w-36 flex-1">
            <T>Allow the requesting agent to control this tab for this session?</T>
          </span>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => choose("deny")}>
            <T>Deny</T>
          </Button>
          <Button size="xs" disabled={busy} onClick={() => choose("approve")}>
            <T>Approve</T>
          </Button>
        </>
      ) : decision ? (
        <>
          <span className="min-w-36 flex-1">
            {decision.access === "allow"
              ? gt`Agents in this chat can control this tab.`
              : decision.access === "deny"
                ? gt`Agents can only read this tab.`
                : gt`Each agent session needs your approval to control this tab.`}
          </span>
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => choose(undefined)}>
            <T>Change</T>
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-40 flex-1">
            <T>
              Agents can read this tab. Allow current and future agents in this chat to control it?
            </T>
          </span>
          <div className="flex flex-wrap gap-1.5">
            <Button size="xs" variant="outline" disabled={busy} onClick={() => choose("deny")}>
              <T>Deny</T>
            </Button>
            <Button size="xs" variant="outline" disabled={busy} onClick={() => choose("request")}>
              <T>Require approval</T>
            </Button>
            <Button size="xs" disabled={busy} onClick={() => choose("allow")}>
              <T>Allow chat</T>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
