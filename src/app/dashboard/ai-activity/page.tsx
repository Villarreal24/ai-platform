import { Box, Flex, Text } from "@chakra-ui/react";
import {
  BotMessageSquare,
  CalendarCheck,
  Bell,
  UserCheck,
  CreditCard,
  Workflow,
  Webhook,
  MessageCircle,
} from "lucide-react";
import { RelativeTime } from "@/components/ui/relative-time";
import { getAIEvents } from "@/shared/services/data-service";
import type { AIEventType } from "@/shared/types";

const eventConfig: Record<AIEventType, { icon: React.ElementType; color: string; label: string }> = {
  "booking.created": { icon: CalendarCheck, color: "var(--brand-400)", label: "Booking Created" },
  "booking.confirmed": { icon: CalendarCheck, color: "var(--success)", label: "Booking Confirmed" },
  "booking.reminder": { icon: Bell, color: "var(--warning)", label: "Reminder Sent" },
  "client.followup": { icon: UserCheck, color: "var(--brand-400)", label: "Client Follow-up" },
  "payment.processed": { icon: CreditCard, color: "var(--success)", label: "Payment Processed" },
  "workflow.triggered": { icon: Workflow, color: "var(--brand-400)", label: "Workflow Triggered" },
  "webhook.received": { icon: Webhook, color: "var(--text-secondary)", label: "Webhook Received" },
  "agent.response": { icon: MessageCircle, color: "var(--brand-400)", label: "Agent Response" },
};

export default async function AIActivityPage() {
  const events = await getAIEvents();

  return (
    <Box>
      <Flex align="center" justify="space-between" mb="6">
        <Box>
          <Text fontFamily="heading" fontSize="2xl" fontWeight="bold" color="text.primary">
            AI Activity
          </Text>
          <Text fontSize="sm" color="text.secondary" mt="1">
            Real-time feed of AI agent actions and workflow events
          </Text>
        </Box>
        <Flex
          align="center"
          gap="2"
          px="3"
          py="1.5"
          borderRadius="full"
          bg="brand.500/10"
          border="1px solid"
          borderColor="brand.500/20"
        >
          <Box w="2" h="2" borderRadius="full" bg="brand.400" />
          <Text fontSize="xs" fontWeight="medium" color="brand.400">
            Live
          </Text>
        </Flex>
      </Flex>

      {/* Timeline */}
      <Box
        bg="surface.raised"
        border="1px solid"
        borderColor="surface.border"
        borderRadius="xl"
        p="5"
      >
        <Flex direction="column" gap="1">
          {events.length === 0 ? (
            <Text color="text.muted" fontSize="sm" textAlign="center" py="6">
              No se tiene ningún registro.
            </Text>
          ) : (
            events.map((ev, i) => {
              const config = eventConfig[ev.type] ?? {
                icon: BotMessageSquare,
                color: "var(--text-secondary)",
                label: "Unknown AI event",
              };
              const Icon = config.icon;

              return (
                <Flex key={ev.id} gap="4" py="3" position="relative">
                  {/* Timeline line */}
                  {i < events.length - 1 && (
                    <Box
                      position="absolute"
                      left="18px"
                      top="46px"
                      bottom="-12px"
                      w="1px"
                      bg="surface.border"
                    />
                  )}

                {/* Icon */}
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
                >
                  <Icon size={16} color={config.color} />
                </Flex>

                {/* Content */}
                <Box flex="1" minW="0">
                  <Flex align="center" gap="2" mb="1">
                    <Flex
                      px="2"
                      py="0.5"
                      borderRadius="full"
                      bg="surface.overlay"
                      border="1px solid"
                      borderColor="surface.border"
                    >
                      <Text fontSize="xs" color="text.muted">
                        {config.label}
                      </Text>
                    </Flex>
                    <Text fontSize="xs" color="text.muted">
                      <RelativeTime timestamp={ev.timestamp} />
                    </Text>
                  </Flex>
                  <Text fontSize="sm" color="text.primary">
                    {ev.message}
                  </Text>
                  {ev.workflowId && (
                    <Text fontSize="xs" color="text.muted" mt="1" fontFamily="mono">
                      workflow: {ev.workflowId}
                    </Text>
                  )}
                </Box>
              </Flex>
            );
          })
          )}
        </Flex>
      </Box>
    </Box>
  );
}
