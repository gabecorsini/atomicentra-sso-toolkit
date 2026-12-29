"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trash2, Plus } from "lucide-react";

export interface Rule {
  id: string;
  attribute: string;
  operator: "equals" | "contains" | "startsWith" | "regex" | "exists";
  value: string;
}

interface Props {
  rules: Rule[];
  onChange: (rules: Rule[]) => void;
}

function newRule(): Rule {
  return {
    id: crypto.randomUUID(),
    attribute: "",
    operator: "equals",
    value: "",
  };
}

export function RuleEditor({ rules, onChange }: Props) {
  const addRule = () => onChange([...rules, newRule()]);

  const updateRule = (id: string, patch: Partial<Rule>) => {
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    onChange(rules.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-3">
      {rules.map((rule) => (
        <div key={rule.id} className="flex gap-2 items-end">
          <div className="flex-1">
            <Label className="text-xs">Attribute</Label>
            <Input
              placeholder="e.g. email"
              value={rule.attribute}
              onChange={(e) => updateRule(rule.id, { attribute: e.target.value })}
            />
          </div>
          <div className="w-36">
            <Label className="text-xs">Operator</Label>
            <Select
              value={rule.operator}
              onValueChange={(v) =>
                updateRule(rule.id, { operator: v as Rule["operator"] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="equals">equals</SelectItem>
                <SelectItem value="contains">contains</SelectItem>
                <SelectItem value="startsWith">startsWith</SelectItem>
                <SelectItem value="regex">regex</SelectItem>
                <SelectItem value="exists">exists</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1">
            <Label className="text-xs">Expected value</Label>
            <Input
              placeholder="value"
              value={rule.value}
              disabled={rule.operator === "exists"}
              onChange={(e) => updateRule(rule.id, { value: e.target.value })}
            />
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => removeRule(rule.id)}
            className="text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={addRule}>
        <Plus className="w-4 h-4 mr-2" />
        Add rule
      </Button>
    </div>
  );
}
