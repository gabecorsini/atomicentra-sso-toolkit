import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle } from "lucide-react";

interface Props {
  result: "PASS" | "FAIL";
}

export function TestResultBadge({ result }: Props) {
  return (
    <Badge
      className={
        result === "PASS"
          ? "bg-green-600 text-white flex items-center gap-1"
          : "bg-red-600 text-white flex items-center gap-1"
      }
    >
      {result === "PASS" ? (
        <CheckCircle className="w-3 h-3" />
      ) : (
        <XCircle className="w-3 h-3" />
      )}
      {result}
    </Badge>
  );
}
