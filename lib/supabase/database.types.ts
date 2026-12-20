
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "billing_customers": {
                  Row: {
                    "created_at": string,"stripe_customer_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"stripe_customer_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"stripe_customer_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"billing_subscriptions": {
                  Row: {
                    "cancel_at": string | null,"cancel_at_period_end": boolean,"canceled_at": string | null,"created_at": string,"current_period_end": string | null,"last_event_at": string,"plan": string,"status": string,"stripe_price_id": string,"stripe_subscription_id": string,"trial_end": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at"?: string | null,"cancel_at_period_end"?: boolean,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"last_event_at": string,"plan": string,"status": string,"stripe_price_id": string,"stripe_subscription_id": string,"trial_end"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "cancel_at"?: string | null,"cancel_at_period_end"?: boolean,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"last_event_at"?: string,"plan"?: string,"status"?: string,"stripe_price_id"?: string,"stripe_subscription_id"?: string,"trial_end"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_subscriptions_plan_fkey"
      columns: ["plan"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["plan"]
    }
                  ]
                },"plans": {
                  Row: {
                    "ai_explanations": boolean,"available": boolean,"max_sheets": number,"plan": string,"rank": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_explanations": boolean,"available"?: boolean,"max_sheets": number,"plan": string,"rank": number,"updated_at"?: string
                  }
                  Update: {
                    "ai_explanations"?: boolean,"available"?: boolean,"max_sheets"?: number,"plan"?: string,"rank"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"sheet_shares": {
                  Row: {
                    "created_at": string,"id": string,"owner_id": string,"sheet_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"owner_id"?: string,"sheet_id": string,"token"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"owner_id"?: string,"sheet_id"?: string,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sheet_shares_sheet_id_fkey"
      columns: ["sheet_id"]
isOneToOne: true
      referencedRelation: "sheets"
      referencedColumns: ["id"]
    }
                  ]
                },"sheets": {
                  Row: {
                    "client_created_at": string,"client_updated_at": string,"created_at": string,"deleted_at": string | null,"id": string,"name": string | null,"owner_id": string,"purged_at": string | null,"rows": NonNullable<Json>,"seq": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_created_at"?: string,"client_updated_at"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name"?: string | null,"owner_id"?: string,"purged_at"?: string | null,"rows"?: NonNullable<Json>,"seq": number,"updated_at"?: string
                  }
                  Update: {
                    "client_created_at"?: string,"client_updated_at"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"name"?: string | null,"owner_id"?: string,"purged_at"?: string | null,"rows"?: NonNullable<Json>,"seq"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "apply_stripe_subscription_event":
{ Args: { "p_cancel_at"?: string,"p_cancel_at_period_end"?: boolean,"p_canceled_at"?: string,"p_current_period_end"?: string,"p_customer_id": string,"p_event_created": string,"p_event_id": string,"p_event_type": string,"p_plan": string,"p_price_id": string,"p_status": string,"p_subscription_id": string,"p_trial_end"?: string }; Returns: string
                           },
"get_shared_sheet":
{ Args: { "p_token": string }; Returns: {
              "name": string,"rows": Json,"updated_at": string
            }[]
                           },
"my_plan":
{ Args: Record<PropertyKey, never>; Returns: {
              "ai_explanations": boolean,"max_sheets": number,"plan": string,"rank": number,"sheet_count": number
            }[]
                           },
"pull_sheets":
{ Args: { "p_limit"?: number,"p_since"?: number }; Returns: {
              "client_created_at": string,
"client_updated_at": string,
"created_at": string,
"deleted_at": string | null,
"id": string,
"name": string | null,
"owner_id": string,
"purged_at": string | null,
"rows": NonNullable<Json>,
"seq": number,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "sheets"
        isOneToOne: false
        isSetofReturn: true
      } },
"push_sheets":
{ Args: { "p_changes": Json }; Returns: {
              "error": string,"sheet": Database["public"]['Tables']["sheets"]['Row'],"sheet_id": string,"status": string
            }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
