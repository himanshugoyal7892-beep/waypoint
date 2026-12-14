import { Text } from "@medusajs/ui";

/** Setup help shown when the plugin's settings are missing. */
export function NotConfigured({ missing }: { missing: string[] }) {
  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      <Text size="small" weight="plus">
        Waypoint isn't connected yet
      </Text>
      <Text size="small" className="text-ui-fg-subtle">
        Set these in the Medusa server's environment (or the plugin options in medusa-config.ts),
        then restart: {missing.join(", ")}.
      </Text>
    </div>
  );
}
