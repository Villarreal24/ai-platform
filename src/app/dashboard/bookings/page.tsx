import { Box, Flex, Text } from "@chakra-ui/react";

export const dynamic = "force-dynamic";
import { CalendarCheck, Sparkles } from "lucide-react";
import { getBookings } from "@/shared/services/data-service";
import { formatDate, formatTime } from "@/shared/utils/formatters";

type StatusChip = { bg: string; color: string; label: string };

const statusStyleByKey = new Map<string, StatusChip>([
  ["confirmed", { bg: "green.500/15", color: "green.400", label: "Confirmed" }],
  ["pending", { bg: "yellow.500/15", color: "yellow.400", label: "Pending" }],
  ["completed", { bg: "brand.500/15", color: "brand.400", label: "Completed" }],
  ["cancelled", { bg: "red.500/15", color: "red.400", label: "Cancelled" }],
]);

const fallbackStatusStyle: StatusChip = {
  bg: "gray.500/15",
  color: "gray.400",
  label: "Unknown",
};

function labelForStatus(status: string | undefined): string {
  if (!status?.trim()) return "Unknown";
  return status
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function getStatusStyle(status: string | undefined): StatusChip {
  const key = String(status ?? "").toLowerCase();
  const mapped = statusStyleByKey.get(key);
  if (mapped) return mapped;
  return { ...fallbackStatusStyle, label: labelForStatus(status) };
}

export default async function BookingsPage() {
  const bookings = await getBookings();

  return (
    <Box>
      <Flex align="center" justify="space-between" mb="6">
        <Box>
          <Text
            fontFamily="heading"
            fontSize="2xl"
            fontWeight="bold"
            color="text.primary"
          >
            Bookings
          </Text>
          <Text fontSize="sm" color="text.secondary" mt="1">
            Manage all scheduled and past appointments
          </Text>
        </Box>
        {/* <Flex
          align="center"
          gap="2"
          px="4"
          py="2"
          borderRadius="md"
          bg="brand.500"
          color="white"
          fontSize="sm"
          fontWeight="medium"
          cursor="pointer"
          _hover={{ bg: "brand.600" }}
          transition="all 0.15s"
        >
          <CalendarCheck size={16} />
          <Text>New Booking</Text>
        </Flex> */}
      </Flex>

      {/* Table */}
      <Box
        bg="surface.raised"
        border="1px solid"
        borderColor="surface.border"
        borderRadius="xl"
        overflow="hidden"
      >
        {/* Header */}
        <Flex
          px="5"
          py="3"
          bg="surface.overlay"
          borderBottom="1px solid"
          borderColor="surface.border"
          gap="4"
        >
          <Text
            flex="1.5"
            fontSize="xs"
            fontWeight="semibold"
            color="text.muted"
            textTransform="uppercase"
            letterSpacing="wider"
          >
            Client
          </Text>
          <Text
            flex="1.5"
            fontSize="xs"
            fontWeight="semibold"
            color="text.muted"
            textTransform="uppercase"
            letterSpacing="wider"
          >
            Service
          </Text>
          <Text
            flex="1"
            fontSize="xs"
            fontWeight="semibold"
            color="text.muted"
            textTransform="uppercase"
            letterSpacing="wider"
          >
            Date & Time
          </Text>
          <Text
            flex="0.8"
            fontSize="xs"
            fontWeight="semibold"
            color="text.muted"
            textTransform="uppercase"
            letterSpacing="wider"
          >
            Status
          </Text>
          <Text
            flex="0.5"
            fontSize="xs"
            fontWeight="semibold"
            color="text.muted"
            textTransform="uppercase"
            letterSpacing="wider"
            textAlign="center"
          >
            AI
          </Text>
        </Flex>

        {/* Rows */}
        {bookings.length === 0 ? (
          <Flex px="5" py="10" justify="center" align="center">
            <Text fontSize="sm" color="text.muted">
              No bookings yet — data loads from the API when available.
            </Text>
          </Flex>
        ) : (
          bookings.map((b) => {
            const style = getStatusStyle(b.status);
            return (
              <Flex
                key={b.id}
                px="5"
                py="3.5"
                align="center"
                gap="4"
                borderBottom="1px solid"
                borderColor="surface.border"
                _hover={{ bg: "surface.overlay" }}
                transition="background 0.1s"
                cursor="pointer"
              >
                <Box flex="1.5">
                  <Text fontSize="sm" fontWeight="medium" color="text.primary">
                    {b.clientName ?? "—"}
                  </Text>
                </Box>
                <Box flex="1.5">
                  <Text fontSize="sm" color="text.secondary">
                    {b.service ?? "—"}
                  </Text>
                </Box>
                <Box flex="1">
                  <Text fontSize="sm" color="text.secondary">
                    {formatDate(b.date)}
                  </Text>
                  <Text fontSize="xs" color="text.muted">
                    {formatTime(b.time)}
                  </Text>
                </Box>
                <Box flex="0.8">
                  <Flex
                    display="inline-flex"
                    px="2.5"
                    py="0.5"
                    borderRadius="full"
                    bg={style.bg}
                    align="center"
                  >
                    <Text fontSize="xs" fontWeight="medium" color={style.color}>
                      {style.label}
                    </Text>
                  </Flex>
                </Box>
                <Flex flex="0.5" justify="center">
                  {b.aiAssisted && (
                    <Sparkles size={14} color="var(--brand-400)" />
                  )}
                </Flex>
              </Flex>
            );
          })
        )}
      </Box>
    </Box>
  );
}
