import { Badge } from "@/components/ui/badge";

interface Props {
  protocol: "SAML" | "OIDC";
}

export function ProtocolBadge({ protocol }: Props) {
  return (
    <Badge
      className={
        protocol === "SAML"
          ? "bg-blue-600 text-white"
          : "bg-purple-600 text-white"
      }
    >
      {protocol}
    </Badge>
  );
}
