import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg } from "gt-react";
import { BotIcon, CircleStopIcon, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import type { MessageResolver } from "../../i18n/messages";
import { cn } from "../../lib/utils";
import {
  hasInstanceBadge,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

export function threadRelationshipStatusLabel(
  status: string | null,
  resolve: MessageResolver = mSource,
): string {
  switch (status) {
    case "preparing":
    case "starting":
      return resolve(msg({ context: "agent status" })`Starting`);
    case "running":
    case "in_progress":
      return resolve(msg({ context: "agent status" })`Running`);
    case "pending":
    case "queued":
      return resolve(msg({ context: "agent status" })`Queued`);
    case "waiting":
    case "blocked":
      return resolve(msg({ context: "agent status" })`Waiting`);
    case "completed":
      return resolve(msg({ context: "agent status" })`Done`);
    case "failed":
    case "error":
      return resolve(msg({ context: "agent status" })`Failed`);
    case "cancelled":
    case "interrupted":
      return resolve(msg({ context: "agent status" })`Stopped`);
    case "rolled_back":
      return resolve(msg({ context: "agent status" })`Reverted`);
    case "resolved_native":
      return resolve(msg({ context: "agent status" })`Resolved (native)`);
    case "resolved_portable":
      return resolve(msg({ context: "agent status" })`Resolved (portable)`);
    case "consumed":
      return resolve(msg({ context: "agent status" })`Consumed`);
    case "superseded":
      return resolve(msg({ context: "agent status" })`Superseded`);
    case "idle":
      return resolve(msg({ context: "agent status" })`Idle`);
    default:
      return resolve(msg({ context: "agent status" })`Unknown`);
  }
}

export function ThreadRelationshipIcon({
  driver,
  provider,
  providerEntries = [],
  anyInstanceBadge = hasInstanceBadge(providerEntries),
  status,
  showStatus = true,
  fallbackIcon: FallbackIcon = BotIcon,
}: {
  driver?: ProviderDriverKind | undefined;
  provider?: ServerProvider | undefined;
  providerEntries?: ReadonlyArray<ProviderInstanceEntry>;
  /** For rows that can't take `providerEntries` but sit in the same list as rows that do. */
  anyInstanceBadge?: boolean;
  status: string | null;
  /** Off where the row shows the status beside the icon. */
  showStatus?: boolean;
  fallbackIcon?: LucideIcon;
}) {
  const iconClassName = "size-4 shrink-0 text-muted-foreground";
  const entry = driver
    ? providerEntries.find((candidate) => candidate.instanceId === provider?.instanceId)
    : undefined;
  const showInstanceBadge = entry !== undefined && shouldShowInstanceBadge(entry, providerEntries);
  return (
    <span className="relative inline-flex h-4 min-w-4 shrink-0 items-center justify-center">
      {driver ? (
        <ProviderInstanceIcon
          driverKind={driver}
          displayName={entry?.displayName ?? provider?.displayName ?? driver}
          accentColor={entry?.accentColor}
          acpRegistryAgentId={entry?.acpRegistryAgentId}
          acpRegistryIconUrl={entry?.acpRegistryIconUrl ?? provider?.iconUrl}
          showBadge={showInstanceBadge}
          size="compact"
          iconClassName={iconClassName}
          className="z-auto"
        />
      ) : (
        <FallbackIcon className={iconClassName} />
      )}
      {showStatus ? (
        <span
          className={cn(
            "absolute left-3 size-2 rounded-full border-2 border-card",
            anyInstanceBadge ? "-top-1" : "-bottom-1",
            status === "running" ||
              status === "in_progress" ||
              status === "pending" ||
              status === "waiting"
              ? "bg-info"
              : status === "failed" || status === "error"
                ? "bg-destructive"
                : status === "completed"
                  ? "bg-success"
                  : "bg-muted-foreground/45",
          )}
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}

/** An agent's status with the icons and colors of the sidebar's rows. */
function AgentStatusIcon({ status }: { status: string | null }) {
  switch (status) {
    case "preparing":
    case "starting":
    case "running":
    case "in_progress":
      return <TopStatusIcon icon="working" className="text-info-foreground" />;
    case "pending":
    case "queued":
    case "waiting":
    case "blocked":
      return <TopStatusIcon icon="waiting" className="text-muted-foreground" />;
    case "failed":
    case "error":
      return <TopStatusIcon icon="failed" className="text-error-foreground" />;
    case "cancelled":
    case "interrupted":
      return <CircleStopIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;
    case "completed":
      return <TopStatusIcon icon="done" className="text-success-foreground" />;
    case "idle":
      return <TopStatusIcon icon="done" className="text-muted-foreground" />;
    default:
      return null;
  }
}

/** The end of an agent's row, in the sidebar's order: its status, then its provider. */
export function ThreadAgentRowEnd({
  statusClassName,
  ...icon
}: Omit<ComponentProps<typeof ThreadRelationshipIcon>, "showStatus"> & {
  /** For rows whose Stop button takes the status's place. */
  statusClassName?: string | undefined;
}) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span
        data-agent-status={icon.status ?? undefined}
        className={cn("inline-flex size-3.5 shrink-0 items-center justify-center", statusClassName)}
      >
        <AgentStatusIcon status={icon.status} />
      </span>
      <ThreadRelationshipIcon {...icon} showStatus={false} />
    </span>
  );
}
