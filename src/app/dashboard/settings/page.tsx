import { Box, Flex, Text } from "@chakra-ui/react";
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
    <Box
      bg="surface.raised"
      border="1px solid"
      borderColor="surface.border"
      borderRadius="xl"
      p="5"
    >
      <Flex align="center" gap="3" mb="3">
        <Flex
          align="center"
          justify="center"
          w="9"
          h="9"
          borderRadius="lg"
          bg="surface.overlay"
          border="1px solid"
          borderColor="surface.border"
        >
          <Icon size={16} color="var(--text-secondary)" />
        </Flex>
        <Box>
          <Text fontWeight="semibold" color="text.primary">
            {title}
          </Text>
          <Text fontSize="xs" color="text.muted">
            {description}
          </Text>
        </Box>
      </Flex>
      {children}
    </Box>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <Flex
      justify="space-between"
      align="center"
      py="2.5"
      borderBottom="1px solid"
      borderColor="surface.border"
      _last={{ borderBottom: "none" }}
    >
      <Text fontSize="sm" color="text.secondary">
        {label}
      </Text>
      <Text fontSize="sm" color="text.primary" fontWeight="medium">
        {value}
      </Text>
    </Flex>
  );
}

export default function SettingsPage() {
  return (
    <Box>
      <Box mb="6">
        <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
          Settings
        </Text>
        <Text fontSize="sm" color="text.secondary" mt="1">
          Platform configuration and preferences
        </Text>
      </Box>

      <Flex direction="column" gap="4">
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
      </Flex>
    </Box>
  );
}
