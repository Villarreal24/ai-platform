import { Box, Flex, Grid, Text } from "@chakra-ui/react";
import {
  Users,
  CalendarCheck,
  BookOpen,
  BotMessageSquare,
  TrendingUp,
  Clock,
  Sparkles,
} from "lucide-react";
import {
  getClients,
  getDashboardStats,
  getRecentBookings,
  getRecentAIEvents,
} from "@/shared/services/data-service";
import { RelativeTime } from "@/components/ui/relative-time";
import { formatDate, formatTime } from "@/shared/utils/formatters";

function StatCard({
  label,
  value,
  icon: Icon,
  accent = "brand.400",
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  accent?: string;
}) {
  return (
    <Box
      bg="surface.raised"
      border="1px solid"
      borderColor="surface.border"
      borderRadius="xl"
      p="5"
      transition="all 0.2s"
      _hover={{ borderColor: "surface.borderSubtle", transform: "translateY(-1px)" }}
    >
      <Flex justify="space-between" align="start" mb="3">
        <Text fontSize="sm" color="text.secondary">
          {label}
        </Text>
        <Flex
          align="center"
          justify="center"
          w="9"
          h="9"
          borderRadius="lg"
          bg={`${accent}/10`}
        >
          <Icon size={18} color={`var(--${accent.replace(".", "-")})`} />
        </Flex>
      </Flex>
      <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
        {value}
      </Text>
    </Box>
  );
}

function StatusDot({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    confirmed: "var(--success)",
    pending: "var(--warning)",
    completed: "var(--brand-400)",
    cancelled: "var(--error)",
  };
  return (
    <Box
      w="2"
      h="2"
      borderRadius="full"
      bg={colorMap[status] ?? "var(--text-muted)"}
    />
  );
}

export default async function DashboardPage() {
  const clients = await getClients();
  const stats = await getDashboardStats(clients.length);
  const recentBookings = await getRecentBookings(5);
  const recentAI = await getRecentAIEvents(5);

  return (
    <Box>
      {/* Header */}
      <Box mb="6">
        <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
          Dashboard
        </Text>
        <Text fontSize="sm" color="text.secondary" mt="1">
          Overview of your AI-powered business operations
        </Text>
      </Box>

      {/* Stats Grid */}
      <Grid templateColumns="repeat(4, 1fr)" gap="4" mb="8">
        <StatCard
          label="Total Clients"
          value={stats.totalClients}
          icon={Users}
          accent="brand.400"
        />
        <StatCard
          label="Upcoming Bookings"
          value={stats.upcomingBookings}
          icon={CalendarCheck}
          accent="brand.400"
        />
        <StatCard
          label="Total Bookings"
          value={stats.totalBookings}
          icon={BookOpen}
          accent="brand.400"
        />
        <StatCard
          label="Completion Rate"
          value={`${stats.completionRate}%`}
          icon={TrendingUp}
          accent="brand.400"
        />
      </Grid>

      {/* Two-column layout */}
      <Grid templateColumns="1fr 1fr" gap="6">
        {/* Recent Bookings */}
        <Box
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="4">
            <Clock size={16} color="var(--text-secondary)" />
            <Text fontWeight="semibold" color="text.primary">
              Recent Bookings
            </Text>
          </Flex>
          <Flex direction="column" gap="3">
            {recentBookings.map((b) => (
              <Flex
                key={b.id}
                align="center"
                justify="space-between"
                py="2.5"
                px="3"
                borderRadius="md"
                bg="surface.overlay"
                border="1px solid"
                borderColor="surface.border"
              >
                <Flex align="center" gap="3">
                  <StatusDot status={b.status} />
                  <Box>
                    <Text fontSize="sm" fontWeight="medium" color="text.primary">
                      {b.clientName}
                    </Text>
                    <Text fontSize="xs" color="text.muted">
                      {b.service}
                    </Text>
                  </Box>
                </Flex>
                <Box textAlign="right">
                  <Text fontSize="xs" color="text.secondary">
                    {formatDate(b.date)}
                  </Text>
                  <Text fontSize="xs" color="text.muted">
                    {formatTime(b.time)}
                  </Text>
                </Box>
              </Flex>
            ))}
          </Flex>
        </Box>

        {/* AI Activity Feed */}
        <Box
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="4">
            <Sparkles size={16} color="var(--brand-400)" />
            <Text fontWeight="semibold" color="text.primary">
              AI Activity
            </Text>
          </Flex>
          <Flex direction="column" gap="3">
            {recentAI.map((ev) => (
              <Flex
                key={ev.id}
                gap="3"
                py="2.5"
                px="3"
                borderRadius="md"
                bg="surface.overlay"
                border="1px solid"
                borderColor="surface.border"
              >
                <Flex
                  align="center"
                  justify="center"
                  w="7"
                  h="7"
                  borderRadius="md"
                  bg="brand.500/10"
                  flexShrink={0}
                  mt="0.5"
                >
                  <BotMessageSquare size={14} color="var(--brand-400)" />
                </Flex>
                <Box flex="1" minW="0">
                  <Text fontSize="sm" color="text.primary" lineClamp={2}>
                    {ev.message}
                  </Text>
                  <Text fontSize="xs" color="text.muted" mt="0.5">
                    <RelativeTime timestamp={ev.timestamp} />
                  </Text>
                </Box>
              </Flex>
            ))}
          </Flex>
        </Box>
      </Grid>
    </Box>
  );
}
