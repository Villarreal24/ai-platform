import { Box, Flex, Text } from "@chakra-ui/react";
import { DollarSign, TrendingUp, Clock } from "lucide-react";
import { getPayments, getTotalRevenue, getPendingRevenue } from "@/shared/services/data-service";
import { formatCurrency, formatDate } from "@/shared/utils/formatters";

const statusStyles: Record<string, { bg: string; color: string; label: string }> = {
  paid: { bg: "green.500/15", color: "green.400", label: "Paid" },
  pending: { bg: "yellow.500/15", color: "yellow.400", label: "Pending" },
  failed: { bg: "red.500/15", color: "red.400", label: "Failed" },
  refunded: { bg: "purple.500/15", color: "purple.400", label: "Refunded" },
};

export default function PaymentsPage() {
  const payments = getPayments();
  const totalRevenue = getTotalRevenue();
  const pendingRevenue = getPendingRevenue();

  return (
    <Box>
      <Box mb="6">
        <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
          Payments
        </Text>
        <Text fontSize="sm" color="text.secondary" mt="1">
          Transaction history and revenue tracking
        </Text>
      </Box>

      {/* Summary cards */}
      <Flex gap="4" mb="6">
        <Box
          flex="1"
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="2">
            <TrendingUp size={16} color="var(--success)" />
            <Text fontSize="sm" color="text.secondary">
              Total Revenue
            </Text>
          </Flex>
          <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
            {formatCurrency(totalRevenue)}
          </Text>
        </Box>
        <Box
          flex="1"
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="2">
            <Clock size={16} color="var(--warning)" />
            <Text fontSize="sm" color="text.secondary">
              Pending
            </Text>
          </Flex>
          <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
            {formatCurrency(pendingRevenue)}
          </Text>
        </Box>
        <Box
          flex="1"
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="2">
            <DollarSign size={16} color="var(--brand-400)" />
            <Text fontSize="sm" color="text.secondary">
              Transactions
            </Text>
          </Flex>
          <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
            {payments.length}
          </Text>
        </Box>
      </Flex>

      {/* Table */}
      <Box
        bg="surface.raised"
        border="1px solid"
        borderColor="surface.border"
        borderRadius="xl"
        overflow="hidden"
      >
        <Flex
          px="5"
          py="3"
          bg="surface.overlay"
          borderBottom="1px solid"
          borderColor="surface.border"
          gap="4"
        >
          <Text flex="0.6" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider">
            ID
          </Text>
          <Text flex="1.2" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider">
            Client
          </Text>
          <Text flex="0.8" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider" textAlign="right">
            Amount
          </Text>
          <Text flex="0.6" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider">
            Method
          </Text>
          <Text flex="0.6" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider">
            Date
          </Text>
          <Text flex="0.6" fontSize="xs" fontWeight="semibold" color="text.muted" textTransform="uppercase" letterSpacing="wider">
            Status
          </Text>
        </Flex>

        {payments.map((p) => {
          const style = statusStyles[p.status];
          return (
            <Flex
              key={p.id}
              px="5"
              py="3.5"
              align="center"
              gap="4"
              borderBottom="1px solid"
              borderColor="surface.border"
              _hover={{ bg: "surface.overlay" }}
              transition="background 0.1s"
            >
              <Text flex="0.6" fontSize="xs" color="text.muted" fontFamily="mono">
                {p.id}
              </Text>
              <Text flex="1.2" fontSize="sm" color="text.primary" fontWeight="medium">
                {p.clientName}
              </Text>
              <Text flex="0.8" fontSize="sm" color="text.primary" fontWeight="semibold" textAlign="right">
                {formatCurrency(p.amount)}
              </Text>
              <Text flex="0.6" fontSize="sm" color="text.secondary">
                {p.method}
              </Text>
              <Text flex="0.6" fontSize="sm" color="text.secondary">
                {formatDate(p.date)}
              </Text>
              <Box flex="0.6">
                <Flex
                  display="inline-flex"
                  px="2.5"
                  py="0.5"
                  borderRadius="full"
                  bg={style.bg}
                >
                  <Text fontSize="xs" fontWeight="medium" color={style.color}>
                    {style.label}
                  </Text>
                </Flex>
              </Box>
            </Flex>
          );
        })}
      </Box>
    </Box>
  );
}
