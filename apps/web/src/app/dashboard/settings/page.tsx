import { Settings as SettingsIcon, Globe, Bell, Shield, Palette } from "lucide-react";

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

export default function SettingsPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="font-display text-2xl font-bold text-text-primary">
          Settings
        </p>
        <p className="text-sm text-text-secondary mt-1">
          Platform configuration and preferences
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <SettingSection
          title="General"
          description="Basic platform settings"
          icon={Globe}
        >
          <SettingRow label="Platform Name" value="NexusAI" />
          <SettingRow label="Timezone" value="America/Mexico_City (CST)" />
          <SettingRow label="Currency" value="MXN — Mexican Peso" />
          <SettingRow label="Language" value="Spanish (Mexico)" />
        </SettingSection>

        <SettingSection
          title="Notifications"
          description="How and when you get notified"
          icon={Bell}
        >
          <SettingRow label="Email Notifications" value="Enabled" />
          <SettingRow label="WhatsApp Alerts" value="Enabled" />
          <SettingRow label="Booking Reminders" value="24h + 1h before" />
          <SettingRow label="AI Event Digest" value="Daily at 8:00 AM" />
        </SettingSection>

        <SettingSection
          title="Security"
          description="Authentication and access control"
          icon={Shield}
        >
          <SettingRow label="Two-Factor Auth" value="Enabled" />
          <SettingRow label="Session Timeout" value="30 minutes" />
          <SettingRow label="API Keys" value="2 active" />
          <SettingRow label="Webhook Secret" value="Configured" />
        </SettingSection>

        <SettingSection
          title="Appearance"
          description="Visual preferences"
          icon={Palette}
        >
          <SettingRow label="Theme" value="Dark (Forced)" />
          <SettingRow label="Sidebar" value="Expanded" />
          <SettingRow label="Display Font" value="Space Grotesk" />
        </SettingSection>
      </div>
    </div>
  );
}
