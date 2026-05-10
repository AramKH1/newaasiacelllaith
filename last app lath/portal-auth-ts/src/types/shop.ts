export type ShopStatus = "online" | "issue" | "maintenance" | "degraded" | "offline";

export type ShopRecord = {
  id: string;
  code?: string | null;
  name: string;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  phone?: string | null;
  current_status: ShopStatus;
  services: string[];
  opening_hours: Record<string, unknown>;
  notes?: string | null;
  updated_at?: string | null;
};

export type ShopStatusLog = {
  id: number;
  shop_id: string;
  old_status: ShopStatus | null;
  new_status: ShopStatus;
  reason?: string | null;
  created_at: string;
  changed_by?: string | null;
};
