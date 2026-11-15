import { ServiceCatalogClient } from "@/components/services/service-catalog-client";
import { getServices, getWorkspaceSettings } from "@/shared/services/data-service";

export const dynamic = "force-dynamic";

export default async function ServicesPage(): Promise<React.ReactElement> {
  const [servicesResult, settingsResult] = await Promise.all([
    getServices(true),
    getWorkspaceSettings(),
  ]);

  return (
    <ServiceCatalogClient
      initialServices={servicesResult.services}
      defaultCurrency={settingsResult.workspace?.currency ?? "MXN"}
      userRole={settingsResult.workspace?.role ?? "member"}
      workspaceErrorCode={settingsResult.errorCode}
      catalogErrorCode={servicesResult.errorCode}
    />
  );
}
