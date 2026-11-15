import { Globe, Bell, Shield, Palette } from "lucide-react";
import { getWorkspaceSettings } from "@/shared/services/data-service";

function SettingSection({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-surface-overlay border border-surface-border">
          <Icon size={16} className="text-text-secondary" />
        </div>
        <div>
          <p className="font-semibold text-text-primary">{title}</p>
          <p className="text-xs text-text-muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center py-2.5 border-b border-surface-border last:border-b-0">
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="text-sm text-text-primary font-medium">{value}</p>
    </div>
  );
}

export default async function SettingsPage(): Promise<React.ReactElement> {
  const { workspace, errorCode } = await getWorkspaceSettings();

  return (
    <div>
      <div className="mb-6">
        <p className="font-display text-2xl font-bold text-text-primary">
          Settings
        </p>
        <p className="text-sm text-text-secondary mt-1">
          Business configuration and pilot access status
        </p>
      </div>

      {errorCode && (
        <div className="mb-4 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-text-primary">
          {errorCode === "workspace_inactive"
            ? "This business workspace is currently suspended. Contact platform support to reactivate access."
            : errorCode === "workspace_not_provisioned"
              ? "Your account is not linked to an invited pilot business yet."
              : `Unable to load live workspace configuration (${errorCode}).`}
        </div>
      )}

      <div className="flex flex-col gap-4">
        <SettingSection
          title="General"
          description="Provisioned business settings"
          icon={Globe}
        >
          <SettingRow
            label="Business Name"
            value={workspace?.name ?? "Unassigned"}
          />
          <SettingRow label="Business Slug" value={workspace?.slug ?? "—"} />
          <SettingRow
            label="Timezone"
            value={workspace?.timezone ?? "America/Mexico_City"}
          />
          <SettingRow label="Currency" value={workspace?.currency ?? "MXN"} />
          <SettingRow label="Locale" value={workspace?.locale ?? "es-MX"} />
        </SettingSection>

        <SettingSection
          title="Subscription & Access"
          description="Pilot activation and monthly interaction quota"
          icon={Shield}
        >
          <SettingRow
            label="Status"
            value={
              workspace
                ? workspace.isActive
                  ? "Active"
                  : "Suspended"
                : errorCode === "workspace_inactive"
                  ? "Suspended"
                  : "Pending"
            }
          />
          <SettingRow label="Role" value={workspace?.role ?? "—"} />
          <SettingRow label="Plan" value={workspace?.plan ?? "starter"} />
          <SettingRow
            label="AI Interactions"
            value={
              workspace
                ? `${workspace.aiInteractionsUsed} / ${workspace.aiInteractionsLimit}`
                : "0 / 400"
            }
          />
        </SettingSection>

        <SettingSection
          title="Notifications"
          description="How and when you get notified"
          icon={Bell}
        >
          <SettingRow label="Email Notifications" value="Enabled" />
          <SettingRow label="WhatsApp Alerts" value="Enabled" />
          <SettingRow label="Booking Reminders" value="24h + 1h before" />
        </SettingSection>

        <SettingSection
          title="Appearance"
          description="Visual preferences"
          icon={Palette}
        >
          <SettingRow label="Theme" value="Dark" />
          <SettingRow label="Display Font" value="Space Grotesk" />
        </SettingSection>
      </div>
    </div>
  );
}
