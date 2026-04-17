import { Box, Flex } from "@chakra-ui/react";

function TimelineRowSkeleton({ showLine }: { showLine: boolean }) {
  return (
    <Flex gap="4" py="3" position="relative">
      {showLine && (
        <Box
          position="absolute"
          left="18px"
          top="46px"
          bottom="-12px"
          w="1px"
          bg="surface.border"
        />
      )}

      <Flex
        align="center"
        justify="center"
        w="9"
        h="9"
        borderRadius="lg"
        bg="surface.overlay"
        border="1px solid"
        borderColor="surface.border"
        flexShrink={0}
        zIndex="1"
        className="animate-pulse"
      />

      <Box flex="1" minW="0">
        <Flex align="center" gap="2" mb="1" flexWrap="wrap">
          <Box
            h="6"
            w={{ base: "min(100%, 140px)", sm: "140px" }}
            maxW="100%"
            bg="surface.overlay"
            borderRadius="full"
            className="animate-pulse"
          />
          <Box h="3" w="16" bg="surface.overlay" borderRadius="sm" className="animate-pulse" />
        </Flex>
        <Box
          h="4"
          w="full"
          maxW="100%"
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
        <Box
          h="4"
          w={{ base: "90%", md: "75%" }}
          maxW="480px"
          mt="2"
          bg="surface.overlay"
          borderRadius="sm"
          className="animate-pulse"
        />
      </Box>
    </Flex>
  );
}

export default function AIActivityLoading() {
  return (
    <Box>
      <Flex
        align={{ base: "flex-start", sm: "center" }}
        justify="space-between"
        mb="6"
        gap="4"
        flexWrap="wrap"
      >
        <Box flex="1" minW={{ base: "full", sm: "200px" }}>
          <Box
            h="8"
            maxW="180px"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
          <Box
            h="4"
            maxW="min(100%, 340px)"
            mt="2"
            bg="surface.overlay"
            borderRadius="md"
            className="animate-pulse"
          />
        </Box>
        <Flex
          align="center"
          gap="2"
          px="3"
          py="1.5"
          borderRadius="full"
          bg="surface.overlay"
          border="1px solid"
          borderColor="surface.border"
          flexShrink={0}
          className="animate-pulse"
        >
          <Box w="2" h="2" borderRadius="full" bg="surface.border" />
          <Box h="3" w="8" bg="surface.border" borderRadius="sm" />
        </Flex>
      </Flex>

      <Box
        bg="surface.raised"
        border="1px solid"
        borderColor="surface.border"
        borderRadius="xl"
        p="5"
      >
        <Flex direction="column" gap="1">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <TimelineRowSkeleton key={i} showLine={i < 7} />
          ))}
        </Flex>
      </Box>
    </Box>
  );
}
