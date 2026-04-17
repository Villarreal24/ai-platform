import { Box, Flex, Grid } from "@chakra-ui/react";

function StatCardSkeleton() {
  return (
    <Box
      bg="surface.raised"
      border="1px solid"
      borderColor="surface.border"
      borderRadius="xl"
      p="5"
    >
      <Flex justify="space-between" align="start" mb="3">
        <Box
          h="4"
          maxW="120px"
          w="full"
          bg="surface.overlay"
          borderRadius="md"
          className="animate-pulse"
        />
        <Box
          w="9"
          h="9"
          bg="surface.overlay"
          borderRadius="lg"
          className="animate-pulse"
        />
      </Flex>
      <Box
        h="8"
        maxW="80px"
        bg="surface.overlay"
        borderRadius="md"
        className="animate-pulse"
      />
    </Box>
  );
}

function RecentBookingRowSkeleton() {
  return (
    <Flex
      align="center"
      justify="space-between"
      py="2.5"
      px="3"
      borderRadius="md"
      bg="surface.overlay"
      border="1px solid"
      borderColor="surface.border"
      gap="3"
      flexWrap={{ base: "wrap", sm: "nowrap" }}
    >
      <Flex align="center" gap="3" minW="0" flex="1">
        <Box
          w="2"
          h="2"
          borderRadius="full"
          bg="surface.border"
          flexShrink={0}
          className="animate-pulse"
        />
        <Box minW="0" flex="1">
          <Box
            h="4"
            maxW="180px"
            bg="surface.overlay"
            borderRadius="sm"
            className="animate-pulse"
          />
          <Box
            h="3"
            maxW="120px"
            mt="1"
            bg="surface.overlay"
            borderRadius="sm"
            className="animate-pulse"
          />
        </Box>
      </Flex>
      <Box flexShrink={0} textAlign={{ base: "left", sm: "right" }} w={{ base: "full", sm: "auto" }}>
        <Box
          h="3"
          w="72px"
          ml={{ base: "0", sm: "auto" }}
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
        <Box
          h="3"
          w="48px"
          mt="1"
          ml={{ base: "0", sm: "auto" }}
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
      </Box>
    </Flex>
  );
}

function AIActivityRowSkeleton() {
  return (
    <Flex gap="3" py="2.5" px="3" borderRadius="md" bg="surface.overlay" border="1px solid" borderColor="surface.border">
      <Flex
        align="center"
        justify="center"
        w="7"
        h="7"
        borderRadius="md"
        bg="surface.border"
        flexShrink={0}
        mt="0.5"
        className="animate-pulse"
      />
      <Box flex="1" minW="0">
        <Box
          h="4"
          w="full"
          maxW="100%"
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
        <Box
          h="3"
          maxW="64px"
          mt="2"
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
      </Box>
    </Flex>
  );
}

export default function DashboardLoading() {
  return (
    <Box>
      <Box mb="6">
        <Box
          h="8"
          maxW="200px"
          bg="surface.overlay"
          borderRadius="md"
          className="animate-pulse"
        />
        <Box
          h="4"
          maxW="320px"
          mt="2"
          bg="surface.overlay"
          borderRadius="md"
          className="animate-pulse"
        />
      </Box>

      <Grid
        templateColumns={{
          base: "1fr",
          md: "repeat(2, 1fr)",
          xl: "repeat(4, 1fr)",
        }}
        gap="4"
        mb="8"
      >
        {[1, 2, 3, 4].map((i) => (
          <StatCardSkeleton key={i} />
        ))}
      </Grid>

      <Grid
        templateColumns={{
          base: "1fr",
          lg: "repeat(2, 1fr)",
        }}
        gap="6"
      >
        <Box
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="4">
            <Box w="4" h="4" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            <Box h="5" w="140px" bg="surface.overlay" borderRadius="md" className="animate-pulse" />
          </Flex>
          <Flex direction="column" gap="3">
            {[1, 2, 3, 4, 5].map((row) => (
              <RecentBookingRowSkeleton key={row} />
            ))}
          </Flex>
        </Box>

        <Box
          bg="surface.raised"
          border="1px solid"
          borderColor="surface.border"
          borderRadius="xl"
          p="5"
        >
          <Flex align="center" gap="2" mb="4">
            <Box w="4" h="4" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            <Box h="5" w="100px" bg="surface.overlay" borderRadius="md" className="animate-pulse" />
          </Flex>
          <Flex direction="column" gap="3">
            {[1, 2, 3, 4, 5].map((row) => (
              <AIActivityRowSkeleton key={row} />
            ))}
          </Flex>
        </Box>
      </Grid>
    </Box>
  );
}
