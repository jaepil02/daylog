// Supabase 생성 타입 — MCP generate_typescript_types 산출(프로젝트 xedtonibrcuihfjzdrfw).
// 스키마 변경 시 재생성한다. 도메인 타입(camelCase)은 @/lib/types, 매핑은 @/lib/data/mappers.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_summaries: {
        Row: {
          content: Json
          created_at: string
          edited_content: string | null
          generated_at: string
          id: string
          model: string
          period_end: string
          period_start: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: Json
          created_at?: string
          edited_content?: string | null
          generated_at?: string
          id?: string
          model: string
          period_end: string
          period_start: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: Json
          created_at?: string
          edited_content?: string | null
          generated_at?: string
          id?: string
          model?: string
          period_end?: string
          period_start?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_logs: {
        Row: {
          created_at: string
          id: string
          kind: string
          tokens: number | null
          used_on: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          tokens?: number | null
          used_on: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          tokens?: number | null
          used_on?: string
          user_id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          base_work_minutes: number
          break_minutes: number
          checkin_window_end: string
          checkin_window_start: string
          grade_a_min: number
          grade_b_min: number
          grade_c_min: number
          id: number
          max_entries_per_slot: number
          updated_at: string
        }
        Insert: {
          base_work_minutes?: number
          break_minutes?: number
          checkin_window_end?: string
          checkin_window_start?: string
          grade_a_min?: number
          grade_b_min?: number
          grade_c_min?: number
          id: number
          max_entries_per_slot?: number
          updated_at?: string
        }
        Update: {
          base_work_minutes?: number
          break_minutes?: number
          checkin_window_end?: string
          checkin_window_start?: string
          grade_a_min?: number
          grade_b_min?: number
          grade_c_min?: number
          id?: number
          max_entries_per_slot?: number
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          archived_at: string | null
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          productivity_weight: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          color: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          productivity_weight?: number
          sort_order: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          productivity_weight?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      daily_work_schedules: {
        Row: {
          created_at: string
          end_time: string
          start_time: string
          updated_at: string
          user_id: string
          work_date: string
        }
        Insert: {
          created_at?: string
          end_time: string
          start_time: string
          updated_at?: string
          user_id: string
          work_date: string
        }
        Update: {
          created_at?: string
          end_time?: string
          start_time?: string
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Relationships: []
      }
      holidays: {
        Row: {
          created_at: string
          holiday_date: string
          name: string
          source: Database["public"]["Enums"]["holiday_source"]
        }
        Insert: {
          created_at?: string
          holiday_date: string
          name: string
          source: Database["public"]["Enums"]["holiday_source"]
        }
        Update: {
          created_at?: string
          holiday_date?: string
          name?: string
          source?: Database["public"]["Enums"]["holiday_source"]
        }
        Relationships: []
      }
      leaves: {
        Row: {
          created_at: string
          id: string
          leave_date: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          memo: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          leave_date: string
          leave_type: Database["public"]["Enums"]["leave_type"]
          memo?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          leave_date?: string
          leave_type?: Database["public"]["Enums"]["leave_type"]
          memo?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mail_logs: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          kind: Database["public"]["Enums"]["mail_kind"]
          recipient: string
          sent_on: string
          success: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          kind: Database["public"]["Enums"]["mail_kind"]
          recipient: string
          sent_on: string
          success: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["mail_kind"]
          recipient?: string
          sent_on?: string
          success?: boolean
          user_id?: string
        }
        Relationships: []
      }
      mail_settings: {
        Row: {
          created_at: string
          daily_report_enabled: boolean
          receive_enabled: boolean
          reminder_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          daily_report_enabled?: boolean
          receive_enabled?: boolean
          reminder_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_report_enabled?: boolean
          receive_enabled?: boolean
          reminder_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          created_at: string
          enabled: boolean
          exclude_weekends: boolean
          exclusions: Json
          interval_minutes: number
          snooze_minutes: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          exclude_weekends?: boolean
          exclusions?: Json
          interval_minutes?: number
          snooze_minutes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          exclude_weekends?: boolean
          exclusions?: Json
          interval_minutes?: number
          snooze_minutes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string | null
          body: string | null
          created_at: string
          dedupe_key: string | null
          id: string
          item_count: number
          kind: string
          link_path: string
          read_at: string | null
          snooze_until: string | null
          task_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          item_count?: number
          kind: string
          link_path: string
          read_at?: string | null
          snooze_until?: string | null
          task_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          item_count?: number
          kind?: string
          link_path?: string
          read_at?: string | null
          snooze_until?: string | null
          task_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_task_fk"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          disclosure_ack_at: string | null
          display_name: string
          email: string
          id: string
          is_admin: boolean
          onboarded_at: string | null
          timezone: string
          updated_at: string
          work_end: string
          work_start: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          disclosure_ack_at?: string | null
          display_name: string
          email: string
          id: string
          is_admin?: boolean
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          work_end?: string
          work_start?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          disclosure_ack_at?: string | null
          display_name?: string
          email?: string
          id?: string
          is_admin?: boolean
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          work_end?: string
          work_start?: string
        }
        Relationships: []
      }
      task_activities: {
        Row: {
          actor_id: string | null
          created_at: string
          from_value: string | null
          id: string
          kind: Database["public"]["Enums"]["task_activity_kind"]
          task_id: string
          to_value: string | null
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_value?: string | null
          id?: string
          kind: Database["public"]["Enums"]["task_activity_kind"]
          task_id: string
          to_value?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_value?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["task_activity_kind"]
          task_id?: string
          to_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_activities_task_fk"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number
          id: string
          mime_type: string
          storage_path: string
          task_id: string
          uploader_id: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          storage_path: string
          task_id: string
          uploader_id?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          storage_path?: string
          task_id?: string
          uploader_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_task_fk"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string | null
          content: string
          created_at: string
          id: string
          issue_id: string | null
          task_id: string
        }
        Insert: {
          author_id?: string | null
          content: string
          created_at?: string
          id?: string
          issue_id?: string | null
          task_id: string
        }
        Update: {
          author_id?: string | null
          content?: string
          created_at?: string
          id?: string
          issue_id?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_issue_fk"
            columns: ["task_id", "issue_id"]
            isOneToOne: false
            referencedRelation: "task_issues"
            referencedColumns: ["task_id", "id"]
          },
          {
            foreignKeyName: "task_comments_task_fk"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_issues: {
        Row: {
          content: string
          created_at: string
          id: string
          promoted_task_id: string | null
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["issue_status"]
          task_id: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          promoted_task_id?: string | null
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["issue_status"]
          task_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          promoted_task_id?: string | null
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["issue_status"]
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_issues_promoted_task_fk"
            columns: ["promoted_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_issues_task_fk"
            columns: ["user_id", "task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          difficulty: number
          due_date: string | null
          estimated_minutes: number | null
          id: string
          parent_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          sort_key: number
          start_date: string | null
          status: Database["public"]["Enums"]["task_status"]
          team_id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty?: number
          due_date?: string | null
          estimated_minutes?: number | null
          id?: string
          parent_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          sort_key: number
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          team_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty?: number
          due_date?: string | null
          estimated_minutes?: number | null
          id?: string
          parent_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          sort_key?: number
          start_date?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          team_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_parent_fk"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_team_fk"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_access_logs: {
        Row: {
          accessed_at: string
          id: string
          scope: Database["public"]["Enums"]["access_scope"]
          target_user_id: string
          team_id: string | null
          viewer_id: string
        }
        Insert: {
          accessed_at?: string
          id?: string
          scope: Database["public"]["Enums"]["access_scope"]
          target_user_id: string
          team_id?: string | null
          viewer_id: string
        }
        Update: {
          accessed_at?: string
          id?: string
          scope?: Database["public"]["Enums"]["access_scope"]
          target_user_id?: string
          team_id?: string | null
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_access_logs_team_fk"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          joined_at: string
          role: Database["public"]["Enums"]["user_role"]
          team_id: string
          user_id: string
        }
        Insert: {
          joined_at?: string
          role?: Database["public"]["Enums"]["user_role"]
          team_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: Database["public"]["Enums"]["user_role"]
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_fk"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      work_log_entries: {
        Row: {
          category_id: string
          created_at: string
          id: string
          memo: string | null
          sort_order: number
          task_id: string | null
          updated_at: string
          user_id: string
          work_log_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          memo?: string | null
          sort_order?: number
          task_id?: string | null
          updated_at?: string
          user_id: string
          work_log_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          memo?: string | null
          sort_order?: number
          task_id?: string | null
          updated_at?: string
          user_id?: string
          work_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_log_entries_category_fk"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_log_entries_task_fk"
            columns: ["user_id", "task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["user_id", "id"]
          },
          {
            foreignKeyName: "work_log_entries_work_log_fk"
            columns: ["user_id", "work_log_id"]
            isOneToOne: false
            referencedRelation: "work_logs"
            referencedColumns: ["user_id", "id"]
          },
        ]
      }
      work_logs: {
        Row: {
          created_at: string
          id: string
          logged_at: string
          skipped: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          logged_at: string
          skipped?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          logged_at?: string
          skipped?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_subtask: {
        Args: { p_parent_id: string; p_title: string; p_user_id?: string }
        Returns: string
      }
      calc_efficiency: {
        Args: { p_from: string; p_to: string }
        Returns: {
          concurrency: number
          day: string
          due_rate: number
          estimate_rate: number
          focus_rate: number
          grade: Database["public"]["Enums"]["efficiency_grade"]
          log_rate: number
          logged_slots: number
          occupied_minutes: number
          plan_rate: number
          score: number
          skipped_slots: number
          throughput_rate: number
          total_slots: number
        }[]
      }
      claim_ai_usage: {
        Args: { p_kind: string; p_tokens?: number }
        Returns: number
      }
      claim_mail_send: {
        Args: { p_kind: Database["public"]["Enums"]["mail_kind"] }
        Returns: boolean
      }
      complete_onboarding: {
        Args: {
          p_disclosure_ack: boolean
          p_display_name: string
          p_timezone: string
          p_work_end: string
          p_work_start: string
        }
        Returns: undefined
      }
      copy_previous_slot: { Args: { p_logged_at: string }; Returns: string }
      dashboard_today: {
        Args: never
        Returns: {
          concurrency: number
          entry_count: number
          log_rate: number
          logged_slots: number
          next_due_date: string
          occupied_minutes: number
          open_task_count: number
          overdue_task_count: number
          top_category_id: string
          total_slots: number
        }[]
      }
      delete_leave: { Args: { p_from: string; p_to: string }; Returns: number }
      handover_user: { Args: { p_from: string; p_to: string }; Returns: Json }
      member_summary: {
        Args: {
          p_from: string
          p_scope?: Database["public"]["Enums"]["access_scope"]
          p_to: string
          p_user_id: string
        }
        Returns: Json
      }
      member_task_entries: {
        Args: { p_from?: string; p_task_id: string; p_to?: string }
        Returns: {
          category_id: string
          category_name: string
          color: string
          day: string
          engaged_minutes: number
          logged_at: string
        }[]
      }
      move_task: {
        Args: {
          p_id: string
          p_to_index: number
          p_to_status: Database["public"]["Enums"]["task_status"]
        }
        Returns: undefined
      }
      my_access_history: {
        Args: never
        Returns: {
          accessed_at: string
          scope: Database["public"]["Enums"]["access_scope"]
          team_name: string
          viewer_name: string
        }[]
      }
      promote_issue_to_task: { Args: { p_issue_id: string }; Returns: string }
      reassign_task: {
        Args: { p_new_user_id: string; p_task_id: string }
        Returns: undefined
      }
      set_daily_schedule: {
        Args: { p_end_time?: string; p_start_time: string; p_work_date: string }
        Returns: undefined
      }
      set_leave: {
        Args: {
          p_from: string
          p_memo: string
          p_to: string
          p_type: Database["public"]["Enums"]["leave_type"]
        }
        Returns: number
      }
      set_task_dates: {
        Args: { p_due: string; p_id: string; p_start: string }
        Returns: undefined
      }
      stats_category_minutes: {
        Args: { p_from: string; p_to: string }
        Returns: {
          category_id: string
          category_name: string
          color: string
          occupied_minutes: number
          total_minutes: number
        }[]
      }
      stats_task_minutes: {
        Args: { p_from?: string; p_task_id?: string; p_to?: string }
        Returns: {
          allocated_minutes: number
          task_id: string
          title: string
          total_minutes: number
        }[]
      }
      team_overview: {
        Args: { p_team_id: string; p_from?: string; p_to?: string }
        Returns: {
          avatar_url: string
          display_name: string
          grade: Database["public"]["Enums"]["efficiency_grade"]
          log_rate: number
          logged_slots: number
          on_leave_today: boolean
          open_issue_count: number
          open_task_count: number
          overdue_task_count: number
          score: number
          total_slots: number
          user_id: string
        }[]
      }
      upsert_work_log: {
        Args: { p_entries: Json; p_logged_at: string; p_skipped: boolean }
        Returns: string
      }
      wbs_tree: {
        Args: { p_root_id?: string }
        Returns: {
          depth: number
          id: string
          parent_id: string
          sort_path: number[]
          status: Database["public"]["Enums"]["task_status"]
          title: string
          user_id: string
          wbs_code: string
        }[]
      }
      week_grid: {
        Args: { p_from: string; p_to: string }
        Returns: {
          day: string
          entries: Json
          entry_count: number
          logged_at: string
          skipped: boolean
          slot_min: number
        }[]
      }
    }
    Enums: {
      access_scope:
        | "TEAM_OVERVIEW"
        | "MEMBER_DETAIL"
        | "EFFICIENCY"
        | "LEAVE"
        | "SCHEDULE"
      efficiency_grade: "A" | "B" | "C" | "D"
      holiday_source: "API" | "COMPANY" | "MANUAL"
      issue_status: "OPEN" | "RESOLVED"
      leave_type: "FULL" | "HALF_AM" | "HALF_PM"
      mail_kind: "DAILY_REPORT" | "ON_DEMAND" | "REMINDER"
      task_activity_kind:
        | "CREATED"
        | "STATUS_CHANGED"
        | "ASSIGNED"
        | "DUE_DATE_CHANGED"
        | "ESTIMATE_CHANGED"
        | "DIFFICULTY_CHANGED"
        | "ISSUE_REPORTED"
        | "ISSUE_RESOLVED"
        | "PROMOTED_FROM_ISSUE"
      task_priority: "LOW" | "MEDIUM" | "HIGH"
      task_status: "BACKLOG" | "TODO" | "IN_PROGRESS" | "DONE"
      user_role: "LEADER" | "MEMBER"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      access_scope: [
        "TEAM_OVERVIEW",
        "MEMBER_DETAIL",
        "EFFICIENCY",
        "LEAVE",
        "SCHEDULE",
      ],
      efficiency_grade: ["A", "B", "C", "D"],
      holiday_source: ["API", "COMPANY", "MANUAL"],
      issue_status: ["OPEN", "RESOLVED"],
      leave_type: ["FULL", "HALF_AM", "HALF_PM"],
      mail_kind: ["DAILY_REPORT", "ON_DEMAND", "REMINDER"],
      task_activity_kind: [
        "CREATED",
        "STATUS_CHANGED",
        "ASSIGNED",
        "DUE_DATE_CHANGED",
        "ESTIMATE_CHANGED",
        "DIFFICULTY_CHANGED",
        "ISSUE_REPORTED",
        "ISSUE_RESOLVED",
        "PROMOTED_FROM_ISSUE",
      ],
      task_priority: ["LOW", "MEDIUM", "HIGH"],
      task_status: ["BACKLOG", "TODO", "IN_PROGRESS", "DONE"],
      user_role: ["LEADER", "MEMBER"],
    },
  },
} as const
