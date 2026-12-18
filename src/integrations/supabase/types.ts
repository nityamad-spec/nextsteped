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
      admin_settings: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      ai_gateway_call_log: {
        Row: {
          attempt: number | null
          context: NonNullable<Json>
          course_id: string | null
          created_at: string
          duration_ms: number | null
          error_code: string | null
          error_message: string | null
          function_name: string
          http_status: number | null
          id: string
          model: string | null
          outcome: string
          purpose: string | null
          request_id: string | null
          teacher_id: string | null
          total_attempts: number | null
        }
        ComputedFields: never
        Insert: {
          attempt?: number | null
          context?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          function_name: string
          http_status?: number | null
          id?: string
          model?: string | null
          outcome: string
          purpose?: string | null
          request_id?: string | null
          teacher_id?: string | null
          total_attempts?: number | null
        }
        Update: {
          attempt?: number | null
          context?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_message?: string | null
          function_name?: string
          http_status?: number | null
          id?: string
          model?: string | null
          outcome?: string
          purpose?: string | null
          request_id?: string | null
          teacher_id?: string | null
          total_attempts?: number | null
        }
        Relationships: []
      }
      assessment_attempt_voids: {
        Row: {
          assessment_type: string
          cleared_at: string | null
          cleared_by: string | null
          course_id: string
          created_at: string
          id: string
          reason: string
          ref_key: string | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_type: string
          cleared_at?: string | null
          cleared_by?: string | null
          course_id: string
          created_at?: string
          id?: string
          reason?: string
          ref_key?: string | null
          student_id: string
        }
        Update: {
          assessment_type?: string
          cleared_at?: string | null
          cleared_by?: string | null
          course_id?: string
          created_at?: string
          id?: string
          reason?: string
          ref_key?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_attempt_voids_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_attempt_voids_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_questions: {
        Row: {
          answer: string
          answer_max_words: number | null
          bloom_justification: string | null
          bloom_level: number
          concept_id: string
          correct_index: number | null
          correct_option_id: string | null
          course_id: string
          created_at: string
          difficulty: string
          difficulty_estimate: number
          difficulty_justification: string | null
          exam_id: string | null
          explanation: string | null
          format: string
          id: string
          in_test: boolean
          is_distractor: boolean
          item_code: string
          mode: string
          model_answer: string | null
          options: Json | null
          question_text: string
          question_type: string
          quiz_day: number | null
          source_refs: Json | null
          teacher_id: string
          tier: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          answer_max_words?: number | null
          bloom_justification?: string | null
          bloom_level?: number
          concept_id: string
          correct_index?: number | null
          correct_option_id?: never
          course_id: string
          created_at?: string
          difficulty?: string
          difficulty_estimate?: number
          difficulty_justification?: string | null
          exam_id?: string | null
          explanation?: string | null
          format?: string
          id?: string
          in_test?: boolean
          is_distractor?: boolean
          item_code?: string
          mode: string
          model_answer?: string | null
          options?: Json | null
          question_text: string
          question_type?: string
          quiz_day?: number | null
          source_refs?: Json | null
          teacher_id: string
          tier?: string
          topic: string
          updated_at?: string
        }
        Update: {
          answer?: string
          answer_max_words?: number | null
          bloom_justification?: string | null
          bloom_level?: number
          concept_id?: string
          correct_index?: number | null
          correct_option_id?: never
          course_id?: string
          created_at?: string
          difficulty?: string
          difficulty_estimate?: number
          difficulty_justification?: string | null
          exam_id?: string | null
          explanation?: string | null
          format?: string
          id?: string
          in_test?: boolean
          is_distractor?: boolean
          item_code?: string
          mode?: string
          model_answer?: string | null
          options?: Json | null
          question_text?: string
          question_type?: string
          quiz_day?: number | null
          source_refs?: Json | null
          teacher_id?: string
          tier?: string
          topic?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_questions_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_questions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_questions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_results: {
        Row: {
          answers: NonNullable<Json>
          branch_tier: string | null
          confidences: NonNullable<Json>
          correct_answers: number
          course_id: string | null
          created_at: string
          exam_id: string | null
          id: string
          learner_level: string
          mastery_score: number | null
          mode: string
          question_ids: NonNullable<Json>
          question_times: NonNullable<Json>
          quiz_day: number | null
          score: number
          student_id: string
          time_spent: number
          total_questions: number
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          branch_tier?: string | null
          confidences?: NonNullable<Json>
          correct_answers: number
          course_id?: string | null
          created_at?: string
          exam_id?: string | null
          id?: string
          learner_level?: string
          mastery_score?: number | null
          mode: string
          question_ids?: NonNullable<Json>
          question_times?: NonNullable<Json>
          quiz_day?: number | null
          score: number
          student_id: string
          time_spent?: number
          total_questions: number
        }
        Update: {
          answers?: NonNullable<Json>
          branch_tier?: string | null
          confidences?: NonNullable<Json>
          correct_answers?: number
          course_id?: string | null
          created_at?: string
          exam_id?: string | null
          id?: string
          learner_level?: string
          mastery_score?: number | null
          mode?: string
          question_ids?: NonNullable<Json>
          question_times?: NonNullable<Json>
          quiz_day?: number | null
          score?: number
          student_id?: string
          time_spent?: number
          total_questions?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessment_results_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_results_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          created_at: string
          degree_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          degree_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          degree_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_degree_id_fkey"
            columns: ["degree_id"]
            isOneToOne: false
            referencedRelation: "degrees"
            referencedColumns: ["id"]
          },
        ]
      }
      cache_versions: {
        Row: {
          scope: string
          scope_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          scope: string
          scope_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          scope?: string
          scope_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          code_content: string | null
          code_language: string | null
          content: string
          created_at: string
          has_code: boolean | null
          id: string
          metadata: NonNullable<Json>
          role: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_content?: string | null
          code_language?: string | null
          content: string
          created_at?: string
          has_code?: boolean | null
          id?: string
          metadata?: NonNullable<Json>
          role: string
          session_id: string
          user_id: string
        }
        Update: {
          code_content?: string | null
          code_language?: string | null
          content?: string
          created_at?: string
          has_code?: boolean | null
          id?: string
          metadata?: NonNullable<Json>
          role?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_sessions: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          mode: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_attempts: {
        Row: {
          cases_passed: number
          cases_total: number
          course_id: string
          created_at: string
          elapsed_ms: number | null
          exercise_id: string
          id: string
          language: string | null
          passed: boolean
          results: NonNullable<Json>
          score: number | null
          source: string
          student_id: string
          submitted_code: string
        }
        ComputedFields: never
        Insert: {
          cases_passed?: number
          cases_total?: number
          course_id: string
          created_at?: string
          elapsed_ms?: number | null
          exercise_id: string
          id?: string
          language?: string | null
          passed?: boolean
          results?: NonNullable<Json>
          score?: number | null
          source?: string
          student_id: string
          submitted_code?: string
        }
        Update: {
          cases_passed?: number
          cases_total?: number
          course_id?: string
          created_at?: string
          elapsed_ms?: number | null
          exercise_id?: string
          id?: string
          language?: string | null
          passed?: boolean
          results?: NonNullable<Json>
          score?: number | null
          source?: string
          student_id?: string
          submitted_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "coding_attempts_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_attempts_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "coding_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_exercise_private: {
        Row: {
          created_at: string
          exercise_id: string
          hidden_test_cases: NonNullable<Json>
          id: string
          reference_solution: string
          updated_at: string
          validated_at: string | null
          validation_report: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_id: string
          hidden_test_cases?: NonNullable<Json>
          id?: string
          reference_solution?: string
          updated_at?: string
          validated_at?: string | null
          validation_report?: Json | null
        }
        Update: {
          created_at?: string
          exercise_id?: string
          hidden_test_cases?: NonNullable<Json>
          id?: string
          reference_solution?: string
          updated_at?: string
          validated_at?: string | null
          validation_report?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "coding_exercise_private_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: true
            referencedRelation: "coding_exercises"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_exercise_progress: {
        Row: {
          course_id: string
          created_at: string
          exercise_id: string
          id: string
          source: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          exercise_id: string
          id?: string
          source?: string
          student_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          exercise_id?: string
          id?: string
          source?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coding_exercise_progress_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_exercise_progress_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "coding_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_exercise_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_exercises: {
        Row: {
          bloom_justification: string | null
          bloom_level: number | null
          constraints: string | null
          course_id: string
          created_at: string
          examples: NonNullable<Json>
          id: string
          input_spec: string
          language: string
          output_spec: string
          position: number
          primary_language: string | null
          problem_statement: string
          published: boolean
          published_at: string | null
          reviewed_at: string | null
          standard_test_cases: NonNullable<Json>
          starter_code: string | null
          teacher_id: string
          title: string
          updated_at: string
          week_number: number
        }
        ComputedFields: never
        Insert: {
          bloom_justification?: string | null
          bloom_level?: number | null
          constraints?: string | null
          course_id: string
          created_at?: string
          examples?: NonNullable<Json>
          id?: string
          input_spec: string
          language?: string
          output_spec: string
          position?: number
          primary_language?: string | null
          problem_statement: string
          published?: boolean
          published_at?: string | null
          reviewed_at?: string | null
          standard_test_cases?: NonNullable<Json>
          starter_code?: string | null
          teacher_id: string
          title: string
          updated_at?: string
          week_number: number
        }
        Update: {
          bloom_justification?: string | null
          bloom_level?: number | null
          constraints?: string | null
          course_id?: string
          created_at?: string
          examples?: NonNullable<Json>
          id?: string
          input_spec?: string
          language?: string
          output_spec?: string
          position?: number
          primary_language?: string | null
          problem_statement?: string
          published?: boolean
          published_at?: string | null
          reviewed_at?: string | null
          standard_test_cases?: NonNullable<Json>
          starter_code?: string | null
          teacher_id?: string
          title?: string
          updated_at?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "coding_exercises_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_exercises_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_terminal_sessions: {
        Row: {
          course_id: string
          created_at: string
          exercise_id: string | null
          id: string
          language: string | null
          student_id: string
          week_number: number
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          exercise_id?: string | null
          id?: string
          language?: string | null
          student_id: string
          week_number: number
        }
        Update: {
          course_id?: string
          created_at?: string
          exercise_id?: string | null
          id?: string
          language?: string | null
          student_id?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "coding_terminal_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_terminal_sessions_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "coding_exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coding_terminal_sessions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      concept_skill_tags: {
        Row: {
          concept_id: string
          course_id: string
          level: string
          skill: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concept_id: string
          course_id: string
          level: string
          skill: string
          updated_at?: string
        }
        Update: {
          concept_id?: string
          course_id?: string
          level?: string
          skill?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "concept_skill_tags_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: true
            referencedRelation: "concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "concept_skill_tags_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      concepts: {
        Row: {
          concept_code: string
          course_id: string | null
          created_at: string
          id: string
          learning_path_id: string | null
          module_id: string | null
          weight: number
        }
        ComputedFields: never
        Insert: {
          concept_code: string
          course_id?: string | null
          created_at?: string
          id?: string
          learning_path_id?: string | null
          module_id?: string | null
          weight?: number
        }
        Update: {
          concept_code?: string
          course_id?: string | null
          created_at?: string
          id?: string
          learning_path_id?: string | null
          module_id?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "concepts_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "concepts_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "concepts_module_path_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
        ]
      }
      configured_environments: {
        Row: {
          access_type: string | null
          auth_mode: string | null
          config: Json | null
          container_port: number | null
          course_id: string | null
          created_at: string
          created_by: string | null
          custom_description: string | null
          custom_title: string | null
          dockerfile_content: string | null
          env_vars: Json | null
          id: string
          idle_shutdown_minutes: number | null
          is_enabled: boolean
          launch_url: string | null
          learning_path_id: string | null
          max_execution_timeout_seconds: number | null
          module_id: string | null
          position: number
          resource_specs: Json | null
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_type?: string | null
          auth_mode?: string | null
          config?: Json | null
          container_port?: number | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_description?: string | null
          custom_title?: string | null
          dockerfile_content?: string | null
          env_vars?: Json | null
          id?: string
          idle_shutdown_minutes?: number | null
          is_enabled?: boolean
          launch_url?: string | null
          learning_path_id?: string | null
          max_execution_timeout_seconds?: number | null
          module_id?: string | null
          position?: number
          resource_specs?: Json | null
          template_id: string
          updated_at?: string
        }
        Update: {
          access_type?: string | null
          auth_mode?: string | null
          config?: Json | null
          container_port?: number | null
          course_id?: string | null
          created_at?: string
          created_by?: string | null
          custom_description?: string | null
          custom_title?: string | null
          dockerfile_content?: string | null
          env_vars?: Json | null
          id?: string
          idle_shutdown_minutes?: number | null
          is_enabled?: boolean
          launch_url?: string | null
          learning_path_id?: string | null
          max_execution_timeout_seconds?: number | null
          module_id?: string | null
          position?: number
          resource_specs?: Json | null
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "configured_environments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "configured_environments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "configured_environments_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "configured_environments_learning_path_id_module_id_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
          {
            foreignKeyName: "configured_environments_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "global_environment_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      course_capstone_configured_environments: {
        Row: {
          course_id: string
          environment_id: string
          id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          environment_id: string
          id?: string
          project_id: string
        }
        Update: {
          course_id?: string
          environment_id?: string
          id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_capstone_configured_enviro_environment_id_course_id_fkey"
            columns: ["environment_id", "course_id"]
            isOneToOne: false
            referencedRelation: "configured_environments"
            referencedColumns: ["id", "course_id"]
          },
          {
            foreignKeyName: "course_capstone_configured_environmen_project_id_course_id_fkey"
            columns: ["project_id", "course_id"]
            isOneToOne: false
            referencedRelation: "course_capstone_projects"
            referencedColumns: ["id", "course_id"]
          },
        ]
      }
      course_capstone_projects: {
        Row: {
          course_id: string
          created_at: string
          created_by: string | null
          deliverables: string[]
          description: string
          difficulty: string | null
          estimated_hours: number | null
          id: string
          rubric: NonNullable<Json>
          starter_repository_url: string | null
          status: string
          summary: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          created_by?: string | null
          deliverables?: string[]
          description: string
          difficulty?: string | null
          estimated_hours?: number | null
          id?: string
          rubric?: NonNullable<Json>
          starter_repository_url?: string | null
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          created_by?: string | null
          deliverables?: string[]
          description?: string
          difficulty?: string | null
          estimated_hours?: number | null
          id?: string
          rubric?: NonNullable<Json>
          starter_repository_url?: string | null
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_capstone_projects_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_exams: {
        Row: {
          approved: boolean
          archived_at: string | null
          archived_by: string | null
          breakdown: NonNullable<Json>
          course_id: string
          created_at: string
          id: string
          kind: string
          label: string
          length_min: number
          position: number
          published_at: string | null
          published_by: string | null
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          archived_at?: string | null
          archived_by?: string | null
          breakdown?: NonNullable<Json>
          course_id: string
          created_at?: string
          id: string
          kind?: string
          label: string
          length_min?: number
          position?: number
          published_at?: string | null
          published_by?: string | null
          source?: string
          updated_at?: string
        }
        Update: {
          approved?: boolean
          archived_at?: string | null
          archived_by?: string | null
          breakdown?: NonNullable<Json>
          course_id?: string
          created_at?: string
          id?: string
          kind?: string
          label?: string
          length_min?: number
          position?: number
          published_at?: string | null
          published_by?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_exams_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_exams_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_material_files: {
        Row: {
          content_hash: string | null
          course_id: string | null
          created_at: string
          file_name: string
          file_size: number
          folder_type: string
          id: string
          learning_path_id: string | null
          module_id: string | null
          rag_chunk_cursor: number
          rag_error: string | null
          rag_indexed_at: string | null
          rag_page_cursor: number
          rag_pass_started_at: string | null
          rag_status: string
          rag_total_pages: number | null
          storage_path: string
          superseded_at: string | null
          superseded_by: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash?: string | null
          course_id?: string | null
          created_at?: string
          file_name: string
          file_size: number
          folder_type: string
          id?: string
          learning_path_id?: string | null
          module_id?: string | null
          rag_chunk_cursor?: number
          rag_error?: string | null
          rag_indexed_at?: string | null
          rag_page_cursor?: number
          rag_pass_started_at?: string | null
          rag_status?: string
          rag_total_pages?: number | null
          storage_path: string
          superseded_at?: string | null
          superseded_by?: string | null
          teacher_id: string
        }
        Update: {
          content_hash?: string | null
          course_id?: string | null
          created_at?: string
          file_name?: string
          file_size?: number
          folder_type?: string
          id?: string
          learning_path_id?: string | null
          module_id?: string | null
          rag_chunk_cursor?: number
          rag_error?: string | null
          rag_indexed_at?: string | null
          rag_page_cursor?: number
          rag_pass_started_at?: string | null
          rag_status?: string
          rag_total_pages?: number | null
          storage_path?: string
          superseded_at?: string | null
          superseded_by?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_material_files_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_material_files_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_material_files_module_path_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
          {
            foreignKeyName: "course_material_files_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "course_material_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_material_files_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_navigation_rules: {
        Row: {
          collaborator_allowed_sections: string[]
          course_id: string
          enabled_sections: string[]
          owner_allowed_sections: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collaborator_allowed_sections?: string[]
          course_id: string
          enabled_sections?: string[]
          owner_allowed_sections?: string[]
          updated_at?: string
        }
        Update: {
          collaborator_allowed_sections?: string[]
          course_id?: string
          enabled_sections?: string[]
          owner_allowed_sections?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_navigation_rules_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: true
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_roster_allowlist: {
        Row: {
          added_by: string | null
          course_id: string
          created_at: string
          email: string
          full_name: string | null
          id: string
          invite_count: number
          invited_at: string | null
          source: string
          university: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          course_id: string
          created_at?: string
          email: string
          full_name?: string | null
          id?: string
          invite_count?: number
          invited_at?: string | null
          source?: string
          university?: string | null
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          course_id?: string
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          invite_count?: number
          invited_at?: string | null
          source?: string
          university?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_roster_allowlist_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_ta_settings: {
        Row: {
          course_id: string
          created_at: string
          custom_exam_prompt: string | null
          diagnostic_type_counts: NonNullable<Json>
          exam_approved: boolean
          exam_difficulty: string
          exam_enabled: boolean
          exam_manual_count: number | null
          exam_manual_questions: boolean
          exam_presentation: string | null
          exam_question_mix: string
          exam_schedule: Json | null
          exam_time_limit: number
          exam_type_counts: NonNullable<Json>
          hint_ladder: boolean
          id: string
          knowledge_sources: string
          plagiarism_warnings: boolean
          practice_type_counts: NonNullable<Json>
          quiz_approved: boolean
          quiz_day1_enabled: boolean
          quiz_day2_enabled: boolean
          quiz_days_enabled: NonNullable<Json>
          quiz_difficulty: string | null
          quiz_enabled: boolean
          quiz_num_questions: number | null
          quiz_question_mix: string | null
          quiz_time_limit: number | null
          quiz_type_counts: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          custom_exam_prompt?: string | null
          diagnostic_type_counts?: NonNullable<Json>
          exam_approved?: boolean
          exam_difficulty?: string
          exam_enabled?: boolean
          exam_manual_count?: number | null
          exam_manual_questions?: boolean
          exam_presentation?: string | null
          exam_question_mix?: string
          exam_schedule?: Json | null
          exam_time_limit?: number
          exam_type_counts?: NonNullable<Json>
          hint_ladder?: boolean
          id?: string
          knowledge_sources?: string
          plagiarism_warnings?: boolean
          practice_type_counts?: NonNullable<Json>
          quiz_approved?: boolean
          quiz_day1_enabled?: boolean
          quiz_day2_enabled?: boolean
          quiz_days_enabled?: NonNullable<Json>
          quiz_difficulty?: string | null
          quiz_enabled?: boolean
          quiz_num_questions?: number | null
          quiz_question_mix?: string | null
          quiz_time_limit?: number | null
          quiz_type_counts?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          custom_exam_prompt?: string | null
          diagnostic_type_counts?: NonNullable<Json>
          exam_approved?: boolean
          exam_difficulty?: string
          exam_enabled?: boolean
          exam_manual_count?: number | null
          exam_manual_questions?: boolean
          exam_presentation?: string | null
          exam_question_mix?: string
          exam_schedule?: Json | null
          exam_time_limit?: number
          exam_type_counts?: NonNullable<Json>
          hint_ladder?: boolean
          id?: string
          knowledge_sources?: string
          plagiarism_warnings?: boolean
          practice_type_counts?: NonNullable<Json>
          quiz_approved?: boolean
          quiz_day1_enabled?: boolean
          quiz_day2_enabled?: boolean
          quiz_days_enabled?: NonNullable<Json>
          quiz_difficulty?: string | null
          quiz_enabled?: boolean
          quiz_num_questions?: number | null
          quiz_question_mix?: string | null
          quiz_time_limit?: number | null
          quiz_type_counts?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_ta_settings_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: true
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_teachers: {
        Row: {
          course_id: string
          created_at: string
          id: string
          role: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          role?: string
          teacher_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          role?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_teachers_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_teachers_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      course_teaching_insights: {
        Row: {
          course_id: string
          created_at: string
          generated_at: string
          generated_by: string | null
          inputs_hash: string
          insights: NonNullable<Json>
          model: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          generated_at?: string
          generated_by?: string | null
          inputs_hash: string
          insights: NonNullable<Json>
          model: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          generated_at?: string
          generated_by?: string | null
          inputs_hash?: string
          insights?: NonNullable<Json>
          model?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_teaching_insights_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: true
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_week_videos: {
        Row: {
          course_id: string
          created_at: string
          duration_seconds: number | null
          id: string
          kind: string
          position: number
          storage_path: string | null
          title: string
          updated_at: string
          url: string | null
          week_number: number
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          duration_seconds?: number | null
          id?: string
          kind: string
          position?: number
          storage_path?: string | null
          title: string
          updated_at?: string
          url?: string | null
          week_number: number
        }
        Update: {
          course_id?: string
          created_at?: string
          duration_seconds?: number | null
          id?: string
          kind?: string
          position?: number
          storage_path?: string | null
          title?: string
          updated_at?: string
          url?: string | null
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_week_videos_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_youtube_links: {
        Row: {
          course_id: string
          created_at: string
          id: string
          kind: string
          source_file_id: string | null
          teacher_id: string
          url: string
          video_id: string | null
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          kind?: string
          source_file_id?: string | null
          teacher_id: string
          url: string
          video_id?: string | null
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          kind?: string
          source_file_id?: string | null
          teacher_id?: string
          url?: string
          video_id?: string | null
        }
        Relationships: []
      }
      courses: {
        Row: {
          approval_note: string | null
          approval_requested_at: string | null
          approval_reviewed_at: string | null
          approval_reviewed_by: string | null
          approval_status: string
          branch: string[] | null
          capstone_hours: number | null
          coding_access_status: string
          coding_requested_at: string | null
          coding_reviewed_at: string | null
          coding_reviewed_by: string | null
          course_code: string | null
          course_type: string
          created_at: string
          destructive_reset_allowed: boolean
          destructive_reset_allowed_at: string | null
          destructive_reset_allowed_by: string | null
          end_date: string | null
          enrollment_code: string
          enrollment_open: boolean
          external_coding_environments_enabled: boolean
          final_week: number | null
          graduation_year: string[] | null
          id: string
          internal_coding_environments_enabled: boolean
          learning_path_id: string | null
          lesson_plan_draft_path: string | null
          lesson_plan_overall_outcomes: string | null
          lesson_plan_path: string | null
          lesson_plan_published_at: string | null
          materials_uploaded: boolean
          midterm_week: number | null
          name: string
          objectives: string[] | null
          project_labs_enabled: boolean
          published: boolean
          roster_enforcement: boolean
          roster_sync_sheet_url: string | null
          sections: string[] | null
          session_length_minutes: number | null
          sessions_per_week: number | null
          soft_skills_hours: number | null
          start_date: string | null
          syllabus_json_path: string | null
          syllabus_uploaded: boolean
          target_role: string | null
          teacher_id: string
          term: string
          total_weeks: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_note?: string | null
          approval_requested_at?: string | null
          approval_reviewed_at?: string | null
          approval_reviewed_by?: string | null
          approval_status?: string
          branch?: string[] | null
          capstone_hours?: number | null
          coding_access_status?: string
          coding_requested_at?: string | null
          coding_reviewed_at?: string | null
          coding_reviewed_by?: string | null
          course_code?: string | null
          course_type?: string
          created_at?: string
          destructive_reset_allowed?: boolean
          destructive_reset_allowed_at?: string | null
          destructive_reset_allowed_by?: string | null
          end_date?: string | null
          enrollment_code?: string
          enrollment_open?: boolean
          external_coding_environments_enabled?: boolean
          final_week?: number | null
          graduation_year?: string[] | null
          id?: string
          internal_coding_environments_enabled?: boolean
          learning_path_id?: string | null
          lesson_plan_draft_path?: string | null
          lesson_plan_overall_outcomes?: string | null
          lesson_plan_path?: string | null
          lesson_plan_published_at?: string | null
          materials_uploaded?: boolean
          midterm_week?: number | null
          name: string
          objectives?: string[] | null
          project_labs_enabled?: boolean
          published?: boolean
          roster_enforcement?: boolean
          roster_sync_sheet_url?: string | null
          sections?: string[] | null
          session_length_minutes?: number | null
          sessions_per_week?: number | null
          soft_skills_hours?: number | null
          start_date?: string | null
          syllabus_json_path?: string | null
          syllabus_uploaded?: boolean
          target_role?: string | null
          teacher_id: string
          term: string
          total_weeks?: number | null
          updated_at?: string
        }
        Update: {
          approval_note?: string | null
          approval_requested_at?: string | null
          approval_reviewed_at?: string | null
          approval_reviewed_by?: string | null
          approval_status?: string
          branch?: string[] | null
          capstone_hours?: number | null
          coding_access_status?: string
          coding_requested_at?: string | null
          coding_reviewed_at?: string | null
          coding_reviewed_by?: string | null
          course_code?: string | null
          course_type?: string
          created_at?: string
          destructive_reset_allowed?: boolean
          destructive_reset_allowed_at?: string | null
          destructive_reset_allowed_by?: string | null
          end_date?: string | null
          enrollment_code?: string
          enrollment_open?: boolean
          external_coding_environments_enabled?: boolean
          final_week?: number | null
          graduation_year?: string[] | null
          id?: string
          internal_coding_environments_enabled?: boolean
          learning_path_id?: string | null
          lesson_plan_draft_path?: string | null
          lesson_plan_overall_outcomes?: string | null
          lesson_plan_path?: string | null
          lesson_plan_published_at?: string | null
          materials_uploaded?: boolean
          midterm_week?: number | null
          name?: string
          objectives?: string[] | null
          project_labs_enabled?: boolean
          published?: boolean
          roster_enforcement?: boolean
          roster_sync_sheet_url?: string | null
          sections?: string[] | null
          session_length_minutes?: number | null
          sessions_per_week?: number | null
          soft_skills_hours?: number | null
          start_date?: string | null
          syllabus_json_path?: string | null
          syllabus_uploaded?: boolean
          target_role?: string | null
          teacher_id?: string
          term?: string
          total_weeks?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_approval_reviewed_by_fkey"
            columns: ["approval_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_coding_reviewed_by_fkey"
            columns: ["coding_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      degrees: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      diagnostic_generation_events: {
        Row: {
          attempt: number | null
          course_id: string
          created_at: string
          data: Json | null
          duration_ms: number | null
          gateway_call_id: string | null
          id: string
          message: string | null
          reason: string | null
          run_id: string
          status: string
          step: string
          tier: string | null
        }
        ComputedFields: never
        Insert: {
          attempt?: number | null
          course_id: string
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          gateway_call_id?: string | null
          id?: string
          message?: string | null
          reason?: string | null
          run_id: string
          status?: string
          step: string
          tier?: string | null
        }
        Update: {
          attempt?: number | null
          course_id?: string
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          gateway_call_id?: string | null
          id?: string
          message?: string | null
          reason?: string | null
          run_id?: string
          status?: string
          step?: string
          tier?: string | null
        }
        Relationships: []
      }
      diagnostic_generation_runs: {
        Row: {
          accepted: number
          attempts: number
          course_id: string
          created_at: string
          error_code: string | null
          id: string
          requested: number
          run_id: string
          status: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted?: number
          attempts?: number
          course_id: string
          created_at?: string
          error_code?: string | null
          id?: string
          requested?: number
          run_id: string
          status: string
          tier: string
          updated_at?: string
        }
        Update: {
          accepted?: number
          attempts?: number
          course_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          requested?: number
          run_id?: string
          status?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_generation_runs_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_questions: {
        Row: {
          answer: string
          answer_max_words: number | null
          bloom_justification: string | null
          bloom_level: number
          concept_id: string
          content_text: string
          correct_option_id: string | null
          course_id: string
          created_at: string
          difficulty_estimate: number
          difficulty_justification: string | null
          explanation: string | null
          format: string
          id: string
          in_test: boolean
          is_distractor: boolean
          item_code: string
          model_answer: string | null
          options: Json | null
          source_refs: Json | null
          teacher_id: string
          tier: string
          topic: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          answer_max_words?: number | null
          bloom_justification?: string | null
          bloom_level?: number
          concept_id: string
          content_text: string
          correct_option_id?: never
          course_id: string
          created_at?: string
          difficulty_estimate?: number
          difficulty_justification?: string | null
          explanation?: string | null
          format?: string
          id?: string
          in_test?: boolean
          is_distractor?: boolean
          item_code: string
          model_answer?: string | null
          options?: Json | null
          source_refs?: Json | null
          teacher_id: string
          tier?: string
          topic?: string | null
          updated_at?: string
        }
        Update: {
          answer?: string
          answer_max_words?: number | null
          bloom_justification?: string | null
          bloom_level?: number
          concept_id?: string
          content_text?: string
          correct_option_id?: never
          course_id?: string
          created_at?: string
          difficulty_estimate?: number
          difficulty_justification?: string | null
          explanation?: string | null
          format?: string
          id?: string
          in_test?: boolean
          is_distractor?: boolean
          item_code?: string
          model_answer?: string | null
          options?: Json | null
          source_refs?: Json | null
          teacher_id?: string
          tier?: string
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_questions_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_questions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_questions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_results: {
        Row: {
          answers: NonNullable<Json>
          branch_tier: string | null
          confidences: NonNullable<Json>
          course_id: string
          created_at: string
          id: string
          learner_level: string
          mastery_score: number | null
          question_ids: NonNullable<Json>
          question_times: NonNullable<Json>
          score: number
          student_id: string
          total_questions: number
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          branch_tier?: string | null
          confidences?: NonNullable<Json>
          course_id: string
          created_at?: string
          id?: string
          learner_level: string
          mastery_score?: number | null
          question_ids?: NonNullable<Json>
          question_times?: NonNullable<Json>
          score: number
          student_id: string
          total_questions: number
        }
        Update: {
          answers?: NonNullable<Json>
          branch_tier?: string | null
          confidences?: NonNullable<Json>
          course_id?: string
          created_at?: string
          id?: string
          learner_level?: string
          mastery_score?: number | null
          question_ids?: NonNullable<Json>
          question_times?: NonNullable<Json>
          score?: number
          student_id?: string
          total_questions?: number
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_results_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_results_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      enrollment_code_registry: {
        Row: {
          code: string
          entity_id: string
          entity_kind: string
        }
        ComputedFields: never
        Insert: {
          code: string
          entity_id: string
          entity_kind: string
        }
        Update: {
          code?: string
          entity_id?: string
          entity_kind?: string
        }
        Relationships: []
      }
      enrollments: {
        Row: {
          course_id: string
          enrolled_at: string
          id: string
          section: string | null
          student_id: string
          suspended_at: string | null
          suspended_by: string | null
        }
        ComputedFields: never
        Insert: {
          course_id: string
          enrolled_at?: string
          id?: string
          section?: string | null
          student_id: string
          suspended_at?: string | null
          suspended_by?: string | null
        }
        Update: {
          course_id?: string
          enrolled_at?: string
          id?: string
          section?: string | null
          student_id?: string
          suspended_at?: string | null
          suspended_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      global_environment_templates: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          integration_config: Json | null
          is_active: boolean
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          integration_config?: Json | null
          is_active?: boolean
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          integration_config?: Json | null
          is_active?: boolean
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "global_environment_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_academic_profile_settings: {
        Row: {
          instructions: string
          learning_path_id: string
          require_btech: boolean
          require_certifications: boolean
          require_intermediate: boolean
          require_skills: boolean
          require_tenth: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          instructions?: string
          learning_path_id: string
          require_btech?: boolean
          require_certifications?: boolean
          require_intermediate?: boolean
          require_skills?: boolean
          require_tenth?: boolean
          updated_at?: string
        }
        Update: {
          instructions?: string
          learning_path_id?: string
          require_btech?: boolean
          require_certifications?: boolean
          require_intermediate?: boolean
          require_skills?: boolean
          require_tenth?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_academic_profile_settings_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: true
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_academic_profiles: {
        Row: {
          btech_scale: string | null
          btech_score: number | null
          certifications: NonNullable<Json>
          id: string
          intermediate_kind: string | null
          intermediate_scale: string | null
          intermediate_score: number | null
          learning_path_id: string
          student_id: string
          submitted_at: string
          technical_skills: string[]
          tenth_scale: string | null
          tenth_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          btech_scale?: string | null
          btech_score?: number | null
          certifications?: NonNullable<Json>
          id?: string
          intermediate_kind?: string | null
          intermediate_scale?: string | null
          intermediate_score?: number | null
          learning_path_id: string
          student_id: string
          submitted_at?: string
          technical_skills?: string[]
          tenth_scale?: string | null
          tenth_score?: number | null
          updated_at?: string
        }
        Update: {
          btech_scale?: string | null
          btech_score?: number | null
          certifications?: NonNullable<Json>
          id?: string
          intermediate_kind?: string | null
          intermediate_scale?: string | null
          intermediate_score?: number | null
          learning_path_id?: string
          student_id?: string
          submitted_at?: string
          technical_skills?: string[]
          tenth_scale?: string | null
          tenth_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_academic_profiles_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_capstone_projects: {
        Row: {
          brief: string
          created_at: string
          due_info: string | null
          id: string
          is_published: boolean
          learning_path_id: string
          module_id: string | null
          requirements: NonNullable<Json>
          sort_order: number
          source_key: string | null
          title: string
          updated_at: string
          values_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          brief?: string
          created_at?: string
          due_info?: string | null
          id?: string
          is_published?: boolean
          learning_path_id: string
          module_id?: string | null
          requirements?: NonNullable<Json>
          sort_order?: number
          source_key?: string | null
          title: string
          updated_at?: string
          values_json?: NonNullable<Json>
        }
        Update: {
          brief?: string
          created_at?: string
          due_info?: string | null
          id?: string
          is_published?: boolean
          learning_path_id?: string
          module_id?: string | null
          requirements?: NonNullable<Json>
          sort_order?: number
          source_key?: string | null
          title?: string
          updated_at?: string
          values_json?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_capstone_projects_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_capstone_projects_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          learning_path_id: string
          role: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          learning_path_id: string
          role: string
          session_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          learning_path_id?: string
          role?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_chat_messages_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "learning_path_chat_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_chat_sessions: {
        Row: {
          created_at: string
          id: string
          learning_path_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          learning_path_id: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          learning_path_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_chat_sessions_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_collaborators: {
        Row: {
          created_at: string
          learning_path_id: string
          role: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          learning_path_id: string
          role?: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          learning_path_id?: string
          role?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_collaborators_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_collaborators_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_communication_documents: {
        Row: {
          created_at: string
          file_name: string
          id: string
          learning_path_id: string
          mime_type: string | null
          section: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          learning_path_id: string
          mime_type?: string | null
          section: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          learning_path_id?: string
          mime_type?: string | null
          section?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_communication_documents_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_communication_settings: {
        Row: {
          created_at: string
          id: string
          is_published: boolean
          learning_path_id: string
          sections: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_published?: boolean
          learning_path_id: string
          sections?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_published?: boolean
          learning_path_id?: string
          sections?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_communication_settings_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: true
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_concept_mastery: {
        Row: {
          concept_id: string
          id: string
          last_assessed_at: string | null
          learning_path_id: string
          score: number
          tier: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concept_id: string
          id?: string
          last_assessed_at?: string | null
          learning_path_id: string
          score?: number
          tier?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          concept_id?: string
          id?: string
          last_assessed_at?: string | null
          learning_path_id?: string
          score?: number
          tier?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_concept_mastery_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_concept_mastery_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_access: {
        Row: {
          created_at: string
          diagnostic_id: string
          granted_by: string | null
          id: string
          learning_path_id: string
          status: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diagnostic_id: string
          granted_by?: string | null
          id?: string
          learning_path_id: string
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          granted_by?: string | null
          id?: string
          learning_path_id?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_access_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_access_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_attempt_voids: {
        Row: {
          attempt_id: string | null
          cleared_at: string | null
          cleared_by: string | null
          created_at: string
          diagnostic_id: string
          id: string
          learning_path_id: string
          reason: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          diagnostic_id: string
          id?: string
          learning_path_id: string
          reason?: string
          student_id: string
        }
        Update: {
          attempt_id?: string | null
          cleared_at?: string | null
          cleared_by?: string | null
          created_at?: string
          diagnostic_id?: string
          id?: string
          learning_path_id?: string
          reason?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_attempt_voids_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_attempt_voids_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_attempt_voids_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_attempts: {
        Row: {
          advisory_flags: NonNullable<Json>
          behavioral_score: number | null
          completed_at: string | null
          composite_score: number | null
          correct_count: number
          diagnostic_id: string
          gradable_count: number
          id: string
          integrity_events: NonNullable<Json>
          learning_path_id: string
          overall_readiness: string | null
          pace_adjustment: number | null
          round_order: number | null
          score_breakdown: NonNullable<Json>
          scored_at: string | null
          scoring_version: string | null
          set_id: string | null
          standard_score: number | null
          started_at: string
          status: string
          student_email: string
          student_id: string
          technical_score: number | null
          tier: string | null
          voice_transcript: NonNullable<Json>
          weighted_accuracy: number | null
        }
        ComputedFields: never
        Insert: {
          advisory_flags?: NonNullable<Json>
          behavioral_score?: number | null
          completed_at?: string | null
          composite_score?: number | null
          correct_count?: number
          diagnostic_id: string
          gradable_count?: number
          id?: string
          integrity_events?: NonNullable<Json>
          learning_path_id: string
          overall_readiness?: string | null
          pace_adjustment?: number | null
          round_order?: number | null
          score_breakdown?: NonNullable<Json>
          scored_at?: string | null
          scoring_version?: string | null
          set_id?: string | null
          standard_score?: number | null
          started_at?: string
          status?: string
          student_email?: string
          student_id: string
          technical_score?: number | null
          tier?: string | null
          voice_transcript?: NonNullable<Json>
          weighted_accuracy?: number | null
        }
        Update: {
          advisory_flags?: NonNullable<Json>
          behavioral_score?: number | null
          completed_at?: string | null
          composite_score?: number | null
          correct_count?: number
          diagnostic_id?: string
          gradable_count?: number
          id?: string
          integrity_events?: NonNullable<Json>
          learning_path_id?: string
          overall_readiness?: string | null
          pace_adjustment?: number | null
          round_order?: number | null
          score_breakdown?: NonNullable<Json>
          scored_at?: string | null
          scoring_version?: string | null
          set_id?: string | null
          standard_score?: number | null
          started_at?: string
          status?: string
          student_email?: string
          student_id?: string
          technical_score?: number | null
          tier?: string | null
          voice_transcript?: NonNullable<Json>
          weighted_accuracy?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_attempts_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_attempts_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_attempts_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_questions: {
        Row: {
          answer: string
          bloom_level: number
          concept: string
          correct_option_id: string | null
          created_at: string
          diagnostic_id: string
          difficulty: string
          difficulty_estimate: number
          expected_time_seconds: number
          format: string
          id: string
          learning_path_id: string
          module_id: string | null
          options: NonNullable<Json>
          prompt: string
          set_id: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer?: string
          bloom_level?: number
          concept?: string
          correct_option_id?: never
          created_at?: string
          diagnostic_id: string
          difficulty: string
          difficulty_estimate?: number
          expected_time_seconds?: number
          format: string
          id?: string
          learning_path_id: string
          module_id?: string | null
          options?: NonNullable<Json>
          prompt: string
          set_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          answer?: string
          bloom_level?: number
          concept?: string
          correct_option_id?: never
          created_at?: string
          diagnostic_id?: string
          difficulty?: string
          difficulty_estimate?: number
          expected_time_seconds?: number
          format?: string
          id?: string
          learning_path_id?: string
          module_id?: string | null
          options?: NonNullable<Json>
          prompt?: string
          set_id?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_ques_diagnostic_id_learning_path__fkey"
            columns: ["diagnostic_id", "learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id", "learning_path_id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_questions_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_questions_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_responses: {
        Row: {
          attempt_id: string
          created_at: string
          difficulty: string
          evaluation: NonNullable<Json>
          format: string
          id: string
          is_correct: boolean | null
          learning_path_id: string
          points: number
          question_id: string | null
          response: string
          test_results: NonNullable<Json>
          time_spent_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          difficulty: string
          evaluation?: NonNullable<Json>
          format: string
          id?: string
          is_correct?: boolean | null
          learning_path_id: string
          points?: number
          question_id?: string | null
          response?: string
          test_results?: NonNullable<Json>
          time_spent_seconds?: number | null
        }
        Update: {
          attempt_id?: string
          created_at?: string
          difficulty?: string
          evaluation?: NonNullable<Json>
          format?: string
          id?: string
          is_correct?: boolean | null
          learning_path_id?: string
          points?: number
          question_id?: string | null
          response?: string
          test_results?: NonNullable<Json>
          time_spent_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_responses_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_sets: {
        Row: {
          created_at: string
          diagnostic_id: string
          id: string
          label: string
          learning_path_id: string
          set_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diagnostic_id: string
          id?: string
          label?: string
          learning_path_id: string
          set_number: number
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          id?: string
          label?: string
          learning_path_id?: string
          set_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_sets_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_sets_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostic_voice_questions: {
        Row: {
          competency: string
          created_at: string
          criteria: string
          diagnostic_id: string
          id: string
          learning_path_id: string
          prompt: string
          set_id: string | null
          sort_order: number
          time_limit_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competency?: string
          created_at?: string
          criteria?: string
          diagnostic_id: string
          id?: string
          learning_path_id: string
          prompt: string
          set_id?: string | null
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Update: {
          competency?: string
          created_at?: string
          criteria?: string
          diagnostic_id?: string
          id?: string
          learning_path_id?: string
          prompt?: string
          set_id?: string | null
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostic_voic_diagnostic_id_learning_path__fkey"
            columns: ["diagnostic_id", "learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostics"
            referencedColumns: ["id", "learning_path_id"]
          },
          {
            foreignKeyName: "learning_path_diagnostic_voice_questions_set_id_fkey"
            columns: ["set_id"]
            isOneToOne: false
            referencedRelation: "learning_path_diagnostic_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_diagnostics: {
        Row: {
          agent_prompt: string
          all_questions_added: boolean
          bolna_agent_id: string | null
          bolna_role_title: string
          bolna_welcome_message: string
          created_at: string
          format_mix: NonNullable<Json>
          id: string
          kind: string
          learning_path_id: string
          question_count: number
          round_order: number
          set_count: number
          time_limit_minutes: number
          title: string
          updated_at: string
          voice_minutes: number
        }
        ComputedFields: never
        Insert: {
          agent_prompt?: string
          all_questions_added?: boolean
          bolna_agent_id?: string | null
          bolna_role_title?: string
          bolna_welcome_message?: string
          created_at?: string
          format_mix?: NonNullable<Json>
          id?: string
          kind: string
          learning_path_id: string
          question_count?: number
          round_order: number
          set_count?: number
          time_limit_minutes?: number
          title: string
          updated_at?: string
          voice_minutes?: number
        }
        Update: {
          agent_prompt?: string
          all_questions_added?: boolean
          bolna_agent_id?: string | null
          bolna_role_title?: string
          bolna_welcome_message?: string
          created_at?: string
          format_mix?: NonNullable<Json>
          id?: string
          kind?: string
          learning_path_id?: string
          question_count?: number
          round_order?: number
          set_count?: number
          time_limit_minutes?: number
          title?: string
          updated_at?: string
          voice_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_diagnostics_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_job_listings: {
        Row: {
          apply_url: string | null
          company: string
          created_at: string
          description: string
          id: string
          is_published: boolean
          learning_path_id: string
          location: string
          module_id: string | null
          sort_order: number
          source_key: string | null
          title: string
          updated_at: string
          values_json: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          apply_url?: string | null
          company?: string
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          learning_path_id: string
          location?: string
          module_id?: string | null
          sort_order?: number
          source_key?: string | null
          title: string
          updated_at?: string
          values_json?: NonNullable<Json>
        }
        Update: {
          apply_url?: string | null
          company?: string
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          learning_path_id?: string
          location?: string
          module_id?: string | null
          sort_order?: number
          source_key?: string | null
          title?: string
          updated_at?: string
          values_json?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_job_listings_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_job_listings_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_mock_attempts: {
        Row: {
          created_at: string
          duration_seconds: number | null
          id: string
          learning_path_id: string
          question_id: string
          recording_path: string | null
          review_notes: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_seconds?: number | null
          id?: string
          learning_path_id: string
          question_id: string
          recording_path?: string | null
          review_notes?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_seconds?: number | null
          id?: string
          learning_path_id?: string
          question_id?: string
          recording_path?: string | null
          review_notes?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_mock_attempts_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_mock_attempts_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "learning_path_mock_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_mock_questions: {
        Row: {
          bolna_agent_id: string | null
          created_at: string
          guidance: string
          id: string
          is_published: boolean
          kind: string
          learning_path_id: string
          prompt: string
          sort_order: number
          time_limit_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bolna_agent_id?: string | null
          created_at?: string
          guidance?: string
          id?: string
          is_published?: boolean
          kind: string
          learning_path_id: string
          prompt: string
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Update: {
          bolna_agent_id?: string | null
          created_at?: string
          guidance?: string
          id?: string
          is_published?: boolean
          kind?: string
          learning_path_id?: string
          prompt?: string
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_mock_questions_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_modules: {
        Row: {
          created_at: string
          description: string
          estimated_hours: number | null
          id: string
          learning_path_id: string
          lesson_plan_draft_path: string | null
          lesson_plan_overall_outcomes: string | null
          lesson_plan_path: string | null
          lesson_plan_published_at: string | null
          materials_uploaded: boolean
          module_number: number
          status: string
          syllabus_json_path: string | null
          syllabus_uploaded: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          estimated_hours?: number | null
          id?: string
          learning_path_id: string
          lesson_plan_draft_path?: string | null
          lesson_plan_overall_outcomes?: string | null
          lesson_plan_path?: string | null
          lesson_plan_published_at?: string | null
          materials_uploaded?: boolean
          module_number: number
          status?: string
          syllabus_json_path?: string | null
          syllabus_uploaded?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          estimated_hours?: number | null
          id?: string
          learning_path_id?: string
          lesson_plan_draft_path?: string | null
          lesson_plan_overall_outcomes?: string | null
          lesson_plan_path?: string | null
          lesson_plan_published_at?: string | null
          materials_uploaded?: boolean
          module_number?: number
          status?: string
          syllabus_json_path?: string | null
          syllabus_uploaded?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_modules_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_navigation_rules: {
        Row: {
          collaborator_allowed_sections: string[]
          enabled_sections: string[]
          learning_path_id: string
          owner_allowed_sections: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collaborator_allowed_sections?: string[]
          enabled_sections?: string[]
          learning_path_id: string
          owner_allowed_sections?: string[]
          updated_at?: string
        }
        Update: {
          collaborator_allowed_sections?: string[]
          enabled_sections?: string[]
          learning_path_id?: string
          owner_allowed_sections?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_navigation_rules_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: true
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_roster: {
        Row: {
          added_by: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          learning_path_id: string
          source: string
          university: string | null
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id?: string
          learning_path_id: string
          source?: string
          university?: string | null
        }
        Update: {
          added_by?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          learning_path_id?: string
          source?: string
          university?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_roster_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_setup_progress: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          learning_path_id: string
          module_id: string | null
          opened_at: string
          step_id: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          learning_path_id: string
          module_id?: string | null
          opened_at?: string
          step_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          learning_path_id?: string
          module_id?: string | null
          opened_at?: string
          step_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_setup_progress_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_setup_progress_learning_path_id_module_id_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
        ]
      }
      learning_path_story_questions: {
        Row: {
          created_at: string
          guidance: string
          id: string
          is_published: boolean
          learning_path_id: string
          prompt: string
          sort_order: number
          time_limit_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guidance?: string
          id?: string
          is_published?: boolean
          learning_path_id: string
          prompt: string
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          guidance?: string
          id?: string
          is_published?: boolean
          learning_path_id?: string
          prompt?: string
          sort_order?: number
          time_limit_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_story_questions_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_story_responses: {
        Row: {
          constraint_text: string
          context: string
          created_at: string
          decision: string
          id: string
          learning_path_id: string
          outcome: string
          question_id: string
          updated_at: string
          user_id: string
          would_change: string
        }
        ComputedFields: never
        Insert: {
          constraint_text?: string
          context?: string
          created_at?: string
          decision?: string
          id?: string
          learning_path_id: string
          outcome?: string
          question_id: string
          updated_at?: string
          user_id: string
          would_change?: string
        }
        Update: {
          constraint_text?: string
          context?: string
          created_at?: string
          decision?: string
          id?: string
          learning_path_id?: string
          outcome?: string
          question_id?: string
          updated_at?: string
          user_id?: string
          would_change?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_story_responses_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_path_story_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "learning_path_story_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_student_navigation_rules: {
        Row: {
          id: string
          is_enabled: boolean
          learning_path_id: string
          section: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_enabled?: boolean
          learning_path_id: string
          section: string
          updated_at?: string
        }
        Update: {
          id?: string
          is_enabled?: boolean
          learning_path_id?: string
          section?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_student_navigation_rules_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_student_progress: {
        Row: {
          completed_at: string | null
          id: string
          learning_path_id: string
          started_at: string | null
          status: string
          unit_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          id?: string
          learning_path_id: string
          started_at?: string | null
          status?: string
          unit_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          learning_path_id?: string
          started_at?: string | null
          status?: string
          unit_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_student_progress_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lp_progress_unit_fk"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "lesson_plan_weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_target_roles: {
        Row: {
          created_at: string
          description: string
          id: string
          is_published: boolean
          learning_path_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          learning_path_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_published?: boolean
          learning_path_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_target_roles_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: true
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_type_steps: {
        Row: {
          created_at: string
          description: string
          display_name: string
          id: string
          is_required: boolean
          scope: string
          sort_order: number
          step_key: string
          type_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          display_name: string
          id?: string
          is_required?: boolean
          scope?: string
          sort_order?: number
          step_key: string
          type_id: string
        }
        Update: {
          created_at?: string
          description?: string
          display_name?: string
          id?: string
          is_required?: boolean
          scope?: string
          sort_order?: number
          step_key?: string
          type_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_path_type_steps_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "learning_path_types"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_path_types: {
        Row: {
          code: string
          created_at: string
          description: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      learning_paths: {
        Row: {
          created_at: string
          created_by: string
          description: string
          end_date: string | null
          enrollment_code: string | null
          id: string
          name: string
          requested_type_id: string | null
          roster_enforcement: boolean
          self_paced: boolean
          start_date: string | null
          status: string
          type_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string
          end_date?: string | null
          enrollment_code?: string | null
          id?: string
          name: string
          requested_type_id?: string | null
          roster_enforcement?: boolean
          self_paced?: boolean
          start_date?: string | null
          status?: string
          type_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string
          end_date?: string | null
          enrollment_code?: string | null
          id?: string
          name?: string
          requested_type_id?: string | null
          roster_enforcement?: boolean
          self_paced?: boolean
          start_date?: string | null
          status?: string
          type_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_paths_requested_type_id_fkey"
            columns: ["requested_type_id"]
            isOneToOne: false
            referencedRelation: "learning_path_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_paths_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "learning_path_types"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_plan_weeks: {
        Row: {
          concepts: NonNullable<Json>
          course_id: string | null
          created_at: string
          est_hours: number | null
          exam_type: string | null
          id: string
          is_coding_week: boolean
          is_exam_week: boolean
          learning_path_id: string | null
          locked: boolean
          module_id: string | null
          overview: string
          quiz_type_counts: Json | null
          resources: NonNullable<Json>
          stage: string | null
          unit_number: number | null
          updated_at: string
          week_name: string
          week_number: number
        }
        ComputedFields: never
        Insert: {
          concepts?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          est_hours?: number | null
          exam_type?: string | null
          id?: string
          is_coding_week?: boolean
          is_exam_week?: boolean
          learning_path_id?: string | null
          locked?: boolean
          module_id?: string | null
          overview?: string
          quiz_type_counts?: Json | null
          resources?: NonNullable<Json>
          stage?: string | null
          unit_number?: number | null
          updated_at?: string
          week_name?: string
          week_number: number
        }
        Update: {
          concepts?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          est_hours?: number | null
          exam_type?: string | null
          id?: string
          is_coding_week?: boolean
          is_exam_week?: boolean
          learning_path_id?: string | null
          locked?: boolean
          module_id?: string | null
          overview?: string
          quiz_type_counts?: Json | null
          resources?: NonNullable<Json>
          stage?: string | null
          unit_number?: number | null
          updated_at?: string
          week_name?: string
          week_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "lesson_plan_weeks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_plan_weeks_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_plan_weeks_module_path_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
        ]
      }
      pending_signups: {
        Row: {
          branch_id: string | null
          consumed_at: string | null
          course_id: string | null
          created_at: string
          degree_id: string | null
          email: string
          enrollment_code: string
          graduation_year: string | null
          id: string
          name: string
          roll_number: string | null
          university_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          consumed_at?: string | null
          course_id?: string | null
          created_at?: string
          degree_id?: string | null
          email: string
          enrollment_code: string
          graduation_year?: string | null
          id?: string
          name: string
          roll_number?: string | null
          university_id?: string | null
        }
        Update: {
          branch_id?: string | null
          consumed_at?: string | null
          course_id?: string | null
          created_at?: string
          degree_id?: string | null
          email?: string
          enrollment_code?: string
          graduation_year?: string | null
          id?: string
          name?: string
          roll_number?: string | null
          university_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pending_signups_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_signups_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_signups_degree_id_fkey"
            columns: ["degree_id"]
            isOneToOne: false
            referencedRelation: "degrees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_signups_university_id_fkey"
            columns: ["university_id"]
            isOneToOne: false
            referencedRelation: "universities"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_course_id: string | null
          branch_id: string | null
          created_at: string
          degree_id: string | null
          department: string | null
          designation: string | null
          email: string | null
          graduation_year: string | null
          id: string
          institution: string | null
          learner_level: string | null
          name: string
          needs_password_setup: boolean
          role: string
          roll_number: string | null
          suspended_at: string | null
          suspended_by: string | null
          university_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_course_id?: string | null
          branch_id?: string | null
          created_at?: string
          degree_id?: string | null
          department?: string | null
          designation?: string | null
          email?: string | null
          graduation_year?: string | null
          id: string
          institution?: string | null
          learner_level?: string | null
          name: string
          needs_password_setup?: boolean
          role: string
          roll_number?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          university_id?: string | null
          updated_at?: string
        }
        Update: {
          active_course_id?: string | null
          branch_id?: string | null
          created_at?: string
          degree_id?: string | null
          department?: string | null
          designation?: string | null
          email?: string | null
          graduation_year?: string | null
          id?: string
          institution?: string | null
          learner_level?: string | null
          name?: string
          needs_password_setup?: boolean
          role?: string
          roll_number?: string | null
          suspended_at?: string | null
          suspended_by?: string | null
          university_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_course_id_fkey"
            columns: ["active_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_degree_id_fkey"
            columns: ["degree_id"]
            isOneToOne: false
            referencedRelation: "degrees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_university_id_fkey"
            columns: ["university_id"]
            isOneToOne: false
            referencedRelation: "universities"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_connections: {
        Row: {
          account_summary: Json | null
          checked_by: string | null
          last_checked_at: string | null
          last_error: string | null
          provider: string
          secret_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_summary?: Json | null
          checked_by?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          provider: string
          secret_name: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_summary?: Json | null
          checked_by?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          secret_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      rag_chunks: {
        Row: {
          chunk_index: number
          content: string
          content_tsv: unknown
          course_id: string | null
          created_at: string
          embedding: string
          file_id: string
          file_name: string
          folder_type: string | null
          id: string
          learning_path_id: string | null
          model_version: string
          module_id: string | null
          page_end: number | null
          page_start: number | null
          source_type: string
          storage_path: string
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          content_tsv?: never
          course_id?: string | null
          created_at?: string
          embedding: string
          file_id: string
          file_name: string
          folder_type?: string | null
          id?: string
          learning_path_id?: string | null
          model_version: string
          module_id?: string | null
          page_end?: number | null
          page_start?: number | null
          source_type?: string
          storage_path: string
          token_count?: number | null
        }
        Update: {
          chunk_index?: number
          content?: string
          content_tsv?: never
          course_id?: string | null
          created_at?: string
          embedding?: string
          file_id?: string
          file_name?: string
          folder_type?: string | null
          id?: string
          learning_path_id?: string | null
          model_version?: string
          module_id?: string | null
          page_end?: number | null
          page_start?: number | null
          source_type?: string
          storage_path?: string
          token_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rag_chunks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rag_chunks_file_id_fkey"
            columns: ["file_id"]
            isOneToOne: false
            referencedRelation: "course_material_files"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rag_chunks_learning_path_id_fkey"
            columns: ["learning_path_id"]
            isOneToOne: false
            referencedRelation: "learning_paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rag_chunks_module_path_fkey"
            columns: ["learning_path_id", "module_id"]
            isOneToOne: false
            referencedRelation: "learning_path_modules"
            referencedColumns: ["learning_path_id", "id"]
          },
        ]
      }
      screening_admissions: {
        Row: {
          admin_id: string
          attempt_id: string
          candidate_id: string
          created_at: string
          id: string
          outcome: string
          override_reason: string | null
          score_snapshot: NonNullable<Json>
          section: string | null
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          attempt_id: string
          candidate_id: string
          created_at?: string
          id?: string
          outcome: string
          override_reason?: string | null
          score_snapshot: NonNullable<Json>
          section?: string | null
          target_id: string
          target_type: string
        }
        Update: {
          admin_id?: string
          attempt_id?: string
          candidate_id?: string
          created_at?: string
          id?: string
          outcome?: string
          override_reason?: string | null
          score_snapshot?: NonNullable<Json>
          section?: string | null
          target_id?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_admissions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_admissions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "screening_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_answers: {
        Row: {
          answer_text: string | null
          attempt_id: string
          audio_path: string | null
          code: string | null
          id: string
          language: string | null
          question_id: string
          selected_option_id: string | null
          time_spent_seconds: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer_text?: string | null
          attempt_id: string
          audio_path?: string | null
          code?: string | null
          id?: string
          language?: string | null
          question_id: string
          selected_option_id?: string | null
          time_spent_seconds?: number | null
          updated_at?: string
        }
        Update: {
          answer_text?: string | null
          attempt_id?: string
          audio_path?: string | null
          code?: string | null
          id?: string
          language?: string | null
          question_id?: string
          selected_option_id?: string | null
          time_spent_seconds?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_answers_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "screening_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_attempts: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          attempt_number: number
          candidate_id: string
          closed_reason: string | null
          created_at: string
          current_position: number
          device_hash: string | null
          id: string
          left_at: string | null
          page_id: string | null
          session_token_hash: string | null
          set_id: string
          started_at: string
          status: string
          submitted_at: string | null
          test_id: string
          voided_at: string | null
          warning_count: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          attempt_number?: number
          candidate_id: string
          closed_reason?: string | null
          created_at?: string
          current_position?: number
          device_hash?: string | null
          id?: string
          left_at?: string | null
          page_id?: string | null
          session_token_hash?: string | null
          set_id?: string
          started_at?: string
          status?: string
          submitted_at?: string | null
          test_id: string
          voided_at?: string | null
          warning_count?: number
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          attempt_number?: number
          candidate_id?: string
          closed_reason?: string | null
          created_at?: string
          current_position?: number
          device_hash?: string | null
          id?: string
          left_at?: string | null
          page_id?: string | null
          session_token_hash?: string | null
          set_id?: string
          started_at?: string
          status?: string
          submitted_at?: string | null
          test_id?: string
          voided_at?: string | null
          warning_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "screening_attempts_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "screening_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "screening_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_candidates: {
        Row: {
          access_code: string | null
          access_code_hash: string | null
          access_code_last4: string | null
          candidate_ref: string | null
          code_issued_at: string | null
          code_used_at: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          invite_count: number
          invited_at: string | null
          status: string
          tags: string[]
          test_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_code?: string | null
          access_code_hash?: string | null
          access_code_last4?: string | null
          candidate_ref?: string | null
          code_issued_at?: string | null
          code_used_at?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          invite_count?: number
          invited_at?: string | null
          status?: string
          tags?: string[]
          test_id: string
          updated_at?: string
        }
        Update: {
          access_code?: string | null
          access_code_hash?: string | null
          access_code_last4?: string | null
          candidate_ref?: string | null
          code_issued_at?: string | null
          code_used_at?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          invite_count?: number
          invited_at?: string | null
          status?: string
          tags?: string[]
          test_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_candidates_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "screening_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_coding_tests: {
        Row: {
          created_at: string
          expected_output: string
          id: string
          input: string
          is_sample: boolean
          label: string
          points: number
          position: number
          question_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expected_output: string
          id?: string
          input?: string
          is_sample?: boolean
          label: string
          points?: number
          position: number
          question_id: string
        }
        Update: {
          created_at?: string
          expected_output?: string
          id?: string
          input?: string
          is_sample?: boolean
          label?: string
          points?: number
          position?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_coding_tests_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "screening_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_evaluations: {
        Row: {
          accuracy_score: number | null
          attempt_id: string
          claim_id: string | null
          claimed_at: string | null
          error_message: string | null
          evidence: NonNullable<Json>
          feedback: string | null
          id: string
          pace_adjustment: number | null
          question_id: string
          score: number | null
          status: string
          transcript: string | null
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accuracy_score?: number | null
          attempt_id: string
          claim_id?: string | null
          claimed_at?: string | null
          error_message?: string | null
          evidence?: NonNullable<Json>
          feedback?: string | null
          id?: string
          pace_adjustment?: number | null
          question_id: string
          score?: number | null
          status?: string
          transcript?: string | null
          updated_at?: string
          version?: string
        }
        Update: {
          accuracy_score?: number | null
          attempt_id?: string
          claim_id?: string | null
          claimed_at?: string | null
          error_message?: string | null
          evidence?: NonNullable<Json>
          feedback?: string | null
          id?: string
          pace_adjustment?: number | null
          question_id?: string
          score?: number | null
          status?: string
          transcript?: string | null
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_evaluations_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_evaluations_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "screening_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_questions: {
        Row: {
          bloom_level: number
          correct_answer: string | null
          correct_option_id: string | null
          created_at: string
          difficulty: string
          difficulty_estimate: number
          expected_time_seconds: number
          format: string
          id: string
          language: string | null
          options: NonNullable<Json>
          position: number
          prompt: string
          rubric_criteria: string | null
          section_id: string
          set_id: string
          starter_code: string | null
          time_limit_seconds: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bloom_level?: number
          correct_answer?: string | null
          correct_option_id?: string | null
          created_at?: string
          difficulty?: string
          difficulty_estimate?: number
          expected_time_seconds?: number
          format: string
          id?: string
          language?: string | null
          options?: NonNullable<Json>
          position: number
          prompt: string
          rubric_criteria?: string | null
          section_id: string
          set_id?: string
          starter_code?: string | null
          time_limit_seconds?: number | null
          updated_at?: string
        }
        Update: {
          bloom_level?: number
          correct_answer?: string | null
          correct_option_id?: string | null
          created_at?: string
          difficulty?: string
          difficulty_estimate?: number
          expected_time_seconds?: number
          format?: string
          id?: string
          language?: string | null
          options?: NonNullable<Json>
          position?: number
          prompt?: string
          rubric_criteria?: string | null
          section_id?: string
          set_id?: string
          starter_code?: string | null
          time_limit_seconds?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_questions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "screening_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_score_overrides: {
        Row: {
          admin_id: string
          created_at: string
          evaluation_id: string
          id: string
          previous_score: number
          reason: string
          rubric: Json | null
          score: number
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          evaluation_id: string
          id?: string
          previous_score: number
          reason: string
          rubric?: Json | null
          score: number
        }
        Update: {
          admin_id?: string
          created_at?: string
          evaluation_id?: string
          id?: string
          previous_score?: number
          reason?: string
          rubric?: Json | null
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "screening_score_overrides_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "screening_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_section_attempts: {
        Row: {
          attempt_id: string
          completed_at: string | null
          deadline: string
          id: string
          question_position: number
          section_id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          completed_at?: string | null
          deadline: string
          id?: string
          question_position?: number
          section_id: string
          started_at?: string
        }
        Update: {
          attempt_id?: string
          completed_at?: string | null
          deadline?: string
          id?: string
          question_position?: number
          section_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_section_attempts_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_section_attempts_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "screening_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_sections: {
        Row: {
          bolna_config: NonNullable<Json>
          created_at: string
          duration_minutes: number
          id: string
          instructions: string | null
          kind: string
          minimum_score: number | null
          position: number
          test_id: string
          title: string
          updated_at: string
          weight_percent: number
        }
        ComputedFields: never
        Insert: {
          bolna_config?: NonNullable<Json>
          created_at?: string
          duration_minutes: number
          id?: string
          instructions?: string | null
          kind: string
          minimum_score?: number | null
          position: number
          test_id: string
          title: string
          updated_at?: string
          weight_percent: number
        }
        Update: {
          bolna_config?: NonNullable<Json>
          created_at?: string
          duration_minutes?: number
          id?: string
          instructions?: string | null
          kind?: string
          minimum_score?: number | null
          position?: number
          test_id?: string
          title?: string
          updated_at?: string
          weight_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "screening_sections_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "screening_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_tests: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          duration_minutes: number
          hall_code: string | null
          id: string
          instructions: string | null
          ranking_criteria: NonNullable<Json>
          require_access_code: boolean
          sets: NonNullable<Json>
          status: string
          title: string
          updated_at: string
          voice_mode: string
          window_end: string | null
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          hall_code?: string | null
          id?: string
          instructions?: string | null
          ranking_criteria?: NonNullable<Json>
          require_access_code?: boolean
          sets?: NonNullable<Json>
          status?: string
          title: string
          updated_at?: string
          voice_mode?: string
          window_end?: string | null
          window_start?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          hall_code?: string | null
          id?: string
          instructions?: string | null
          ranking_criteria?: NonNullable<Json>
          require_access_code?: boolean
          sets?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
          voice_mode?: string
          window_end?: string | null
          window_start?: string | null
        }
        Relationships: []
      }
      screening_violations: {
        Row: {
          attempt_id: string
          created_at: string
          id: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          id?: string
          kind: string
        }
        Update: {
          attempt_id?: string
          created_at?: string
          id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_violations_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      screening_voice_calls: {
        Row: {
          attempt_id: string
          bolna_agent_id: string
          bolna_status: string | null
          call_id: string | null
          call_number: number
          connected_at: string | null
          duration_seconds: number | null
          ended_at: string | null
          id: string
          recording_path: string | null
          section_id: string
          started_at: string
          transcript: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          bolna_agent_id: string
          bolna_status?: string | null
          call_id?: string | null
          call_number: number
          connected_at?: string | null
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          recording_path?: string | null
          section_id: string
          started_at?: string
          transcript?: string | null
          updated_at?: string
        }
        Update: {
          attempt_id?: string
          bolna_agent_id?: string
          bolna_status?: string | null
          call_id?: string | null
          call_number?: number
          connected_at?: string | null
          duration_seconds?: number | null
          ended_at?: string | null
          id?: string
          recording_path?: string | null
          section_id?: string
          started_at?: string
          transcript?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "screening_voice_calls_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "screening_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "screening_voice_calls_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "screening_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      setup_progress_log: {
        Row: {
          action: string
          context: NonNullable<Json>
          course_id: string | null
          created_at: string
          error_code: string | null
          error_details: string | null
          error_message: string | null
          id: string
          step_id: string
          success: boolean
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          context?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          error_code?: string | null
          error_details?: string | null
          error_message?: string | null
          id?: string
          step_id: string
          success: boolean
          teacher_id: string
        }
        Update: {
          action?: string
          context?: NonNullable<Json>
          course_id?: string | null
          created_at?: string
          error_code?: string | null
          error_details?: string | null
          error_message?: string | null
          id?: string
          step_id?: string
          success?: boolean
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "setup_progress_log_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      signin_attempts: {
        Row: {
          attempted_at: string
          email: string
          id: string
          ip_address: string | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          email: string
          id?: string
          ip_address?: string | null
          success?: boolean
        }
        Update: {
          attempted_at?: string
          email?: string
          id?: string
          ip_address?: string | null
          success?: boolean
        }
        Relationships: []
      }
      signup_attempts: {
        Row: {
          attempted_at: string
          email: string
          id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          email: string
          id?: string
        }
        Update: {
          attempted_at?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      student_answer_rationales: {
        Row: {
          ai_evaluated_at: string | null
          ai_feedback: string | null
          ai_model_reasoning: string | null
          ai_verdict: string | null
          bloom_level: number
          course_id: string | null
          created_at: string
          id: string
          is_correct: boolean | null
          model_answer_snapshot: string | null
          question_id: string
          question_source: string
          rationale_text: string
          response_kind: string
          selected_answer: string | null
          source_format: string
          source_result_id: string | null
          student_id: string
          topic: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_evaluated_at?: string | null
          ai_feedback?: string | null
          ai_model_reasoning?: string | null
          ai_verdict?: string | null
          bloom_level: number
          course_id?: string | null
          created_at?: string
          id?: string
          is_correct?: boolean | null
          model_answer_snapshot?: string | null
          question_id: string
          question_source: string
          rationale_text: string
          response_kind?: string
          selected_answer?: string | null
          source_format: string
          source_result_id?: string | null
          student_id: string
          topic?: string | null
          updated_at?: string
        }
        Update: {
          ai_evaluated_at?: string | null
          ai_feedback?: string | null
          ai_model_reasoning?: string | null
          ai_verdict?: string | null
          bloom_level?: number
          course_id?: string | null
          created_at?: string
          id?: string
          is_correct?: boolean | null
          model_answer_snapshot?: string | null
          question_id?: string
          question_source?: string
          rationale_text?: string
          response_kind?: string
          selected_answer?: string | null
          source_format?: string
          source_result_id?: string | null
          student_id?: string
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_answer_rationales_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_answer_rationales_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      student_concept_mastery: {
        Row: {
          concept_code: string
          concept_id: string
          course_id: string
          created_at: string
          id: string
          last_assessed_at: string | null
          last_source: string | null
          last_source_id: string | null
          mastery_level: string
          mastery_score: number
          questions_attempted: number
          questions_correct: number
          sample_count: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concept_code: string
          concept_id: string
          course_id: string
          created_at?: string
          id?: string
          last_assessed_at?: string | null
          last_source?: string | null
          last_source_id?: string | null
          mastery_level: string
          mastery_score: number
          questions_attempted?: number
          questions_correct?: number
          sample_count?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          concept_code?: string
          concept_id?: string
          course_id?: string
          created_at?: string
          id?: string
          last_assessed_at?: string | null
          last_source?: string | null
          last_source_id?: string | null
          mastery_level?: string
          mastery_score?: number
          questions_attempted?: number
          questions_correct?: number
          sample_count?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_concept_mastery_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_concept_mastery_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      student_course_mastery: {
        Row: {
          accuracy_component: number | null
          course_id: string
          created_at: string
          id: string
          last_source: string | null
          last_source_id: string | null
          learner_level: string
          mastery_score: number
          sample_count: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accuracy_component?: number | null
          course_id: string
          created_at?: string
          id?: string
          last_source?: string | null
          last_source_id?: string | null
          learner_level: string
          mastery_score: number
          sample_count?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          accuracy_component?: number | null
          course_id?: string
          created_at?: string
          id?: string
          last_source?: string | null
          last_source_id?: string | null
          learner_level?: string
          mastery_score?: number
          sample_count?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_course_mastery_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      student_feedback: {
        Row: {
          additional_comments: string | null
          clarity: number | null
          comparison: string | null
          course_id: string | null
          created_at: string
          difficulty_match: number | null
          ease: number | null
          guided: string | null
          id: string
          student_id: string
          understanding: number | null
          usefulness: number | null
        }
        ComputedFields: never
        Insert: {
          additional_comments?: string | null
          clarity?: number | null
          comparison?: string | null
          course_id?: string | null
          created_at?: string
          difficulty_match?: number | null
          ease?: number | null
          guided?: string | null
          id?: string
          student_id: string
          understanding?: number | null
          usefulness?: number | null
        }
        Update: {
          additional_comments?: string | null
          clarity?: number | null
          comparison?: string | null
          course_id?: string | null
          created_at?: string
          difficulty_match?: number | null
          ease?: number | null
          guided?: string | null
          id?: string
          student_id?: string
          understanding?: number | null
          usefulness?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "student_feedback_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_feedback_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      student_video_watches: {
        Row: {
          course_id: string
          id: string
          student_id: string
          video_id: string
          watched_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          id?: string
          student_id: string
          video_id: string
          watched_at?: string
        }
        Update: {
          course_id?: string
          id?: string
          student_id?: string
          video_id?: string
          watched_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_video_watches_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_video_watches_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "course_week_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      teacher_applications: {
        Row: {
          admin_notes: string | null
          assigned_course_id: string | null
          assignment_type: string | null
          created_at: string
          department: string | null
          designation: string | null
          email: string
          id: string
          institution: string | null
          name: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          university_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          assigned_course_id?: string | null
          assignment_type?: string | null
          created_at?: string
          department?: string | null
          designation?: string | null
          email: string
          id?: string
          institution?: string | null
          name: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          university_id?: string | null
        }
        Update: {
          admin_notes?: string | null
          assigned_course_id?: string | null
          assignment_type?: string | null
          created_at?: string
          department?: string | null
          designation?: string | null
          email?: string
          id?: string
          institution?: string | null
          name?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          university_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teacher_applications_assigned_course_id_fkey"
            columns: ["assigned_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_applications_university_id_fkey"
            columns: ["university_id"]
            isOneToOne: false
            referencedRelation: "universities"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_nav_permissions: {
        Row: {
          allowed_paths: string[]
          can_create_courses: boolean
          can_create_learning_paths: boolean
          created_at: string
          teacher_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allowed_paths?: string[]
          can_create_courses?: boolean
          can_create_learning_paths?: boolean
          created_at?: string
          teacher_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allowed_paths?: string[]
          can_create_courses?: boolean
          can_create_learning_paths?: boolean
          created_at?: string
          teacher_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teacher_nav_permissions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_nav_permissions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_setup_progress: {
        Row: {
          completed_at: string | null
          course_id: string | null
          created_at: string
          id: string
          opened_at: string
          step_id: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          course_id?: string | null
          created_at?: string
          id?: string
          opened_at?: string
          step_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          course_id?: string | null
          created_at?: string
          id?: string
          opened_at?: string
          step_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_setup_progress_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      universities: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      wipe_audit_log: {
        Row: {
          course_id: string
          created_at: string
          dry_run: boolean
          duration_ms: number
          error: string | null
          finished_at: string
          id: string
          ok: boolean
          started_at: string
          steps: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          dry_run?: boolean
          duration_ms?: number
          error?: string | null
          finished_at?: string
          id?: string
          ok: boolean
          started_at: string
          steps?: NonNullable<Json>
          user_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          dry_run?: boolean
          duration_ms?: number
          error?: string | null
          finished_at?: string
          id?: string
          ok?: boolean
          started_at?: string
          steps?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      academic_void_mutex: {
        Args: { _course: string; _student: string }
        Returns: undefined
      }
      active_assessment_void_count: {
        Args: {
          _assessment_type: string
          _course_id: string
          _ref_key?: string
          _student_id: string
        }
        Returns: number
      }
      add_screening_set: {
        Args: { _label: string; _source_set_id?: string; _test_id: string }
        Returns: string
      }
      admit_screening_candidates: {
        Args: {
          _candidate_ids: string[]
          _override_reason?: string
          _section?: string
          _target_id: string
          _target_type: string
          _test_id: string
        }
        Returns: {
          candidate_id: string
          outcome: string
        }[]
      }
      allow_screening_retake: {
        Args: { _candidate_ids: string[] }
        Returns: number
      }
      bolna_connection_status: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      bump_cache_version: {
        Args: { _scope: string; _scope_id: string }
        Returns: number
      }
      can_access_learning_path_section: {
        Args: { _path_id: string; _section: string }
        Returns: boolean
      }
      can_edit_learning_path_step: {
        Args: { _path_id: string; _step: string }
        Returns: boolean
      }
      can_read_proctoring_topic: { Args: { _topic: string }; Returns: boolean }
      can_student_start_round: {
        Args: { _diagnostic_id: string; _path_id: string; _student_id: string }
        Returns: boolean
      }
      claim_screening_evaluation: {
        Args: { _attempt_id: string; _question_id: string; _retry?: boolean }
        Returns: {
          accuracy_score: number | null
          attempt_id: string
          claim_id: string | null
          claimed_at: string | null
          error_message: string | null
          evidence: NonNullable<Json>
          feedback: string | null
          id: string
          pace_adjustment: number | null
          question_id: string
          score: number | null
          status: string
          transcript: string | null
          updated_at: string
          version: string
        }[]
        SetofOptions: {
          from: "*"
          to: "screening_evaluations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      clear_academic_assessment_voids: {
        Args: { _course_id: string; _ids?: string[]; _student_ids?: string[] }
        Returns: number
      }
      clear_path_diagnostic_voids: {
        Args: { _diagnostic_id: string; _student_id: string }
        Returns: number
      }
      clear_path_diagnostic_voids_bulk: {
        Args: { _diagnostic_id: string; _student_ids: string[] }
        Returns: number
      }
      configured_environment_choices: {
        Args: { _course_id: string }
        Returns: {
          category: string
          id: string
          title: string
        }[]
      }
      course_dashboard_stats: {
        Args: { _course_id: string }
        Returns: {
          active_students: number
          total_sessions: number
        }[]
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delete_screening_set: {
        Args: { _set_id: string; _test_id: string }
        Returns: undefined
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      environment_config_safe: { Args: { value: Json }; Returns: boolean }
      fetch_rag_document_chunks: {
        Args: {
          _course_id: string
          _folder_types: string[]
          _max_chunks?: number
          _week?: number
        }
        Returns: {
          chunk_index: number
          content: string
          file_id: string
          file_name: string
          folder_type: string
          id: string
          page_end: number
          page_start: number
        }[]
      }
      force_submit_screening_attempts: {
        Args: { _candidate_ids: string[] }
        Returns: number
      }
      import_screening_candidates: {
        Args: { _rows: Json; _test_id: string }
        Returns: {
          access_code: string
          candidate_id: string
          candidate_ref: string
          created: boolean
          email: string
          full_name: string
        }[]
      }
      is_active_enrollment: {
        Args: { _course_id: string; _student_id: string }
        Returns: boolean
      }
      is_active_student: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_course_member: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_course_teacher: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_employment_learning_path: {
        Args: { _path_id: string }
        Returns: boolean
      }
      is_learning_path_owner: { Args: { _path_id: string }; Returns: boolean }
      is_learning_path_teacher: {
        Args: { _path_id: string; _user_id: string }
        Returns: boolean
      }
      is_path_roster_student: { Args: { _path_id: string }; Returns: boolean }
      lp_can_edit: {
        Args: { _path_id: string; _step: string }
        Returns: boolean
      }
      lp_can_view_staff: { Args: { _path_id: string }; Returns: boolean }
      lp_student_section: {
        Args: { _path_id: string; _section: string }
        Returns: boolean
      }
      lpd_active_void_count: {
        Args: { _diagnostic_id: string; _student_id: string }
        Returns: number
      }
      lpd_is_correct: {
        Args: {
          _q: Omit<
            Database["public"]["Tables"]["learning_path_diagnostic_questions"]["Row"],
            Database["public"]["Tables"]["learning_path_diagnostic_questions"]["ComputedFields"]
          >
          _resp: string
        }
        Returns: boolean
      }
      lpd_option_text: {
        Args: {
          _id: string
          _q: Omit<
            Database["public"]["Tables"]["learning_path_diagnostic_questions"]["Row"],
            Database["public"]["Tables"]["learning_path_diagnostic_questions"]["ComputedFields"]
          >
        }
        Returns: string
      }
      lpd_question_json:
        | { Args: { _d: string; _tier: string }; Returns: Json }
        | { Args: { _d: string; _set: string; _tier: string }; Returns: Json }
      lpd_save_responses: {
        Args: { _attempt: string; _d: string; _path: string; _responses: Json }
        Returns: undefined
      }
      match_rag_chunks: {
        Args: {
          _course_id: string
          _folder_types?: string[]
          _match_count?: number
          _query_embedding: string
        }
        Returns: {
          chunk_index: number
          content: string
          file_id: string
          file_name: string
          folder_type: string
          id: string
          page_end: number
          page_start: number
          similarity: number
        }[]
      }
      match_rag_chunks_hybrid: {
        Args: {
          _course_id: string
          _folder_types?: string[]
          _match_count?: number
          _query_embedding: string
          _query_text: string
        }
        Returns: {
          chunk_index: number
          content: string
          file_id: string
          file_name: string
          folder_type: string
          fused_score: number
          id: string
          keyword_rank: number
          page_end: number
          page_start: number
          similarity: number
        }[]
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      option_id_for: {
        Args: { _answer: string; _format: string; _options: Json }
        Returns: string
      }
      override_screening_score: {
        Args: {
          _evaluation_id: string
          _reason: string
          _rubric?: Json
          _score: number
        }
        Returns: undefined
      }
      path_academic_profile_required: {
        Args: { _path_id: string }
        Returns: boolean
      }
      path_environment_choices: {
        Args: { _path_id: string }
        Returns: {
          access_type: string
          description: string
          id: string
          module_id: string
          template_category: string
          template_slug: string
          template_title: string
          title: string
        }[]
      }
      publish_screening_test: { Args: { _test_id: string }; Returns: undefined }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      record_academic_assessment_void: {
        Args: {
          _assessment_type: string
          _course_id: string
          _reason?: string
          _ref_key?: string
        }
        Returns: Json
      }
      regenerate_screening_codes: {
        Args: { _candidate_ids: string[]; _test_id: string }
        Returns: {
          access_code: string
          candidate_id: string
          candidate_ref: string
          email: string
          full_name: string
        }[]
      }
      rename_screening_set: {
        Args: { _label: string; _set_id: string; _test_id: string }
        Returns: undefined
      }
      revert_screening_test_to_draft: {
        Args: { _test_id: string }
        Returns: undefined
      }
      route_path_diagnostic: {
        Args: { _attempt_id: string; _responses: Json }
        Returns: Json
      }
      save_configured_capstone: {
        Args: {
          _course_id: string
          _environments: string[]
          _project: Json
          _project_id: string
        }
        Returns: string
      }
      save_course_capstone: {
        Args: {
          _course_id: string
          _external: string[]
          _internal: string[]
          _project: Json
          _project_id: string
        }
        Returns: string
      }
      save_employment_diagnostics: {
        Args: { _path_id: string; _rounds: Json }
        Returns: undefined
      }
      save_learning_path_enrollment:
        | {
            Args: {
              _end: string
              _enforce: boolean
              _path_id: string
              _self_paced: boolean
              _start: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _end: string
              _enforce: boolean
              _path_id: string
              _self_paced: boolean
              _start: string
              _status: string
            }
            Returns: undefined
          }
      screening_expired_candidates: {
        Args: { _test_id: string }
        Returns: string[]
      }
      screening_hash_code: {
        Args: { _code: string; _test_id: string }
        Returns: string
      }
      screening_new_code:
        | { Args: Record<PropertyKey, never>; Returns: string }
        | { Args: { _test_id: string }; Returns: string }
      screening_results: {
        Args: { _test_id: string }
        Returns: {
          attempt_id: string
          attempt_number: number
          candidate_id: string
          candidate_ref: string
          composite_score: number
          email: string
          evaluation_status: string
          full_name: string
          percentile: number
          qualified: boolean
          rank: number
          section_scores: Json
          sectional_pass: boolean
          set_id: string
          set_label: string
          submitted_at: string
          warning_count: number
        }[]
      }
      screening_sets_valid: { Args: { value: Json }; Returns: boolean }
      set_learning_path_diagnostic_access: {
        Args: {
          _diagnostic_id: string
          _path_id: string
          _status: string
          _student_ids: string[]
        }
        Returns: number
      }
      set_screening_set_enabled: {
        Args: { _enabled: boolean; _set_id: string; _test_id: string }
        Returns: undefined
      }
      start_path_diagnostic: { Args: { _diagnostic_id: string }; Returns: Json }
      student_path_diagnostics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      submit_path_diagnostic:
        | {
            Args: { _attempt_id: string; _responses: Json; _voice: Json }
            Returns: Json
          }
        | {
            Args: {
              _attempt_id: string
              _integrity: Json
              _responses: Json
              _voice: Json
            }
            Returns: Json
          }
      suspend_learning_path_diagnostic_rounds: {
        Args: {
          _diagnostic_id: string
          _path_id: string
          _student_ids: string[]
        }
        Returns: number
      }
      teacher_can_view_student: {
        Args: { _student_id: string; _teacher_id: string }
        Returns: boolean
      }
      unlock_learning_path_diagnostic_rounds: {
        Args: {
          _diagnostic_id: string
          _path_id: string
          _student_ids: string[]
        }
        Returns: number
      }
      void_path_diagnostic_attempt: {
        Args: { _attempt_id: string; _reason?: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
