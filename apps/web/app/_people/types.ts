export type Person = {
  id: string;
  name: string;
  initials: string;
  color: string;
  email: string;
  frequency: Record<string, number>;
  slots: string[];
  teams: string[];
  blackouts: string[];
  active: boolean;
};
