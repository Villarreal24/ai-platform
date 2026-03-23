"use client";

import { Box, Flex } from "@chakra-ui/react";
import { Sidebar } from "./sidebar";
import { TopBar } from "./topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Flex minH="100vh">
      <Sidebar />
      <Box ml="240px" flex="1" minH="100vh" bg="surface.base">
        <TopBar />
        <Box as="main" p="6" maxW="1400px">
          {children}
        </Box>
      </Box>
    </Flex>
  );
}
