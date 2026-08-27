import { Box, Flex } from "@chakra-ui/react";

export default function BookingsLoading() {
  return (
    <Box>
      <Flex align="center" justify="space-between" mb="6">
        <Box>
          <Box
            h="8"
            maxW="200px"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
          <Box
            h="4"
            maxW="280px"
            mt="2"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
        </Box>
        <Box
          h="10"
          w="120px"
          bg="surface.overlay"
          borderRadius="md"
          className="animate-pulse"
        />
      </Flex>

      <Box
        bg="surface.raised"
        border="1px solid"
        borderColor="surface.border"
        borderRadius="xl"
        overflow="hidden"
      >
        <Flex px="5" py="3" bg="surface.overlay" borderBottom="1px solid" borderColor="surface.border" gap="4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Box key={i} flex={i === 5 ? "0.5" : i === 4 ? "0.8" : i === 3 ? "1" : "1.5"}>
              <Box h="3" bg="surface.border" borderRadius="sm" className="animate-pulse" />
            </Box>
          ))}
        </Flex>
        {[1, 2, 3, 4, 5].map((row) => (
          <Flex
            key={row}
            px="5"
            py="3.5"
            gap="4"
            borderBottom="1px solid"
            borderColor="surface.border"
            align="center"
          >
            <Box flex="1.5" h="4" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            <Box flex="1.5" h="4" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            <Box flex="1" h="8" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
            <Box flex="0.8" h="6" w="72px" bg="surface.overlay" borderRadius="full" className="animate-pulse" />
            <Box flex="0.5" h="4" w="4" mx="auto" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
          </Flex>
        ))}
      </Box>
    </Box>
  );
}
