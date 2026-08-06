// Supabase 생성 타입 — MCP generate_typescript_types 산출(프로젝트 xedtonibrcuihfjzdrfw).
// 스키마 변경 시 재생성한다. 도메인 타입(camelCase)은 @/lib/types, 매핑은 @/lib/data/mappers.
// 2026-08-02 재생성(2차) — 산출물 버전관리 도입(0740~0770·1010): documents·document_versions·
// document_access_logs·project_milestones 테이블, document_type·document_version_status·
// milestone_phase enum, tasks.milestone_id, RPC 5종(register_document·add_document_version·
// request_document_review·review_document_version·log_document_access).
//
// ⚠ 2026-08-06 **수기 추가**(버그리포트 웨이브 · 계약 .omc/handoffs/bug_reports_contract.md §1) —
//   재생성 산출이 아니다. 마이그레이션(0800·0810·0820·1020·1030)이 라이브에 적용된 뒤
//   MCP generate_typescript_types로 재생성하면 이 블록들은 자동 산출로 대체된다.
//   수기 추가분에는 `// [수기 추가 2026-08-06]` 표식을 달아 두었다:
//     · Tables.bug_reports · Tables.bug_report_attachments
//     · Tables.profiles.is_sys_admin(Row/Insert/Update)
//     · Enums.bug_report_status · Functions.update_bug_report_status
//   Relationships의 FK 이름은 DDL 기본 규칙(`{table}_{column}_fkey`) 추정값이다 — 임베드 힌트
//   (`select("*, rel!fk_name(*)")`)로는 쓰지 않으며, 조회는 2쿼리 조합으로 간다(data/bug-reports.ts).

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
          updated_at?: string
        }
        Relationships: []
      }
      // [수기 추가 2026-08-06] 0800_bug_reports.sql — append-only(updated_at 없음)
      bug_report_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number
          id: string
          mime_type: string
          report_id: string
          storage_path: string
          uploader_id: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          report_id: string
          storage_path: string
          uploader_id?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          report_id?: string
          storage_path?: string
          uploader_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bug_report_attachments_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      // [수기 추가 2026-08-06] 0800_bug_reports.sql
      bug_reports: {
        Row: {
          content: string
          created_at: string
          id: string
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          resolver_id: string | null
          status: Database["public"]["Enums"]["bug_report_status"]
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
          resolver_id?: string | null
          status?: Database["public"]["Enums"]["bug_report_status"]
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
          resolver_id?: string | null
          status?: Database["public"]["Enums"]["bug_report_status"]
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
      document_access_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          user_id: string
          version_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          user_id: string
          version_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          user_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_access_logs_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          change_note: string
          created_at: string
          document_id: string
          file_name: string
          file_size: number
          id: string
          major: number
          mime_type: string
          minor: number
          review_comment: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: Database["public"]["Enums"]["document_version_status"]
          storage_path: string
          uploader_id: string | null
          version_no: string | null
        }
        Insert: {
          change_note: string
          created_at?: string
          document_id: string
          file_name: string
          file_size: number
          id?: string
          major: number
          mime_type: string
          minor: number
          review_comment?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["document_version_status"]
          storage_path: string
          uploader_id?: string | null
          version_no?: string | null
        }
        Update: {
          change_note?: string
          created_at?: string
          document_id?: string
          file_name?: string
          file_size?: number
          id?: string
          major?: number
          mime_type?: string
          minor?: number
          review_comment?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: Database["public"]["Enums"]["document_version_status"]
          storage_path?: string
          uploader_id?: string | null
          version_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          archived_at: string | null
          created_at: string
          current_version_id: string | null
          doc_no: string
          doc_type: Database["public"]["Enums"]["document_type"]
          id: string
          is_deliverable: boolean
          owner_id: string | null
          project_id: string
          requires_approval: boolean
          title: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          current_version_id?: string | null
          doc_no: string
          doc_type: Database["public"]["Enums"]["document_type"]
          id?: string
          is_deliverable?: boolean
          owner_id?: string | null
          project_id: string
          requires_approval?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          current_version_id?: string | null
          doc_no?: string
          doc_type?: Database["public"]["Enums"]["document_type"]
          id?: string
          is_deliverable?: boolean
          owner_id?: string | null
          project_id?: string
          requires_approval?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_current_version_fk"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "document_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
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
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          exclude_weekends?: boolean
          exclusions?: Json
          interval_minutes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          exclude_weekends?: boolean
          exclusions?: Json
          interval_minutes?: number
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
          created_at: string
          disclosure_ack_at: string | null
          display_name: string
          email: string
          id: string
          is_admin: boolean
          // [수기 추가 2026-08-06] 0800_bug_reports.sql — sys_admin 축(기존 is_admin과 별개)
          is_sys_admin: boolean
          onboarded_at: string | null
          timezone: string
          updated_at: string
          work_end: string
          work_start: string
        }
        Insert: {
          created_at?: string
          disclosure_ack_at?: string | null
          display_name: string
          email: string
          id: string
          is_admin?: boolean
          // [수기 추가 2026-08-06] 0800_bug_reports.sql
          is_sys_admin?: boolean
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          work_end?: string
          work_start?: string
        }
        Update: {
          created_at?: string
          disclosure_ack_at?: string | null
          display_name?: string
          email?: string
          id?: string
          is_admin?: boolean
          // [수기 추가 2026-08-06] 0800_bug_reports.sql
          is_sys_admin?: boolean
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          work_end?: string
          work_start?: string
        }
        Relationships: []
      }
      project_checklist_items: {
        Row: {
          created_at: string
          doc_type: Database["public"]["Enums"]["document_type"] | null
          document_id: string | null
          id: string
          name: string
          project_id: string
          required: boolean
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          doc_type?: Database["public"]["Enums"]["document_type"] | null
          document_id?: string | null
          id?: string
          name: string
          project_id: string
          required?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          doc_type?: Database["public"]["Enums"]["document_type"] | null
          document_id?: string | null
          id?: string
          name?: string
          project_id?: string
          required?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_checklist_items_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_checklist_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          allocation_pct: number
          joined_at: string
          left_at: string | null
          project_id: string
          role: Database["public"]["Enums"]["project_role"]
          user_id: string
        }
        Insert: {
          allocation_pct?: number
          joined_at?: string
          left_at?: string | null
          project_id: string
          role?: Database["public"]["Enums"]["project_role"]
          user_id: string
        }
        Update: {
          allocation_pct?: number
          joined_at?: string
          left_at?: string | null
          project_id?: string
          role?: Database["public"]["Enums"]["project_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_milestones: {
        Row: {
          created_at: string
          done: boolean
          due_date: string | null
          id: string
          name: string
          phase: Database["public"]["Enums"]["milestone_phase"]
          project_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          name: string
          phase: Database["public"]["Enums"]["milestone_phase"]
          project_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_date?: string | null
          id?: string
          name?: string
          phase?: Database["public"]["Enums"]["milestone_phase"]
          project_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          archived_at: string | null
          client_name: string | null
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string | null
          id: string
          manager_id: string | null
          name: string
          start_date: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          client_name?: string | null
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          manager_id?: string | null
          name: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          client_name?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          manager_id?: string | null
          name?: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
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
      task_links: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          link_type: Database["public"]["Enums"]["task_link_type"]
          source_id: string
          target_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: Database["public"]["Enums"]["task_link_type"]
          source_id: string
          target_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: Database["public"]["Enums"]["task_link_type"]
          source_id?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_links_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_links_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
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
          due_at: string | null
          id: string
          milestone_id: string | null
          parent_id: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string | null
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
          due_at?: string | null
          id?: string
          milestone_id?: string | null
          parent_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string | null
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
          due_at?: string | null
          id?: string
          milestone_id?: string | null
          parent_id?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string | null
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
            foreignKeyName: "tasks_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "project_milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_fk"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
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
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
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
          project_id: string | null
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
          project_id?: string | null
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
          project_id?: string | null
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
            foreignKeyName: "work_log_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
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
      add_document_version: {
        Args: {
          p_change_note: string
          p_document_id: string
          p_file_name: string
          p_file_size: number
          p_major?: boolean
          p_mime_type: string
          p_storage_path: string
        }
        Returns: {
          change_note: string
          created_at: string
          document_id: string
          file_name: string
          file_size: number
          id: string
          major: number
          mime_type: string
          minor: number
          review_comment: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: Database["public"]["Enums"]["document_version_status"]
          storage_path: string
          uploader_id: string | null
          version_no: string | null
        }
        SetofOptions: {
          from: "*"
          to: "document_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_subtask: {
        Args: { p_parent_id: string; p_title: string; p_user_id?: string }
        Returns: string
      }
      assign_project_member: {
        Args: {
          p_allocation_pct?: number
          p_project_id: string
          p_role?: Database["public"]["Enums"]["project_role"]
          p_user_id: string
        }
        Returns: undefined
      }
      calc_efficiency: {
        Args: { p_from: string; p_to: string }
        Returns: {
          concurrency: number
          day: string
          difficulty_rate: number
          due_rate: number
          grade: Database["public"]["Enums"]["efficiency_grade"]
          log_rate: number
          logged_slots: number
          occupied_minutes: number
          score: number
          skipped_slots: number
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
      create_project: {
        Args: {
          p_client_name?: string
          p_description?: string
          p_end_date?: string
          p_manager_id: string
          p_name: string
          p_start_date?: string
        }
        Returns: {
          archived_at: string | null
          client_name: string | null
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string | null
          id: string
          manager_id: string | null
          name: string
          start_date: string | null
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "projects"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_leave: { Args: { p_from: string; p_to: string }; Returns: number }
      handover_user: { Args: { p_from: string; p_to: string }; Returns: Json }
      log_document_access: {
        Args: { p_action: string; p_version_id: string }
        Returns: undefined
      }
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
      project_workload: {
        Args: { p_project_id: string }
        Returns: {
          minutes: number
          user_id: string
        }[]
      }
      promote_issue_to_task: { Args: { p_issue_id: string }; Returns: string }
      reassign_task: {
        Args: { p_new_user_id: string; p_task_id: string }
        Returns: undefined
      }
      register_document: {
        Args: {
          p_doc_type: Database["public"]["Enums"]["document_type"]
          p_is_deliverable?: boolean
          p_project_id: string
          p_requires_approval?: boolean
          p_title: string
        }
        Returns: {
          archived_at: string | null
          created_at: string
          current_version_id: string | null
          doc_no: string
          doc_type: Database["public"]["Enums"]["document_type"]
          id: string
          is_deliverable: boolean
          owner_id: string | null
          project_id: string
          requires_approval: boolean
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_project_member: {
        Args: { p_project_id: string; p_user_id: string }
        Returns: undefined
      }
      request_document_review: {
        Args: { p_version_id: string }
        Returns: undefined
      }
      review_document_version: {
        Args: { p_approve: boolean; p_comment?: string; p_version_id: string }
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
          task_id: string
          title: string
          total_minutes: number
        }[]
      }
      task_promotion_chain: {
        Args: { p_task_id: string }
        Returns: {
          depth: number
          spawned_issue_content: string
          spawned_issue_created_at: string
          spawned_issue_id: string
          task_id: string
          task_status: Database["public"]["Enums"]["task_status"]
          task_title: string
        }[]
      }
      team_overview: {
        Args: { p_from?: string; p_team_id: string; p_to?: string }
        Returns: {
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
      // [수기 추가 2026-08-06] 0820_rpc_bug_reports.sql — sys_admin 전용 상태 전이(definer)
      update_bug_report_status: {
        Args: {
          p_report_id: string
          p_resolution?: string
          p_status: Database["public"]["Enums"]["bug_report_status"]
        }
        Returns: undefined
      }
      upsert_work_log: {
        Args: { p_entries: Json; p_logged_at: string; p_skipped: boolean }
        Returns: string
      }
      user_allocation_totals: {
        Args: { p_user_ids: string[] }
        Returns: {
          total_pct: number
          user_id: string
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
      // [수기 추가 2026-08-06] 0800_bug_reports.sql
      bug_report_status: "PENDING" | "IN_PROGRESS" | "RESOLVED"
      document_type:
        | "REQ"
        | "DESIGN"
        | "DEV"
        | "TEST"
        | "MINUTES"
        | "REPORT"
        | "CONTRACT"
        | "ETC"
      document_version_status:
        | "DRAFT"
        | "IN_REVIEW"
        | "APPROVED"
        | "REJECTED"
        | "OBSOLETE"
      efficiency_grade: "A" | "B" | "C" | "D"
      holiday_source: "API" | "COMPANY" | "MANUAL"
      issue_status: "OPEN" | "RESOLVED"
      leave_type: "FULL" | "HALF_AM" | "HALF_PM"
      mail_kind: "DAILY_REPORT" | "ON_DEMAND" | "REMINDER"
      milestone_phase: "REQ" | "DESIGN" | "DEV" | "TEST" | "DEPLOY" | "ACCEPT"
      project_role: "PM" | "PL" | "MEMBER" | "VIEWER"
      project_status: "PLANNED" | "ACTIVE" | "ON_HOLD" | "CLOSED"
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
      task_link_type: "FS" | "SS" | "FF" | "SF"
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
      document_type: [
        "REQ",
        "DESIGN",
        "DEV",
        "TEST",
        "MINUTES",
        "REPORT",
        "CONTRACT",
        "ETC",
      ],
      document_version_status: [
        "DRAFT",
        "IN_REVIEW",
        "APPROVED",
        "REJECTED",
        "OBSOLETE",
      ],
      efficiency_grade: ["A", "B", "C", "D"],
      holiday_source: ["API", "COMPANY", "MANUAL"],
      issue_status: ["OPEN", "RESOLVED"],
      leave_type: ["FULL", "HALF_AM", "HALF_PM"],
      mail_kind: ["DAILY_REPORT", "ON_DEMAND", "REMINDER"],
      milestone_phase: ["REQ", "DESIGN", "DEV", "TEST", "DEPLOY", "ACCEPT"],
      project_role: ["PM", "PL", "MEMBER", "VIEWER"],
      project_status: ["PLANNED", "ACTIVE", "ON_HOLD", "CLOSED"],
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
      task_link_type: ["FS", "SS", "FF", "SF"],
      task_priority: ["LOW", "MEDIUM", "HIGH"],
      task_status: ["BACKLOG", "TODO", "IN_PROGRESS", "DONE"],
      user_role: ["LEADER", "MEMBER"],
    },
  },
} as const
