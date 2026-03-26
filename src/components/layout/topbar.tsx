"use client";

import { Bell, Search } from "lucide-react";
import { Box, Flex, Text, Input } from "@chakra-ui/react";

export function TopBar() {
  return (
    <Flex
      as="header"
      h="16"
      align="center"
      justify="space-between"
      px="6"
      bg="surface.raised"
      borderBottom="1px solid"
      borderColor="surface.border"
      position="sticky"
      top="0"
      zIndex="30"
    >
      {/* Search */}
      {/* <Flex
        align="center"
        gap="2"
        bg="surface.overlay"
        borderRadius="md"
        px="3"
        py="2"
        w="320px"
        border="1px solid"
        borderColor="surface.border"
      >
        <Search size={16} color="var(--text-muted)" />
        <Input
          placeholder="Search clients, bookings..."
          variant="flushed"
          fontSize="sm"
          color="text.primary"
          _placeholder={{ color: "text.muted" }}
        />
      </Flex> */}

      {/* Right side */}
      <Flex align="center" gap="4" ml="auto">
        {/* Demo badge */}
        <Box
          px="2.5"
          py="1"
          borderRadius="full"
          bg="brand.500/15"
          border="1px solid"
          borderColor="brand.500/30"
        >
          <Text fontSize="xs" fontWeight="medium" color="brand.400">
            Demo Mode
          </Text>
        </Box>

        {/* Notifications */}
        <Flex
          align="center"
          justify="center"
          w="9"
          h="9"
          borderRadius="md"
          bg="surface.overlay"
          border="1px solid"
          borderColor="surface.border"
          cursor="pointer"
          position="relative"
          _hover={{ bg: "surface.border" }}
          transition="all 0.15s ease"
        >
          <Bell size={18} color="var(--text-secondary)" />
          {/* Notification dot */}
          <Box
            position="absolute"
            top="1.5"
            right="1.5"
            w="2"
            h="2"
            borderRadius="full"
            bg="brand.400"
          />
        </Flex>

        {/* Avatar */}
        <Flex
          align="center"
          justify="center"
          w="9"
          h="9"
          borderRadius="full"
          bg="brand.600"
          cursor="pointer"
        >
          <Text fontSize="sm" fontWeight="semibold" color="white">
            AV
          </Text>
        </Flex>
      </Flex>
    </Flex>
  );
}
