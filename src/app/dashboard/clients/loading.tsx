import { Box, Flex, Grid } from "@chakra-ui/react";

function ClientCardSkeleton() {
  return (
    <Box
      bg="surface.raised"
      border="1px solid"
      borderColor="surface.border"
      borderRadius="xl"
      p="5"
    >
      <Flex justify="space-between" align="start" mb="3" gap="3" flexWrap="wrap">
        <Box flex="1" minW="0">
          <Box
            h="5"
            maxW="200px"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
          <Flex align="center" gap="1.5" mt="2">
            <Box w="3" h="3" bg="surface.border" borderRadius="sm" flexShrink={0} className="animate-pulse" />
            <Box h="3" flex="1" maxW="220px" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
          </Flex>
          <Flex align="center" gap="1.5" mt="2">
            <Box w="3" h="3" bg="surface.border" borderRadius="sm" flexShrink={0} className="animate-pulse" />
            <Box h="3" flex="1" maxW="160px" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
          </Flex>
        </Box>
        <Flex
          align="center"
          justify="center"
          w="10"
          h="10"
          borderRadius="full"
          bg="surface.overlay"
          flexShrink={0}
          className="animate-pulse"
        />
      </Flex>

      <Flex
        mt="3"
        pt="3"
        borderTop="1px solid"
        borderColor="surface.border"
        justify="space-between"
        align={{ base: "stretch", sm: "center" }}
        gap="3"
        flexDirection={{ base: "column", sm: "row" }}
        flexWrap="wrap"
      >
        <Flex gap="3" flexWrap="wrap">
          {[1, 2, 3].map((col) => (
            <Box key={col}>
              <Box h="3" w="14" bg="surface.border" borderRadius="sm" mb="1" className="animate-pulse" />
              <Box h="4" w="12" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            </Box>
          ))}
        </Flex>
        <Flex gap="1.5" flexWrap="wrap">
          <Box h="6" w="16" bg="surface.overlay" borderRadius="full" className="animate-pulse" />
          <Box h="6" w="20" bg="surface.overlay" borderRadius="full" className="animate-pulse" />
        </Flex>
      </Flex>
    </Box>
  );
}

export default function ClientsLoading() {
  return (
    <Box>
      <Flex
        align={{ base: "flex-start", md: "center" }}
        justify="space-between"
        mb="6"
        gap="4"
        flexWrap="wrap"
      >
        <Box flex="1" minW={{ base: "full", md: "200px" }}>
          <Box
            h="8"
            maxW="160px"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
          <Box
            h="4"
            maxW="260px"
            mt="2"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
        </Box>
        <Box
          h="10"
          w={{ base: "full", sm: "140px" }}
          maxW="100%"
          bg="surface.overlay"
          borderRadius="md"
          className="animate-pulse"
        />
      </Flex>

      <Grid
        templateColumns={{
          base: "1fr",
          md: "repeat(2, 1fr)",
        }}
        gap="4"
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <ClientCardSkeleton key={i} />
        ))}
      </Grid>
    </Box>
  );
}
