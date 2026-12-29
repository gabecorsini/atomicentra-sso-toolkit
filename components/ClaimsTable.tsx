"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Claim {
  key: string;
  value: string;
}

interface Props {
  claims: Claim[];
  title?: string;
}

export function ClaimsTable({ claims, title }: Props) {
  return (
    <div>
      {title && <h3 className="text-sm font-semibold mb-2 text-muted-foreground">{title}</h3>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-1/3">Claim</TableHead>
            <TableHead>Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {claims.length === 0 ? (
            <TableRow>
              <TableCell colSpan={2} className="text-center text-muted-foreground">
                No claims
              </TableCell>
            </TableRow>
          ) : (
            claims.map((c, i) => (
              <TableRow key={i}>
                <TableCell className="font-mono text-xs">{c.key}</TableCell>
                <TableCell className="font-mono text-xs break-all">{c.value}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
