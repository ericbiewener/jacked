export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      combo_supersets: {
        Row: {
          entry_id: string;
          id: string;
          part_id: string;
          partner_ids: string[];
          rest_index: number | null;
          source_index: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          entry_id: string;
          id: string;
          part_id: string;
          partner_ids: string[];
          rest_index?: number | null;
          source_index: number;
          user_id: string;
        };
        Update: {
          entry_id?: string;
          id?: string;
          part_id?: string;
          partner_ids?: string[];
          rest_index?: number | null;
          source_index?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "combo_supersets_user_id_entry_id_fkey";
            columns: ["user_id", "entry_id"];
            isOneToOne: false;
            referencedRelation: "routine_entries";
            referencedColumns: ["user_id", "id"];
          },
          {
            foreignKeyName: "combo_supersets_user_id_part_id_fkey";
            columns: ["user_id", "part_id"];
            isOneToOne: false;
            referencedRelation: "routine_parts";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      completed_sets: {
        Row: {
          amount: number;
          completed_at: number;
          id: string;
          machine_id: string | null;
          occurrence_id: string;
          set_number: number;
          tracking: Database["public"]["Enums"]["measurement"];
          user_id: string;
          weight_kg: number;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          completed_at: number;
          id: string;
          machine_id?: string | null;
          occurrence_id: string;
          set_number: number;
          tracking: Database["public"]["Enums"]["measurement"];
          user_id: string;
          weight_kg: number;
        };
        Update: {
          amount?: number;
          completed_at?: number;
          id?: string;
          machine_id?: string | null;
          occurrence_id?: string;
          set_number?: number;
          tracking?: Database["public"]["Enums"]["measurement"];
          user_id?: string;
          weight_kg?: number;
        };
        Relationships: [
          {
            foreignKeyName: "completed_sets_user_id_machine_id_fkey";
            columns: ["user_id", "machine_id"];
            isOneToOne: false;
            referencedRelation: "exercise_machines";
            referencedColumns: ["user_id", "id"];
          },
          {
            foreignKeyName: "completed_sets_user_id_occurrence_id_fkey";
            columns: ["user_id", "occurrence_id"];
            isOneToOne: false;
            referencedRelation: "occurrences";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      exercise_machines: {
        Row: {
          archived: boolean;
          exercise_id: string;
          id: string;
          name: string;
          rank: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived?: boolean;
          exercise_id: string;
          id: string;
          name: string;
          rank: number;
          user_id: string;
        };
        Update: {
          archived?: boolean;
          exercise_id?: string;
          id?: string;
          name?: string;
          rank?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exercise_machines_user_id_exercise_id_fkey";
            columns: ["user_id", "exercise_id"];
            isOneToOne: false;
            referencedRelation: "exercises";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      exercises: {
        Row: {
          archived: boolean;
          demo_url: string;
          id: string;
          image_path: string;
          muscle_groups: number | null;
          name: string;
          notes: string;
          pt_weekdays: number | null;
          quick_added_at: number | null;
          rest_seconds: number | null;
          subtitle: string | null;
          tracking: Database["public"]["Enums"]["measurement"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived?: boolean;
          demo_url?: string;
          id: string;
          image_path?: string;
          muscle_groups?: number | null;
          name: string;
          notes?: string;
          pt_weekdays?: number | null;
          quick_added_at?: number | null;
          rest_seconds?: number | null;
          subtitle?: string | null;
          tracking: Database["public"]["Enums"]["measurement"];
          user_id: string;
        };
        Update: {
          archived?: boolean;
          demo_url?: string;
          id?: string;
          image_path?: string;
          muscle_groups?: number | null;
          name?: string;
          notes?: string;
          pt_weekdays?: number | null;
          quick_added_at?: number | null;
          rest_seconds?: number | null;
          subtitle?: string | null;
          tracking?: Database["public"]["Enums"]["measurement"];
          user_id?: string;
        };
        Relationships: [];
      };
      intervals: {
        Row: {
          ended_at: number | null;
          id: string;
          started_at: number;
          user_id: string;
          workout_id: string;
        };
        ComputedFields: never;
        Insert: {
          ended_at?: number | null;
          id: string;
          started_at: number;
          user_id: string;
          workout_id: string;
        };
        Update: {
          ended_at?: number | null;
          id?: string;
          started_at?: number;
          user_id?: string;
          workout_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "intervals_user_id_workout_id_fkey";
            columns: ["user_id", "workout_id"];
            isOneToOne: false;
            referencedRelation: "workouts";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      journal_versions: {
        Row: {
          revision: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          revision?: number;
          user_id: string;
        };
        Update: {
          revision?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      occurrences: {
        Row: {
          default_sets: number | null;
          exercise_id: string;
          id: string;
          rank: number;
          superset_id: string | null;
          superset_rest: boolean | null;
          user_id: string;
          workout_id: string;
        };
        ComputedFields: never;
        Insert: {
          default_sets?: number | null;
          exercise_id: string;
          id: string;
          rank: number;
          superset_id?: string | null;
          superset_rest?: boolean | null;
          user_id: string;
          workout_id: string;
        };
        Update: {
          default_sets?: number | null;
          exercise_id?: string;
          id?: string;
          rank?: number;
          superset_id?: string | null;
          superset_rest?: boolean | null;
          user_id?: string;
          workout_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "occurrences_user_id_exercise_id_fkey";
            columns: ["user_id", "exercise_id"];
            isOneToOne: false;
            referencedRelation: "exercises";
            referencedColumns: ["user_id", "id"];
          },
          {
            foreignKeyName: "occurrences_user_id_workout_id_fkey";
            columns: ["user_id", "workout_id"];
            isOneToOne: false;
            referencedRelation: "workouts";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      routine_entries: {
        Row: {
          default_sets: number | null;
          exercise_id: string;
          id: string;
          rank: number;
          routine_id: string;
          superset_id: string | null;
          superset_rest: boolean | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          default_sets?: number | null;
          exercise_id: string;
          id: string;
          rank: number;
          routine_id: string;
          superset_id?: string | null;
          superset_rest?: boolean | null;
          user_id: string;
        };
        Update: {
          default_sets?: number | null;
          exercise_id?: string;
          id?: string;
          rank?: number;
          routine_id?: string;
          superset_id?: string | null;
          superset_rest?: boolean | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_entries_user_id_exercise_id_fkey";
            columns: ["user_id", "exercise_id"];
            isOneToOne: false;
            referencedRelation: "exercises";
            referencedColumns: ["user_id", "id"];
          },
          {
            foreignKeyName: "routine_entries_user_id_routine_id_fkey";
            columns: ["user_id", "routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      routine_parts: {
        Row: {
          combo_id: string;
          id: string;
          rank: number;
          routine_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          combo_id: string;
          id: string;
          rank: number;
          routine_id: string;
          user_id: string;
        };
        Update: {
          combo_id?: string;
          id?: string;
          rank?: number;
          routine_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_parts_user_id_combo_id_fkey";
            columns: ["user_id", "combo_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["user_id", "id"];
          },
          {
            foreignKeyName: "routine_parts_user_id_routine_id_fkey";
            columns: ["user_id", "routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      routines: {
        Row: {
          id: string;
          is_combo: boolean;
          name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          is_combo?: boolean;
          name: string;
          user_id: string;
        };
        Update: {
          id?: string;
          is_combo?: boolean;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      schedule_days: {
        Row: {
          day: number;
          id: string;
          routine_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: number;
          id: string;
          routine_id: string;
          user_id: string;
        };
        Update: {
          day?: number;
          id?: string;
          routine_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_days_user_id_routine_id_fkey";
            columns: ["user_id", "routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
      settings: {
        Row: {
          id: string;
          keep_awake: boolean;
          rest_seconds: number;
          unit: Database["public"]["Enums"]["weight_unit"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          keep_awake: boolean;
          rest_seconds: number;
          unit: Database["public"]["Enums"]["weight_unit"];
          user_id: string;
        };
        Update: {
          id?: string;
          keep_awake?: boolean;
          rest_seconds?: number;
          unit?: Database["public"]["Enums"]["weight_unit"];
          user_id?: string;
        };
        Relationships: [];
      };
      workouts: {
        Row: {
          id: string;
          name: string;
          pt_date: string | null;
          routine_id: string | null;
          started_at: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          name: string;
          pt_date?: string | null;
          routine_id?: string | null;
          started_at: number;
          user_id: string;
        };
        Update: {
          id?: string;
          name?: string;
          pt_date?: string | null;
          routine_id?: string | null;
          started_at?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workouts_user_id_routine_id_fkey";
            columns: ["user_id", "routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["user_id", "id"];
          },
        ];
      };
    };
    Views: {
      workout_times: {
        Row: {
          duration_seconds: number | null;
          ended_at: number | null;
          workout_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      read_journal: { Args: Record<PropertyKey, never>; Returns: Json };
      write_journal: {
        Args: {
          changes: Json;
          expected_owner: string;
          expected_revision: number;
        };
        Returns: number;
      };
    };
    Enums: {
      measurement: "reps" | "timed";
      weight_unit: "lb" | "kg";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      measurement: ["reps", "timed"],
      weight_unit: ["lb", "kg"],
    },
  },
} as const;
