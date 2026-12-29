"use client";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { JsonHighlight } from "@/components/JsonHighlight";

interface RawJsonToggleProps {
  title?: string;
  value: unknown;
}

export function RawJsonToggle({ title = "Raw JSON", value }: RawJsonToggleProps) {
  return (
    <Collapsible className="atomic-panel min-w-0" defaultOpen={false}>
      <CollapsibleTrigger className="atomic-disclosure w-full text-left">
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <JsonHighlight json={JSON.stringify(value, null, 2)} />
      </CollapsibleContent>
    </Collapsible>
  );
}
