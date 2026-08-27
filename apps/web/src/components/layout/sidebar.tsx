"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  CreditCard,
  BotMessageSquare,
  Settings,
  Sparkles,
} from "lucide-react";
import { Box, Flex, Text } from "@chakra-ui/react";

const navItems = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Bookings", href: "/dashboard/bookings", icon: CalendarCheck },
  { label: "Clients", href: "/dashboard/clients", icon: Users },
// { label: "Payments", href: "/dashboard/payments", icon: CreditCard },
  {
    label: "AI Activity",
    href: "/dashboard/ai-activity",
    icon: BotMessageSquare,
  },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <Box
      as="nav"
      w="240px"
      minH="100vh"
      bg="surface.raised"
      borderRight="1px solid"
      borderColor="surface.border"
      py="6"
      px="3"
      position="fixed"
      top="0"
      left="0"
      zIndex="40"
      display="flex"
      flexDirection="column"
    >
      {/* Brand */}
      <Flex align="center" gap="2" px="3" mb="8">
        <Flex
          align="center"
          justify="center"
          w="8"
          h="8"
          borderRadius="lg"
          bg="brand.500"
        >
          <Sparkles size={18} color="white" />
        </Flex>
        <Text
          fontFamily="heading"
          fontWeight="bold"
          fontSize="lg"
          color="text.primary"
        >
          NexusAI
        </Text>
      </Flex>

      {/* Navigation */}
      <Flex direction="column" gap="1" flex="1">
        {navItems.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);
          const Icon = item.icon;

          return (
            <Link key={item.href} href={item.href}>
              <Flex
                align="center"
                gap="3"
                px="3"
                py="2.5"
                borderRadius="md"
                fontSize="sm"
                fontWeight={isActive ? "semibold" : "normal"}
                color={isActive ? "text.primary" : "text.secondary"}
                bg={isActive ? "surface.overlay" : "transparent"}
                _hover={{
                  bg: isActive ? "surface.overlay" : "surface.borderSubtle",
                  color: "text.primary",
                }}
                transition="all 0.15s ease"
                cursor="pointer"
              >
                <Icon size={18} />
                <Text>{item.label}</Text>
              </Flex>
            </Link>
          );
        })}
      </Flex>

      {/* Footer */}
      <Box px="3" pt="4" borderTop="1px solid" borderColor="surface.border">
        <Text fontSize="xs" color="text.muted">
          NexusAI v0.1.0
        </Text>
      </Box>
    </Box>
  );
}
