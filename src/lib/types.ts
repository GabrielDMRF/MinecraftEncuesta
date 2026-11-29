export type PollOption = {
  title: string;
  description: string;
  difficulty: string;
};

export type Poll = {
  id: string;
  status: "active" | "completed" | "closed";
  option_a: PollOption;
  option_b: PollOption;
  target_player: string | null;
  ends_at: string;
  started_at: string;
  completed_at: string | null;
  winner: "A" | "B" | null;
  tie_break: boolean;
  double_event: boolean;
  votes_a: number;
  votes_b: number;
};

export type EventRecord = {
  id: string;
  option_a: PollOption;
  option_b: PollOption;
  winner: "A" | "B";
  target_player: string | null;
  completed_at: string;
  double_event: boolean;
  tie_break: boolean;
};

export type PollStatusResponse = {
  poll: Poll | null;
  chaos: number;
  history: EventRecord[];
};

export type PollRow = Omit<Poll, "votes_a" | "votes_b">;

export type Database = {
  public: {
    Tables: {
      polls: {
        Row: PollRow;
        Insert: Omit<PollRow, "id" | "started_at" | "completed_at" | "winner" | "tie_break" | "double_event"> & Partial<Pick<PollRow, "id" | "started_at" | "completed_at" | "winner" | "tie_break" | "double_event">>;
        Update: Partial<PollRow>;
        Relationships: [];
      };
      votes: {
        Row: { id: string; poll_id: string; voter_id: string; option: "A" | "B"; created_at: string };
        Insert: { id?: string; poll_id: string; voter_id: string; option: "A" | "B"; created_at?: string };
        Update: Partial<{ poll_id: string; voter_id: string; option: "A" | "B" }>;
        Relationships: [];
      };
      chaos_meter: {
        Row: { id: number; value: number };
        Insert: { id?: number; value?: number };
        Update: Partial<{ value: number }>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      start_poll: {
        Args: { p_option_a: PollOption; p_option_b: PollOption; p_duration_seconds: number; p_target_player?: string | null };
        Returns: PollRow;
      };
      cast_poll_vote: {
        Args: { p_poll_id: string; p_voter_id: string; p_option: "A" | "B" };
        Returns: Database["public"]["Tables"]["votes"]["Row"];
      };
      resolve_poll: { Args: { p_poll_id: string }; Returns: PollRow };
      reset_poll_dashboard: { Args: Record<string, never>; Returns: boolean };
    };
    Enums: { poll_status: "active" | "completed" | "closed"; poll_option_key: "A" | "B" };
    CompositeTypes: Record<string, never>;
  };
};
