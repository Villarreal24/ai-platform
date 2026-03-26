import { Box, Flex, Grid, Text } from "@chakra-ui/react";
import { Users, Mail, Phone, Tag } from "lucide-react";
import { getClients } from "@/shared/services/data-service";
import { formatCurrency, formatDate } from "@/shared/utils/formatters";

const tagColors: Record<string, { bg: string; color: string }> = {
  vip: { bg: "yellow.500/15", color: "yellow.400" },
  recurring: { bg: "brand.500/15", color: "brand.400" },
  new: { bg: "green.500/15", color: "green.400" },
};

export default async function ClientsPage() {
  const clients = await getClients();

  return (
    <Box>
      <Flex align="center" justify="space-between" mb="6">
        <Box>
          <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
            Clients
          </Text>
          <Text fontSize="sm" color="text.secondary" mt="1">
            Your client directory — {clients.length} total
          </Text>
        </Box>
        <Flex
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
          <Users size={16} />
          <Text>Add Client</Text>
        </Flex>
      </Flex>

      <Grid templateColumns="repeat(2, 1fr)" gap="4">
        {clients.map((c) => (
          <Box
            key={c.id}
            bg="surface.raised"
            border="1px solid"
            borderColor="surface.border"
            borderRadius="xl"
            p="5"
            _hover={{ borderColor: "brand.500/30", transform: "translateY(-1px)" }}
            transition="all 0.2s"
            cursor="pointer"
          >
            <Flex justify="space-between" align="start" mb="3">
              <Box>
                <Text fontSize="md" fontWeight="semibold" color="text.primary">
                  {c.name}
                </Text>
                <Flex align="center" gap="1.5" mt="1">
                  <Mail size={12} color="var(--text-muted)" />
                  <Text fontSize="xs" color="text.muted">
                    {c.email}
                  </Text>
                </Flex>
                <Flex align="center" gap="1.5" mt="0.5">
                  <Phone size={12} color="var(--text-muted)" />
                  <Text fontSize="xs" color="text.muted">
                    {c.phone}
                  </Text>
                </Flex>
              </Box>
              <Flex
                align="center"
                justify="center"
                w="10"
                h="10"
                borderRadius="full"
                bg="brand.600"
              >
                <Text fontSize="sm" fontWeight="semibold" color="white">
                  {c.name
                    .split(" ")
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join("")}
                </Text>
              </Flex>
            </Flex>

            <Flex
              mt="3"
              pt="3"
              borderTop="1px solid"
              borderColor="surface.border"
              justify="space-between"
              align="center"
            >
              <Flex gap="3">
                <Box>
                  <Text fontSize="xs" color="text.muted">
                    Bookings
                  </Text>
                  <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                    {c.bookingsCount}
                  </Text>
                </Box>
                <Box>
                  <Text fontSize="xs" color="text.muted">
                    Spent
                  </Text>
                  <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                    {formatCurrency(c.totalSpent)}
                  </Text>
                </Box>
                <Box>
                  <Text fontSize="xs" color="text.muted">
                    Last Visit
                  </Text>
                  <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                    {c.lastVisit ? formatDate(c.lastVisit) : "—"}
                  </Text>
                </Box>
              </Flex>
              <Flex gap="1.5">
                {c.tags.map((tag) => {
                  const tc = tagColors[tag] ?? { bg: "surface.overlay", color: "text.muted" };
                  return (
                    <Flex
                      key={tag}
                      px="2"
                      py="0.5"
                      borderRadius="full"
                      bg={tc.bg}
                      align="center"
                      gap="1"
                    >
                      <Tag size={10} color={`var(--${tc.color.replace(".", "-")})`} />
                      <Text fontSize="xs" fontWeight="medium" color={tc.color} textTransform="capitalize">
                        {tag}
                      </Text>
                    </Flex>
                  );
                })}
              </Flex>
            </Flex>
          </Box>
        ))}
      </Grid>
    </Box>
  );
}
